/* =====================================================================
   render.js — canvas renderer.
   The world is rasterised once per simulation change into a grid-sized
   offscreen canvas, then blitted with a camera transform. Overlays
   (arrows, boats, hover) are drawn in screen space for crisp lines.
   ===================================================================== */
(function () {
  'use strict';
  var T = (window.T = window.T || {});
  var U = T.util;

  class Renderer {
    constructor(canvas, game) {
      this.canvas = canvas;
      this.ctx = canvas.getContext('2d', { alpha: false });
      this.dpr = Math.min(2, window.devicePixelRatio || 1);
      this.cam = { x: 0, y: 0, s: 1 };
      this.minS = 0.5;
      this.maxS = 18;
      this.cssW = 1;
      this.cssH = 1;
      this.lastPaint = 0;
      this.screen = document.createElement('canvas');
      this.screenCtx = this.screen.getContext('2d');
      this.ready = false;
      if (game) this.setGame(game);
      this.resize();
    }

    setGame(game) {
      this.game = game;
      this.W = game.W;
      this.H = game.H;
      this.screen.width = this.W;
      this.screen.height = this.H;
      this.img = this.screenCtx.createImageData(this.W, this.H);
      this.px = this.img.data;

      var maxElev = 0;
      for (var i = 0; i < game.N; i++) {
        if (game.land[i] && game.elev[i] > maxElev) maxElev = game.elev[i];
      }
      this.maxElev = maxElev || 1;

      this.ready = true;
      this._sized = false;
      this.resize();
      this.fit();
      this.update(true);
    }

    resize() {
      var rect = this.canvas.getBoundingClientRect();
      var w = Math.max(1, Math.round(rect.width));
      var h = Math.max(1, Math.round(rect.height));
      var changed = w !== this.cssW || h !== this.cssH;

      this.cssW = w;
      this.cssH = h;
      this.canvas.width = Math.round(w * this.dpr);
      this.canvas.height = Math.round(h * this.dpr);

      if (!this.ready) return;
      if (changed && !this._sized) {
        this.fit();
        this._sized = true;
      }
      this.clampCamera();
    }

    fit() {
      if (!this.game) return;
      var s = Math.min(this.cssW / this.W, this.cssH / this.H) * 0.985;
      this.cam.s = s;
      this.minS = s * 0.82;
      this.cam.x = this.W / 2;
      this.cam.y = this.H / 2;
      this.clampCamera();
    }

    clampCamera() {
      if (!this.game) return;
      this.cam.s = U.clamp(this.cam.s, this.minS, this.maxS);

      /* Keep the viewport inside the map; centre it when the whole map fits. */
      var halfW = this.cssW / (2 * this.cam.s);
      var halfH = this.cssH / (2 * this.cam.s);
      if (halfW * 2 >= this.W) this.cam.x = this.W / 2;
      else this.cam.x = U.clamp(this.cam.x, halfW, this.W - halfW);
      if (halfH * 2 >= this.H) this.cam.y = this.H / 2;
      else this.cam.y = U.clamp(this.cam.y, halfH, this.H - halfH);
    }

    screenToWorld(sx, sy) {
      return {
        x: this.cam.x + (sx - this.cssW / 2) / this.cam.s,
        y: this.cam.y + (sy - this.cssH / 2) / this.cam.s
      };
    }

    worldToScreen(wx, wy) {
      return {
        x: this.cssW / 2 + (wx - this.cam.x) * this.cam.s,
        y: this.cssH / 2 + (wy - this.cam.y) * this.cam.s
      };
    }

    panByScreen(dx, dy) {
      this.cam.x -= dx / this.cam.s;
      this.cam.y -= dy / this.cam.s;
      this.clampCamera();
    }

    zoomAt(sx, sy, factor) {
      var before = this.screenToWorld(sx, sy);
      this.cam.s = U.clamp(this.cam.s * factor, this.minS, this.maxS);
      var after = this.screenToWorld(sx, sy);
      this.cam.x += before.x - after.x;
      this.cam.y += before.y - after.y;
      this.clampCamera();
    }

    centerOn(x, y) {
      this.cam.x = x;
      this.cam.y = y;
      this.clampCamera();
    }

    /* ------------------------------------------------------------ raster */

    paint() {
      if (!this.ready) return;
      var game = this.game;
      var W = this.W, H = this.H;
      var land = game.land;
      var owner = game.owner;
      var elev = game.elev;
      var nations = game.nations;
      var playerId = game.playerId;
      var map = game.map;
      var px = this.px;
      var maxElev = this.maxElev;
      var br = map.baseR, bg = map.baseG, bb = map.baseB;
      var wr = map.waterR, wg = map.waterG, wb = map.waterB;

      var p = 0;
      for (var y = 0; y < H; y++) {
        var row = y * W;
        for (var x = 0; x < W; x++) {
          var i = row + x;

          if (!land[i]) {
            px[p] = wr[i];
            px[p + 1] = wg[i];
            px[p + 2] = wb[i];
            px[p + 3] = 255;
            p += 4;
            continue;
          }

          var o = owner[i];
          var rd, gr, bl;

          if (o > 0) {
            var nat = nations[o - 1];
            var cr = nat.rgb[0], cg = nat.rgb[1], cb = nat.rgb[2];
            rd = br[i] * 0.26 + cr * 0.74;
            gr = bg[i] * 0.26 + cg * 0.74;
            bl = bb[i] * 0.26 + cb * 0.74;
            var lum = 0.86 + (elev[i] / maxElev) * 0.22;
            rd *= lum; gr *= lum; bl *= lum;
          } else {
            rd = br[i]; gr = bg[i]; bl = bb[i];
          }

          /* Edges: nation borders, player outline, coastline rim. */
          var border = false;
          var playerBorder = false;
          var waterAdj = false;
          var no;

          if (x > 0) {
            no = owner[i - 1];
            if (!land[i - 1]) waterAdj = true;
            else if (no !== o) {
              border = true;
              if (o === playerId || no === playerId) playerBorder = true;
            }
          } else waterAdj = true;

          if (!border && x < W - 1) {
            no = owner[i + 1];
            if (!land[i + 1]) waterAdj = true;
            else if (no !== o) {
              border = true;
              if (o === playerId || no === playerId) playerBorder = true;
            }
          } else if (x === W - 1) waterAdj = true;

          if (!border && y > 0) {
            no = owner[i - W];
            if (!land[i - W]) waterAdj = true;
            else if (no !== o) {
              border = true;
              if (o === playerId || no === playerId) playerBorder = true;
            }
          } else if (y === 0) waterAdj = true;

          if (!border && y < H - 1) {
            no = owner[i + W];
            if (!land[i + W]) waterAdj = true;
            else if (no !== o) {
              border = true;
              if (o === playerId || no === playerId) playerBorder = true;
            }
          } else if (y === H - 1) waterAdj = true;

          if (waterAdj) { rd += 12; gr += 12; bl += 10; }

          if (border) {
            if (playerBorder) {
              rd = rd * 0.42 + 90;
              gr = gr * 0.42 + 150;
              bl = bl * 0.42 + 190;
            } else {
              rd *= 0.58; gr *= 0.58; bl *= 0.6;
            }
          }

          px[p] = rd > 255 ? 255 : rd;
          px[p + 1] = gr > 255 ? 255 : gr;
          px[p + 2] = bl > 255 ? 255 : bl;
          px[p + 3] = 255;
          p += 4;
        }
      }

      this.screenCtx.putImageData(this.img, 0, 0);
    }

    update(force) {
      if (!this.ready) return false;
      var now = U.now();
      if (!force && now - this.lastPaint < 30) return false;
      this.lastPaint = now;
      this.paint();
      return true;
    }

    /* ------------------------------------------------------------ drawing */

    draw(preview) {
      var ctx = this.ctx;
      var dpr = this.dpr;
      var cw = this.cssW, ch = this.cssH;
      var game = this.game;

      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      ctx.fillStyle = '#061019';
      ctx.fillRect(0, 0, cw, ch);

      if (!this.ready || !game) return;

      ctx.save();
      ctx.translate(cw / 2, ch / 2);
      ctx.scale(this.cam.s, this.cam.s);
      ctx.translate(-this.cam.x, -this.cam.y);
      ctx.imageSmoothingEnabled = true;
      ctx.imageSmoothingQuality = 'high';
      ctx.drawImage(this.screen, 0, 0);
      ctx.restore();

      /* Map frame. */
      var tl = this.worldToScreen(0, 0);
      var brc = this.worldToScreen(this.W, this.H);
      ctx.strokeStyle = 'rgba(120,180,230,.16)';
      ctx.lineWidth = 1;
      ctx.strokeRect(tl.x, tl.y, brc.x - tl.x, brc.y - tl.y);

      /* Attack arrows for every nation currently pushing. */
      var nations = game.nations;
      for (var i = 0; i < nations.length; i++) {
        var n = nations[i];
        if (!n.alive || n.force <= 0 || !n.hasDir) continue;
        var isMe = n.id === game.playerId;
        var ox = n.cx, oy = n.cy;
        var len = U.clamp(Math.sqrt(n.force) * 0.9, 22, 130);
        this._arrow(ox, oy, n.dirX * len / this.cam.s, n.dirY * len / this.cam.s,
          U.rgba(n.rgb, isMe ? 0.95 : 0.3), isMe ? 3 : 1.6);
      }

      /* Drag preview / targeting cone. */
      if (preview && preview.active && game.player && game.player.alive) {
        var rgb = game.player ? game.player.rgb : [63, 198, 255];
        var d = Math.sqrt(preview.dx * preview.dx + preview.dy * preview.dy);
        if (d > 0.4) {
          var a0 = Math.atan2(preview.dy, preview.dx);
          var radius = U.clamp(d, 26 / this.cam.s, 260 / this.cam.s);
          var spread = 0.36;
          ctx.beginPath();
          ctx.moveTo(game.player.cx, game.player.cy);
          ctx.arc(game.player.cx, game.player.cy, radius, a0 - spread, a0 + spread);
          ctx.closePath();
          ctx.fillStyle = U.rgba(rgb, 0.13);
          ctx.fill();

          this._arrow(game.player.cx, game.player.cy, preview.dx, preview.dy,
            U.rgba(rgb, 0.95), 3.4);
        }
      }

      /* Boats, drawn as crisp dots in screen space. */
      var boats = game.boats;
      for (var b = 0; b < boats.length; b++) {
        var boat = boats[b];
        var sp = this.worldToScreen(boat.x, boat.y);
        var r = U.clamp(this.cam.s * 1.1, 2.6, 6);
        ctx.beginPath();
        ctx.arc(sp.x, sp.y, r, 0, Math.PI * 2);
        ctx.fillStyle = U.rgbCss(boat.color);
        ctx.fill();
        ctx.lineWidth = 1.4;
        ctx.strokeStyle = 'rgba(255,255,255,.85)';
        ctx.stroke();
      }

      /* Player marker so you can always find yourself on a busy map. */
      if (game.player && game.player.alive) {
        var me = game.player;
        var mp = this.worldToScreen(me.cx, me.cy);
        var ring = Math.max(9, Math.sqrt(me.land) * this.cam.s * 0.65);
        var pulse = 0.35 + 0.22 * Math.sin(U.now() * 0.0025);
        ctx.beginPath();
        ctx.arc(mp.x, mp.y, ring + 5, 0, Math.PI * 2);
        ctx.strokeStyle = 'rgba(255,255,255,' + pulse.toFixed(3) + ')';
        ctx.lineWidth = 1.5;
        ctx.stroke();
        ctx.beginPath();
        ctx.arc(mp.x, mp.y, 2.6, 0, Math.PI * 2);
        ctx.fillStyle = 'rgba(255,255,255,.95)';
        ctx.fill();
      }

      /* Hover cell outline. */
      if (preview && preview.hover) {
        var hx = Math.floor(preview.hover.x);
        var hy = Math.floor(preview.hover.y);
        if (hx >= 0 && hy >= 0 && hx < this.W && hy < this.H) {
          var s0 = this.worldToScreen(hx, hy);
          var cell = this.cam.s;
          ctx.strokeStyle = 'rgba(230,245,255,.45)';
          ctx.lineWidth = 1;
          ctx.strokeRect(s0.x, s0.y, Math.max(cell, 3), Math.max(cell, 3));
        }
      }
    }

    _arrow(wx0, wy0, wdx, wdy, color, width) {
      var ctx = this.ctx;
      var a = this.worldToScreen(wx0, wy0);
      var len = Math.sqrt(wdx * wdx + wdy * wdy);
      if (len < 1) return;
      var ux = wdx / len, uy = wdy / len;
      var screenLen = len * this.cam.s;
      var bx = a.x + ux * screenLen;
      var by = a.y + uy * screenLen;

      ctx.save();
      ctx.strokeStyle = color;
      ctx.fillStyle = color;
      ctx.lineWidth = width;
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.moveTo(a.x, a.y);
      ctx.lineTo(bx, by);
      ctx.stroke();

      var head = Math.min(13, Math.max(7, screenLen * 0.22));
      ctx.beginPath();
      ctx.moveTo(bx, by);
      ctx.lineTo(bx - ux * head - uy * head * 0.55, by - uy * head + ux * head * 0.55);
      ctx.lineTo(bx - ux * head + uy * head * 0.55, by - uy * head - ux * head * 0.55);
      ctx.closePath();
      ctx.fill();
      ctx.restore();
    }

    drawMinimap(canvas) {
      if (!this.ready) return;
      var ctx = canvas.getContext('2d');
      var cw = canvas.width, ch = canvas.height;
      ctx.imageSmoothingEnabled = true;
      ctx.clearRect(0, 0, cw, ch);
      ctx.drawImage(this.screen, 0, 0, cw, ch);

      var x0 = (this.cam.x - this.cssW / (2 * this.cam.s)) / this.W * cw;
      var y0 = (this.cam.y - this.cssH / (2 * this.cam.s)) / this.H * ch;
      var x1 = (this.cam.x + this.cssW / (2 * this.cam.s)) / this.W * cw;
      var y1 = (this.cam.y + this.cssH / (2 * this.cam.s)) / this.H * ch;

      ctx.strokeStyle = 'rgba(255,255,255,.9)';
      ctx.lineWidth = 1.5;
      ctx.strokeRect(x0, y0, x1 - x0, y1 - y0);
    }
  }

  T.Renderer = Renderer;
})();

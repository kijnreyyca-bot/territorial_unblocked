/* =====================================================================
   input.js — pointer, touch, wheel and keyboard controls.
   Left drag attacks, right/middle drag pans, wheel/pinch zooms.
   ===================================================================== */
(function () {
  'use strict';
  var T = (window.T = window.T || {});
  var U = T.util;

  class Input {
    constructor(canvas, renderer) {
      this.canvas = canvas;
      this.renderer = renderer;
      this.game = null;
      this.fraction = 0.5;
      this.follow = true;
      this.enabled = true;

      this.pointers = new Map();
      this.mode = 'none';
      this.spaceDown = false;
      this.keys = Object.create(null);

      this.startWorld = null;
      this.startScreen = null;
      this.lastScreen = null;
      this.boatIntent = false;
      this.moved = 0;

      this.preview = { active: false, dx: 0, dy: 0, hover: null, boat: false };

      /* callbacks assigned by main.js */
      this.onPause = null;
      this.onFollowChange = null;
      this.onMute = null;
      this.onFraction = null;

      this._bind();
    }

    attach(game) {
      this.game = game;
      this.preview.active = false;
      this.preview.hover = null;
      this.follow = true;
    }

    /* ------------------------------------------------------------- events */

    _bind() {
      var self = this;
      var c = this.canvas;

      c.addEventListener('contextmenu', function (e) { e.preventDefault(); });

      c.addEventListener('pointerdown', function (e) { self._down(e); });
      c.addEventListener('pointermove', function (e) { self._move(e); });
      c.addEventListener('pointerup', function (e) { self._up(e); });
      c.addEventListener('pointercancel', function (e) { self._cancel(e); });
      c.addEventListener('pointerleave', function () {
        if (self.mode === 'none') self.preview.hover = null;
      });

      c.addEventListener('wheel', function (e) {
        e.preventDefault();
        var p = self._local(e);
        var factor = Math.exp(-e.deltaY * (e.deltaMode === 1 ? 0.05 : 0.0016));
        self.renderer.zoomAt(p.x, p.y, factor);
      }, { passive: false });

      window.addEventListener('keydown', function (e) { self._keyDown(e); });
      window.addEventListener('keyup', function (e) { self._keyUp(e); });

      window.addEventListener('blur', function () {
        self.keys = Object.create(null);
        self.spaceDown = false;
        self._resetDrag();
      });
    }

    _local(e) {
      var r = this.canvas.getBoundingClientRect();
      return { x: e.clientX - r.left, y: e.clientY - r.top };
    }

    _down(e) {
      if (!this.enabled) return;
      var p = this._local(e);
      this.pointers.set(e.pointerId, p);
      try { this.canvas.setPointerCapture(e.pointerId); } catch (err) {}

      if (this.pointers.size === 2) {
        /* Second finger: switch to pinch/pan and abandon any attack. */
        this._resetDrag();
        this.mode = 'pinch';
        this.pinchDist = this._pointerDistance();
        this.pinchMid = this._pointerMid();
        document.body.classList.remove('attacking');
        document.body.classList.add('grabbing');
        return;
      }

      if (this.pointers.size > 2) return;

      this.startScreen = p;
      this.lastScreen = p;
      this.moved = 0;

      var pan = e.button === 1 || e.button === 2 || this.spaceDown;
      if (pan) {
        this.mode = 'pan';
        document.body.classList.add('grabbing');
      } else {
        this.mode = 'drag';
        this.startWorld = this.renderer.screenToWorld(p.x, p.y);
        var g = this.game;
        var idx = g ? ((this.startWorld.y | 0) * g.W + (this.startWorld.x | 0)) : -1;
        var startLand = g && idx >= 0 && idx < g.N && g.land[idx];
        this.boatIntent = !startLand;
        if (this.boatIntent) document.body.classList.add('boat-mode');
        else document.body.classList.add('attacking');
      }
    }

    _move(e) {
      var p = this._local(e);
      if (this.pointers.has(e.pointerId)) this.pointers.set(e.pointerId, p);

      /* Hover for the renderer. */
      if (this.mode !== 'pan' && this.mode !== 'pinch') {
        var w = this.renderer.screenToWorld(p.x, p.y);
        this.preview.hover = { x: w.x, y: w.y };
      }

      if (this.mode === 'pinch' && this.pointers.size >= 2) {
        var d = this._pointerDistance();
        var mid = this._pointerMid();
        if (this.pinchDist > 0) {
          this.renderer.zoomAt(mid.x, mid.y, d / this.pinchDist);
          this.renderer.panByScreen(mid.x - this.pinchMid.x, mid.y - this.pinchMid.y);
        }
        this.pinchDist = d;
        this.pinchMid = mid;
        this.follow = false;
        if (this.onFollowChange) this.onFollowChange(false);
        return;
      }

      if (this.mode === 'pan') {
        if (this.lastScreen) {
          this.renderer.panByScreen(p.x - this.lastScreen.x, p.y - this.lastScreen.y);
          this.follow = false;
          if (this.onFollowChange) this.onFollowChange(false);
        }
        this.lastScreen = p;
        return;
      }

      if (this.mode === 'drag') {
        if (!this.startScreen || !this.game || !this.game.player) return;
        var dxs = p.x - this.startScreen.x;
        var dys = p.y - this.startScreen.y;
        this.moved = Math.sqrt(dxs * dxs + dys * dys);

        if (this.moved > 7 && !this.boatIntent) {
          var w1 = this.renderer.screenToWorld(p.x, p.y);
          var ddx = w1.x - this.startWorld.x;
          var ddy = w1.y - this.startWorld.y;
          var len = Math.sqrt(ddx * ddx + ddy * ddy) || 1;
          var reach = Math.min(120, 26 + this.moved * 0.9) / this.renderer.cam.s;
          this.preview.active = true;
          this.preview.dx = (ddx / len) * reach;
          this.preview.dy = (ddy / len) * reach;
          this.preview.boat = false;
        }
        this.lastScreen = p;
      }
    }

    _up(e) {
      if (!this.pointers.has(e.pointerId)) return;
      var p = this._local(e);
      this.pointers.delete(e.pointerId);

      if (this.mode === 'pinch') {
        this.pinchDist = 0;
        this.pinchMid = null;
        if (this.pointers.size < 2) {
          this.mode = 'none';
          this._clearBody();
        }
        return;
      }

      if (this.mode === 'drag') this._finishAttack(p);
      this.mode = 'none';
      this._resetDrag();
      this._clearBody();
    }

    _cancel(e) {
      this.pointers.delete(e.pointerId);
      this.mode = 'none';
      this._resetDrag();
      this._clearBody();
    }

    _clearBody() {
      document.body.classList.remove('attacking', 'grabbing', 'boat-mode');
    }

    _resetDrag() {
      this.preview.active = false;
      this.startWorld = null;
      this.startScreen = null;
      this.lastScreen = null;
      this.boatIntent = false;
      this.moved = 0;
    }

    _pointerDistance() {
      var arr = Array.from(this.pointers.values());
      if (arr.length < 2) return 0;
      var dx = arr[0].x - arr[1].x;
      var dy = arr[0].y - arr[1].y;
      return Math.sqrt(dx * dx + dy * dy);
    }

    _pointerMid() {
      var arr = Array.from(this.pointers.values());
      if (arr.length < 2) return { x: 0, y: 0 };
      return { x: (arr[0].x + arr[1].x) / 2, y: (arr[0].y + arr[1].y) / 2 };
    }

    _finishAttack(p) {
      var g = this.game;
      if (!g || !g.player || !g.player.alive || !this.startScreen) return;

      var w1 = this.renderer.screenToWorld(p.x, p.y);

      if (this.boatIntent) {
        if (this.moved < 9) {
          var bx = w1.x - g.player.cx;
          var by = w1.y - g.player.cy;
          if (g.launchBoat(g.player, bx, by)) T.Sound.boat();
        }
        return;
      }

      var dx, dy, useDir;

      if (this.startWorld && this.moved > 16) {
        dx = w1.x - this.startWorld.x;
        dy = w1.y - this.startWorld.y;
        useDir = true;
      } else {
        dx = w1.x - g.player.cx;
        dy = w1.y - g.player.cy;
        var d = Math.sqrt(dx * dx + dy * dy);
        useDir = d > Math.max(7, Math.sqrt(g.player.land) * 0.9);
        if (!useDir) { dx = 0; dy = 0; }
      }

      var ok = g.playerAttack(dx, dy, this.fraction, useDir);
      if (ok) T.Sound.attack();
      else if (g.player.force > 0) T.Sound.click();
    }

    /* ----------------------------------------------------------- keyboard */

    _isTyping(e) {
      var t = e.target;
      return t && (t.tagName === 'INPUT' || t.tagName === 'TEXTAREA' || t.isContentEditable);
    }

    _keyDown(e) {
      if (this._isTyping(e)) return;
      var k = e.key;
      this.keys[k] = true;

      if (k === ' ' || k === 'Spacebar') {
        this.spaceDown = true;
        e.preventDefault();
      }
      if (k === 'Escape' && this.onPause) this.onPause();
      if ((k === 'f' || k === 'F') && this.onFollowChange) {
        this.follow = !this.follow;
        this.onFollowChange(this.follow);
      }
      if ((k === 'm' || k === 'M') && this.onMute) this.onMute();

      if (k >= '0' && k <= '9' && this.onFraction) {
        var pct = k === '0' ? 100 : Number(k) * 10;
        this.fraction = pct / 100;
        this.onFraction(this.fraction);
      }

      if (k === '+' || k === '=') this.renderer.zoomAt(this.renderer.cssW / 2, this.renderer.cssH / 2, 1.18);
      if (k === '-' || k === '_') this.renderer.zoomAt(this.renderer.cssW / 2, this.renderer.cssH / 2, 1 / 1.18);

      if (k === ' ' || k === 'ArrowUp' || k === 'ArrowDown' || k === 'ArrowLeft' || k === 'ArrowRight') {
        e.preventDefault();
      }
    }

    _keyUp(e) {
      var k = e.key;
      this.keys[k] = false;
      if (k === ' ' || k === 'Spacebar') {
        this.spaceDown = false;
        if (this.mode === 'pan') { this.mode = 'none'; this._clearBody(); }
      }
    }

    /** Called every frame to apply held-key panning. */
    updateCamera(dt) {
      var k = this.keys;
      var mx = 0, my = 0;
      if (k['a'] || k['A'] || k['ArrowLeft']) mx -= 1;
      if (k['d'] || k['D'] || k['ArrowRight']) mx += 1;
      if (k['w'] || k['W'] || k['ArrowUp']) my -= 1;
      if (k['s'] || k['S'] || k['ArrowDown']) my += 1;
      if (!mx && !my) return;

      var speed = 620 * dt / this.renderer.cam.s;
      var len = Math.sqrt(mx * mx + my * my) || 1;
      this.renderer.cam.x += (mx / len) * speed;
      this.renderer.cam.y += (my / len) * speed;
      this.renderer.clampCamera();
      this.follow = false;
      if (this.onFollowChange) this.onFollowChange(false);
    }
  }

  T.Input = Input;
})();

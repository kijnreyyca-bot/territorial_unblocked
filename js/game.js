/* =====================================================================
   game.js — CORE SIMULATION.
   Owns the grid, the nations, growth, combat, boats and win state.
   Everything else (renderer, input, UI) reads from this object.

   Grid values in `owner`:
       -1  water
        0  unclaimed land
       >0  nation id (nations[id - 1])
   ===================================================================== */
(function () {
  'use strict';
  var T = (window.T = window.T || {});
  var U = T.util;
  var C = T.CONFIG;

  function Nation(id, name, rgb, isBot) {
    return {
      id: id,
      name: name,
      rgb: rgb,
      isBot: isBot,
      alive: true,
      land: 0,
      pop: 0,
      maxPop: 0,
      cx: 0,
      cy: 0,
      peakLand: 0,
      kills: 0,
      killedBy: 0,
      deathAt: 0,

      /* attack state */
      force: 0,
      dirX: 0,
      dirY: 0,
      hasDir: false,
      attackUntil: 0,
      stuck: 0,

      /* frontier cache */
      frontier: [],
      frontierNeutral: 0,
      neighbors: Object.create(null),
      coastal: [],

      /* AI */
      nextThink: 0,
      aggression: 1,
      skill: 1,
      power: 1,

      /* boats */
      boatCd: 0
    };
  }

  class Game {
    constructor(opts) {
      var self = this;
      opts = opts || {};

      this.opts = opts;
      this.seed = (opts.seed >>> 0) || 1;
      this.rng = U.mulberry32(this.seed ^ 0x9e3779b9);
      this.W = C.gridW;
      this.H = C.gridH;
      this.N = this.W * this.H;

      this.map = T.mapgen.generate(opts.map || 'continents', this.W, this.H, this.seed);
      this.land = this.map.land;
      this.elev = this.map.elev;
      this.totalLand = this.map.totalLand || 1;

      this.owner = new Int16Array(this.N);
      for (var i = 0; i < this.N; i++) {
        if (!this.land[i]) this.owner[i] = -1;
      }

      this.nations = [];
      this.boats = [];
      this.events = [];
      this.time = 0;
      this.tick = 0;
      this.frontierTimer = 0;
      this.pressure = 0;
      this._warAnnounced = false;
      this._limitWarned = false;
      this.over = false;
      this.winner = null;
      this.paused = false;
      this.speed = 1;
      this.onEvent = null;

      this._buildNations(opts);
      this._spawnNations();
      this.computeFrontiers();
      this.player = this.nations[this.playerId - 1];
      this.playerDead = false;
    }

    /* ------------------------------------------------------------ setup */

    _buildNations(opts) {
      var rng = this.rng;
      var palette = C.palette;
      var chosen = U.clamp(opts.colorIndex | 0, 0, palette.length - 1);
      var playerName = String(opts.name || 'Conqueror').trim().slice(0, 14) || 'Conqueror';
      if (/^conqueror$/i.test(playerName)) playerName = 'Conqueror';

      var player = Nation(1, playerName, U.hexToRgb(palette[chosen].hex), false);
      this.nations.push(player);
      this.playerId = 1;

      /* Difficulty scales every bot. */
      var diff = C.difficulties[0];
      for (var d = 0; d < C.difficulties.length; d++) {
        if (C.difficulties[d].id === opts.difficulty) { diff = C.difficulties[d]; break; }
      }

      /* Land limits how many nations the map can host. */
      var requested = U.clamp(opts.bots | 0, 2, 28);
      var capacity = Math.max(2, Math.floor(this.totalLand / 150));
      var botCount = Math.min(requested, capacity);

      /* Colour pool, player's colour removed. */
      var pool = [];
      for (var p = 0; p < palette.length; p++) if (p !== chosen) pool.push(p);
      U.shuffle(pool, rng);

      /* Unique names. */
      var names = U.shuffle(C.botNames.slice(), rng);

      for (var b = 0; b < botCount; b++) {
        var rgb;
        if (b < pool.length) {
          rgb = U.hexToRgb(palette[pool[b]].hex);
        } else {
          rgb = U.hslToRgb((b * 137.508 + 30) % 360, 0.62, 0.6);
        }
        var name = b < names.length ? names[b] : 'Rival ' + (b + 1);
        var bot = Nation(b + 2, name, rgb, true);
        bot.aggression = diff.aggression * (0.9 + rng() * 0.25);
        bot.skill = diff.skill;
        bot.power = 1 + (rng() - 0.5) * 0.18;
        bot.nextThink = 1 + rng() * 2.5;
        this.nations.push(bot);
      }
    }

    _spawnNations() {
      var W = this.W;
      var landIdx = [];
      for (var i = 0; i < this.N; i++) if (this.land[i]) landIdx.push(i);
      if (!landIdx.length) return;

      var picks = this._farthestPoints(landIdx, this.nations.length);
      var cursor = 0;

      for (var k = 0; k < this.nations.length; k++) {
        var n = this.nations[k];
        var placed = false;
        var tries = 0;
        while (!placed && tries < 24) {
          var idx = picks[cursor % picks.length];
          cursor++;
          tries++;
          var px = idx % W;
          var py = (idx / W) | 0;
          if (this._claimSpawn(n, px, py)) placed = true;
        }
        if (!placed) {
          /* Last resort: give it a single cell somewhere free. */
          for (var s = 0; s < landIdx.length; s++) {
            var c = landIdx[s];
            if (this.owner[c] === 0) {
              this.owner[c] = n.id;
              n.land = 1;
              n.cx = c % W;
              n.cy = (c / W) | 0;
              break;
            }
          }
        }
        n.peakLand = n.land;
        n.maxPop = n.land * C.popPerCell;
        n.pop = n.maxPop * 0.55;
      }
    }

    _farthestPoints(landIdx, count) {
      var rng = this.rng;
      var W = this.W;
      var len = landIdx.length;
      var picks = [];
      var first = landIdx[(rng() * len) | 0];
      picks.push(first);

      var trials = Math.min(1800, len);
      for (var k = 1; k < count; k++) {
        var best = -1;
        var bestD = -1;
        for (var t = 0; t < trials; t++) {
          var cand = landIdx[(rng() * len) | 0];
          var cx = cand % W;
          var cy = (cand / W) | 0;
          var minD = Infinity;
          for (var p = 0; p < picks.length; p++) {
            var qx = picks[p] % W;
            var qy = (picks[p] / W) | 0;
            var dx = cx - qx;
            var dy = cy - qy;
            var d = dx * dx + dy * dy;
            if (d < minD) {
              minD = d;
              if (minD <= bestD) break;
            }
          }
          if (minD > bestD) { bestD = minD; best = cand; }
        }
        picks.push(best < 0 ? landIdx[(rng() * len) | 0] : best);
      }
      return picks;
    }

    _claimSpawn(n, px, py) {
      var W = this.W;
      var radius = 3;
      var cells = [];
      for (var dy = -radius; dy <= radius; dy++) {
        for (var dx = -radius; dx <= radius; dx++) {
          if (dx * dx + dy * dy > radius * radius + 1) continue;
          var x = px + dx;
          var y = py + dy;
          if (x < 0 || y < 0 || x >= W || y >= this.H) continue;
          var idx = y * W + x;
          if (this.land[idx] && this.owner[idx] === 0) cells.push(idx);
        }
      }
      if (cells.length < 7) return false;
      for (var i = 0; i < cells.length; i++) {
        this.owner[cells[i]] = n.id;
        n.land++;
      }
      n.cx = px;
      n.cy = py;
      return true;
    }

    /* ---------------------------------------------------------- frontier */

    computeFrontiers() {
      var W = this.W;
      var N = this.N;
      var land = this.land;
      var owner = this.owner;
      var nations = this.nations;
      var i, n;

      for (i = 0; i < nations.length; i++) {
        n = nations[i];
        n.frontier.length = 0;
        n.frontierNeutral = 0;
        n.neighbors = Object.create(null);
        n.coastal.length = 0;
      }

      for (i = 0; i < N; i++) {
        if (!land[i]) continue;
        var o = owner[i];
        if (o <= 0) continue;
        n = nations[o - 1];
        if (!n || !n.alive) continue;

        var x = i % W;
        var coast = false;

        if (i >= W) {
          var up = i - W;
          if (land[up]) this._frontierHit(n, owner[up], up); else coast = true;
        } else coast = true;

        if (i < N - W) {
          var dn = i + W;
          if (land[dn]) this._frontierHit(n, owner[dn], dn); else coast = true;
        } else coast = true;

        if (x > 0) {
          var lf = i - 1;
          if (land[lf]) this._frontierHit(n, owner[lf], lf); else coast = true;
        } else coast = true;

        if (x < W - 1) {
          var rt = i + 1;
          if (land[rt]) this._frontierHit(n, owner[rt], rt); else coast = true;
        } else coast = true;

        if (coast) n.coastal.push(i);
      }
    }

    _frontierHit(n, ownerOfCell, idx) {
      if (ownerOfCell === n.id) return;
      n.frontier.push(idx);
      if (ownerOfCell === 0) n.frontierNeutral++;
      else if (ownerOfCell > 0) n.neighbors[ownerOfCell] = (n.neighbors[ownerOfCell] || 0) + 1;
    }

    /* ------------------------------------------------------------- combat */

    startAttack(n, dirX, dirY, fraction, useDir) {
      if (!n || !n.alive || n.force > 0) return false;
      var f = U.clamp(fraction, 0.05, 1);
      var force = n.pop * f;
      if (force < 5) return false;

      n.pop -= force;
      n.force = force;
      n.hasDir = !!useDir;
      if (useDir) {
        var len = Math.sqrt(dirX * dirX + dirY * dirY) || 1;
        n.dirX = dirX / len;
        n.dirY = dirY / len;
      } else {
        n.dirX = 0;
        n.dirY = 0;
      }
      n.attackUntil = this.time + C.attackDuration;
      n.stuck = 0;
      this.emit('attack', { nation: n });
      return true;
    }

    playerAttack(dirX, dirY, fraction, useDir) {
      if (!this.player || !this.player.alive) return false;
      return this.startAttack(this.player, dirX, dirY, fraction, useDir);
    }

    /* Finish an offensive: unspent troops return to the reserve. */
    _endAttack(n, refund) {
      if (refund && n.force > 0) {
        var cap = n.maxPop || n.land * C.popPerCell;
        n.pop = Math.min(cap, n.pop + n.force);
      }
      n.force = 0;
      n.stuck = 0;
    }

    processAttack(n) {
      var targets = n.frontier;
      if (!targets.length) return;

      var W = this.W;
      var owner = this.owner;
      var nations = this.nations;
      var baseCost = C.unitCost * (1 + n.land * C.costScale) / (n.power || 1);
      var pressureCut = 1 - C.totalWarCostCut * this.pressure;
      var captured = 0;
      var sampleCount = Math.min(14, targets.length);

      while (captured < C.maxCapturesPerTick) {
        var best = -1;
        var bestScore = -1;

        for (var s = 0; s < sampleCount; s++) {
          var t = targets[(Math.random() * targets.length) | 0];
          var o = owner[t];
          if (o === n.id || o === -1 || o === undefined) continue;

          var score = o === 0 ? 2.2 : 1.0;

          if (n.hasDir) {
            var tx = t % W;
            var ty = (t / W) | 0;
            var dx = tx - n.cx;
            var dy = ty - n.cy;
            var len = Math.sqrt(dx * dx + dy * dy) || 1;
            var dot = (dx / len) * n.dirX + (dy / len) * n.dirY;
            if (dot < -0.15) continue;
            score *= 0.38 + (dot + 1) * 0.95;
          }

          if (o > 0) {
            var def = nations[o - 1];
            var density = def.pop / (def.land * 25 + 1);
            score *= 1 + 1.4 / (1 + density);
          }

          if (score > bestScore) { bestScore = score; best = t; }
        }

        if (best < 0) {
          n.stuck++;
          if (n.stuck > 5) {
            n.stuck = 0;
            this._endAttack(n, true);
          }
          return;
        }
        n.stuck = 0;

        var targetOwner = owner[best];
        var cost = baseCost * pressureCut * (targetOwner === 0 ? C.neutralMult : C.enemyMult);

        if (targetOwner > 0) {
          var defender = nations[targetOwner - 1];
          var defence = defender.pop / (defender.land * C.defensePopCells + 1);
          cost *= 1 + Math.min(C.defenseMax, defence);
          /* Larger empires overwhelm smaller ones: momentum, not a stalemate. */
          cost *= U.clamp(defender.land / Math.max(1, n.land), 0.35, 1.15);
        }

        if (n.force < cost) break;   // keep the reserve; expiry refunds it
        n.force -= cost;

        if (targetOwner > 0) {
          var victim = nations[targetOwner - 1];
          victim.pop = Math.max(0, victim.pop - cost * C.defenderLoss);
        }

        this.capture(best, n.id);
        if (n.id === this.playerId) {
          T.Sound.capture(n.land / 4000);
        }
        captured++;
      }
    }

    capture(idx, id) {
      var prev = this.owner[idx];
      if (prev === id) return;

      this.owner[idx] = id;
      var n = this.nations[id - 1];
      n.land++;
      var x = idx % this.W;
      var y = (idx / this.W) | 0;
      n.cx += (x - n.cx) * 0.045;
      n.cy += (y - n.cy) * 0.045;
      if (n.land > n.peakLand) n.peakLand = n.land;

      if (prev > 0) {
        var d = this.nations[prev - 1];
        d.land--;
        if (d.land <= 0) this.eliminate(d, n);
        else this._maybeCollapse(d, n);
      }
    }

    /* A realm that has lost almost everything capitulates to its conqueror.
       This keeps late game wars decisive instead of endless border grinding. */
    _maybeCollapse(d, by) {
      if (!d.alive || d.peakLand < 140) return;
      if (d.land > Math.max(12, d.peakLand * C.collapseAt)) return;
      this.collapse(d, by);
    }

    collapse(d, by) {
      if (!d.alive) return;
      var gained = 0;
      for (var i = 0; i < this.N; i++) {
        if (this.owner[i] === d.id) {
          this.owner[i] = by.id;
          gained++;
        }
      }
      by.land += gained;
      if (by.land > by.peakLand) by.peakLand = by.land;

      d.land = 0;
      d.alive = false;
      d.force = 0;
      d.pop = 0;
      d.killedBy = by.id;
      d.deathAt = this.time;
      by.kills++;

      for (var b = this.boats.length - 1; b >= 0; b--) {
        if (this.boats[b].nationId === d.id) this.boats.splice(b, 1);
      }

      this.emit('collapse', { nation: d, by: by, gained: gained });
      if (d.id === this.playerId) {
        this.playerDead = true;
        this.emit('playerDead', { nation: d });
      }
    }

    eliminate(d, by) {
      if (!d.alive) return;
      d.alive = false;
      d.land = 0;
      d.force = 0;
      d.pop = 0;
      d.killedBy = by ? by.id : 0;
      d.deathAt = this.time;
      if (by) by.kills++;
      for (var i = this.boats.length - 1; i >= 0; i--) {
        if (this.boats[i].nationId === d.id) this.boats.splice(i, 1);
      }
      this.emit('eliminate', { nation: d, by: by });
      if (d.id === this.playerId) {
        this.playerDead = true;
        this.emit('playerDead', { nation: d });
      }
    }

    /* -------------------------------------------------------------- boats */

    launchBoat(n, dirX, dirY, targetX, targetY) {
      var B = C.boat;
      if (!n || !n.alive) return false;
      if (this.time < n.boatCd) return false;
      if (!n.coastal.length) return false;

      var cost = Math.max(B.minTroops, n.pop * B.cost);
      if (n.pop < cost) return false;

      var W = this.W;
      var useTarget = (targetX != null && targetY != null);
      var useDir = !!(dirX || dirY);
      var best = -1;
      var landing = null;

      if (useTarget) {
        /* Aim for the nearest reachable coast of the chosen target. */
        var bestD = Infinity;
        for (var i = 0; i < n.coastal.length; i++) {
          var c = n.coastal[i];
          var cx0 = c % W;
          var cy0 = (c / W) | 0;
          var dx0 = cx0 - targetX;
          var dy0 = cy0 - targetY;
          var d2 = dx0 * dx0 + dy0 * dy0;
          if (d2 < bestD) { bestD = d2; best = c; }
        }
        landing = this.findLandNear(targetX, targetY, n, 40);
        if (!landing) return false;
      } else {
        var bestScore = -2;
        var stride = Math.max(1, (n.coastal.length / 28) | 0);
        for (var k = 0; k < n.coastal.length; k += stride) {
          var c2 = n.coastal[k];
          var cx2 = c2 % W;
          var cy2 = (c2 / W) | 0;
          var score;
          if (useDir) {
            var dx2 = cx2 - n.cx;
            var dy2 = cy2 - n.cy;
            var len = Math.sqrt(dx2 * dx2 + dy2 * dy2) || 1;
            score = (dx2 / len) * dirX + (dy2 / len) * dirY + Math.random() * 0.2;
          } else {
            score = Math.random();
          }
          if (score > bestScore) { bestScore = score; best = c2; }
        }
        if (best < 0) return false;
        landing = this.findLanding(best, n, useDir ? dirX : 0, useDir ? dirY : 0);
        if (!landing) return false;
      }

      if (best < 0) return false;

      n.pop -= cost;
      n.boatCd = this.time + B.cooldown;
      this.boats.push({
        nationId: n.id,
        x: (best % W) + 0.5,
        y: ((best / W) | 0) + 0.5,
        tx: landing.x + 0.5,
        ty: landing.y + 0.5,
        force: cost,
        color: n.rgb,
        landed: false
      });
      this.emit('boat', { nation: n });
      return true;
    }

    /* Nearest land owned by someone else, spiralling out from a point. */
    findLandNear(tx, ty, n, maxR) {
      var W = this.W;
      var H = this.H;
      tx = U.clamp(Math.round(tx), 0, W - 1);
      ty = U.clamp(Math.round(ty), 0, H - 1);
      for (var r = 0; r <= maxR; r++) {
        for (var dy = -r; dy <= r; dy++) {
          for (var dx = -r; dx <= r; dx++) {
            if (Math.max(Math.abs(dx), Math.abs(dy)) !== r) continue;
            var x = tx + dx;
            var y = ty + dy;
            if (x < 0 || y < 0 || x >= W || y >= H) continue;
            var idx = y * W + x;
            if (this.land[idx] && this.owner[idx] !== n.id) {
              return { x: x, y: y };
            }
          }
        }
      }
      return null;
    }

    findLanding(start, n, dirX, dirY) {
      var W = this.W;
      var H = this.H;
      var sx = (start % W) + 0.5;
      var sy = ((start / W) | 0) + 0.5;
      var useDir = !!(dirX || dirY);
      var baseAng = useDir ? Math.atan2(dirY, dirX) : Math.random() * Math.PI * 2;

      for (var a = 0; a < 9; a++) {
        var ang = baseAng + (a === 0 ? 0 : (a % 2 ? 1 : -1) * Math.ceil(a / 2) * 0.34);
        var dx = Math.cos(ang);
        var dy = Math.sin(ang);
        var x = sx;
        var y = sy;
        for (var d = 1; d <= C.boat.maxDist; d++) {
          x += dx;
          y += dy;
          if (x < 1 || y < 1 || x >= W - 1 || y >= H - 1) break;
          var ix = x | 0;
          var iy = y | 0;
          var idx = iy * W + ix;
          if (this.land[idx] && this.owner[idx] !== n.id && d >= 1) {
            return { x: ix, y: iy };
          }
        }
      }
      return null;
    }

    updateBoats(dt) {
      var B = C.boat;
      for (var k = this.boats.length - 1; k >= 0; k--) {
        var b = this.boats[k];
        if (b.landed) { this.boats.splice(k, 1); continue; }
        var dx = b.tx - b.x;
        var dy = b.ty - b.y;
        var dist = Math.sqrt(dx * dx + dy * dy);
        var step = B.speed * dt;
        if (dist <= step + 0.5) {
          this.landBoat(b);
          this.boats.splice(k, 1);
        } else {
          b.x += (dx / dist) * step;
          b.y += (dy / dist) * step;
        }
      }
    }

    landBoat(b) {
      var n = this.nations[b.nationId - 1];
      if (!n || !n.alive) return;
      var W = this.W;
      var cx = b.tx | 0;
      var cy = b.ty | 0;
      var R = C.boat.claimRadius;
      var baseCost = C.unitCost * (1 + n.land * C.costScale);
      var spots = [];

      for (var dy = -R; dy <= R; dy++) {
        for (var dx = -R; dx <= R; dx++) {
          var d2 = dx * dx + dy * dy;
          if (d2 > R * R + 1) continue;
          var x = cx + dx;
          var y = cy + dy;
          if (x < 0 || y < 0 || x >= W || y >= this.H) continue;
          var idx = y * W + x;
          if (!this.land[idx]) continue;
          if (this.owner[idx] === n.id) continue;
          spots.push({ idx: idx, d: d2 });
        }
      }
      spots.sort(function (a, b2) { return a.d - b2.d; });

      var budget = b.force;
      for (var i = 0; i < spots.length; i++) {
        var o = this.owner[spots[i].idx];
        var cost = baseCost * (o === 0 ? C.neutralMult : C.enemyMult * 2.3);
        if (budget < cost) break;
        budget -= cost;
        if (o > 0) {
          var victim = this.nations[o - 1];
          victim.pop = Math.max(0, victim.pop - cost * C.defenderLoss);
        }
        this.capture(spots[i].idx, n.id);
      }
      if (n.id === this.playerId) T.Sound.capture(1.2);
    }

    /* ---------------------------------------------------------------- tick */

    step(dt) {
      if (this.over || this.paused) return;

      this.time += dt;
      this.tick++;

      this.pressure = U.clamp((this.time - C.totalWarAt) / C.totalWarRamp, 0, 1);
      if (!this._warAnnounced && this.pressure > 0) {
        this._warAnnounced = true;
        this.emit('totalWar', {});
      }
      if (!this._limitWarned && this.time >= C.matchTimeLimit - 60) {
        this._limitWarned = true;
        this.emit('timeLimit', {});
      }

      var nations = this.nations;
      var i, n;
      var growthBoost = 1 + 0.35 * this.pressure;

      for (i = 0; i < nations.length; i++) {
        n = nations[i];
        if (!n.alive) continue;

        n.maxPop = n.land * C.popPerCell;
        if (n.pop < n.maxPop) {
          n.pop = Math.min(n.maxPop, n.pop + n.land * C.growthPerCell * growthBoost * (n.power || 1) * dt);
        } else if (n.pop > n.maxPop) {
          n.pop = Math.max(n.maxPop, n.pop - n.pop * 0.1 * dt);
        }

        if (n.force > 0 && this.time > n.attackUntil) this._endAttack(n, true);
      }

      if (T.AI && T.AI.step) T.AI.step(this, dt);

      for (i = 0; i < nations.length; i++) {
        n = nations[i];
        if (n.alive && n.force > 0) this.processAttack(n);
      }

      this.updateBoats(dt);

      this.frontierTimer -= dt;
      if (this.frontierTimer <= 0) {
        this.computeFrontiers();
        this.frontierTimer = C.frontierInterval;
      }

      this._checkVictory();
    }

    _checkVictory() {
      if (this.over) return;
      var leader = null;
      var alive = 0;
      for (var i = 0; i < this.nations.length; i++) {
        var n = this.nations[i];
        if (!n.alive) continue;
        alive++;
        if (!leader || n.land > leader.land) leader = n;
      }
      if (!leader) return;
      if (leader.land >= this.totalLand * C.winShare ||
          (alive === 1 && leader.land >= this.totalLand * 0.5) ||
          this.time >= C.matchTimeLimit) {
        this.finish(leader);
      }
    }

    finish(winner) {
      if (this.over) return;
      this.over = true;
      this.winner = winner;
      this.emit('win', { nation: winner });
    }

    /* -------------------------------------------------------------- events */

    emit(type, data) {
      var ev = { type: type, time: this.time, data: data || {} };
      this.events.push(ev);
      if (this.events.length > 90) this.events.shift();
      if (typeof this.onEvent === 'function') this.onEvent(ev);
    }

    /* -------------------------------------------------------------- queries */

    share(n) {
      return this.totalLand ? (n.land / this.totalLand) * 100 : 0;
    }

    ranking() {
      var arr = this.nations.slice();
      arr.sort(function (a, b) {
        if (a.alive !== b.alive) return a.alive ? -1 : 1;
        if (!a.alive) {
          /* Later eliminations placed higher; peak size breaks ties. */
          if (b.deathAt !== a.deathAt) return b.deathAt - a.deathAt;
          return b.peakLand - a.peakLand;
        }
        return b.land - a.land;
      });
      return arr;
    }

    nationAt(x, y) {
      if (x < 0 || y < 0 || x >= this.W || y >= this.H) return null;
      var o = this.owner[(y | 0) * this.W + (x | 0)];
      return o > 0 ? this.nations[o - 1] : null;
    }
  }

  T.Game = Game;
  T.Nation = Nation;
})();

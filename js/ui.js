/* =====================================================================
   ui.js — menu controls, HUD, leaderboard, feed, toasts and modals.
   Pure DOM. No framework.
   ===================================================================== */
(function () {
  'use strict';
  var T = (window.T = window.T || {});
  var U = T.util;
  var C = T.CONFIG;

  function rangeFill(el) {
    var min = Number(el.min || 0);
    var max = Number(el.max || 100);
    var v = Number(el.value);
    var pct = max > min ? ((v - min) / (max - min)) * 100 : 0;
    el.style.setProperty('--fill', pct + '%');
  }

  class UI {
    constructor(app) {
      this.app = app;
      this.game = null;
      this.lastStats = 0;
      this.lastBoard = 0;
      this.lastMini = 0;
      this.feedItems = [];
      this.resultMode = 'end';
      this._lastSelf = {};

      this._cache();
      this._readSettings();
      this._buildMenu();
      this._bind();
      this._syncSettings();
    }

    _cache() {
      var ids = [
        'menu', 'hud', 'pause-screen', 'result-screen', 'loader', 'game',
        'opt-name', 'opt-colors', 'opt-maps', 'opt-bots', 'opt-bots-val', 'opt-diff', 'btn-play',
        'opt-troops', 'opt-troops-val',
        'self-dot', 'self-name', 'self-land', 'self-pct', 'self-pop',
        'board-panel', 'board', 'btn-board-toggle',
        'btn-pause', 'btn-speed', 'btn-sound', 'btn-full', 'btn-menu',
        'minimap', 'btn-follow',
        'btn-attack', 'btn-boats',
        'feed', 'toasts',
        'spectate-bar', 'spec-name', 'btn-spectate-menu',
        'btn-resume', 'btn-restart', 'btn-quit',
        'result-kicker', 'result-title', 'result-sub', 'result-stats', 'result-board',
        'btn-again', 'btn-result-menu'
      ];
      this.d = {};
      for (var i = 0; i < ids.length; i++) {
        this.d[ids[i]] = U.$(ids[i]);
      }
    }

    _readSettings() {
      var s = this.app.settings;
      var saved = U.storage.get('settings', null) || {};
      if (typeof saved.name === 'string' && saved.name) s.name = saved.name.slice(0, 14);
      if (typeof saved.colorIndex === 'number') s.colorIndex = U.clamp(saved.colorIndex, 0, C.palette.length - 1);
      if (typeof saved.map === 'string') s.map = saved.map;
      if (typeof saved.bots === 'number') s.bots = U.clamp(saved.bots, 3, 28);
      if (typeof saved.difficulty === 'string') s.difficulty = saved.difficulty;
      if (typeof saved.troops === 'number') s.troops = U.clamp(saved.troops, 0.05, 1);
      if (typeof saved.sound === 'boolean') s.sound = saved.sound;
    }

    saveSettings() {
      U.storage.set('settings', this.app.settings);
    }

    /* --------------------------------------------------------------- menu */

    _buildMenu() {
      var self = this;
      var app = this.app;
      var s = app.settings;

      /* colours */
      var row = this.d['opt-colors'];
      row.innerHTML = '';
      C.palette.forEach(function (c, i) {
        var b = document.createElement('button');
        b.type = 'button';
        b.className = 'swatch' + (i === s.colorIndex ? ' sel' : '');
        b.style.background = c.hex;
        b.title = c.name;
        b.setAttribute('role', 'radio');
        b.setAttribute('aria-label', c.name);
        b.setAttribute('aria-checked', String(i === s.colorIndex));
        b.addEventListener('click', function () {
          s.colorIndex = i;
          var all = row.children;
          for (var k = 0; k < all.length; k++) {
            all[k].classList.toggle('sel', k === i);
            all[k].setAttribute('aria-checked', String(k === i));
          }
          T.Sound.click();
        });
        row.appendChild(b);
      });

      /* maps */
      var maps = this.d['opt-maps'];
      maps.innerHTML = '';
      C.maps.forEach(function (m) {
        var b = document.createElement('button');
        b.type = 'button';
        b.className = 'chip' + (m.id === s.map ? ' sel' : '');
        b.setAttribute('role', 'radio');
        b.setAttribute('aria-checked', String(m.id === s.map));
        var name = document.createElement('b');
        name.textContent = m.name;
        var desc = document.createElement('span');
        desc.textContent = m.desc;
        b.appendChild(name);
        b.appendChild(desc);
        b.addEventListener('click', function () {
          s.map = m.id;
          for (var k = 0; k < maps.children.length; k++) {
            var on = maps.children[k] === b;
            maps.children[k].classList.toggle('sel', on);
            maps.children[k].setAttribute('aria-checked', String(on));
          }
          T.Sound.click();
        });
        maps.appendChild(b);
      });

      /* difficulty */
      var diff = this.d['opt-diff'];
      diff.innerHTML = '';
      C.difficulties.forEach(function (d) {
        var b = document.createElement('button');
        b.type = 'button';
        b.className = 'chip' + (d.id === s.difficulty ? ' sel' : '');
        b.setAttribute('role', 'radio');
        b.setAttribute('aria-checked', String(d.id === s.difficulty));
        var name = document.createElement('b');
        name.textContent = d.name;
        var desc = document.createElement('span');
        desc.textContent = d.desc;
        b.appendChild(name);
        b.appendChild(desc);
        b.addEventListener('click', function () {
          s.difficulty = d.id;
          for (var k = 0; k < diff.children.length; k++) {
            var on = diff.children[k] === b;
            diff.children[k].classList.toggle('sel', on);
            diff.children[k].setAttribute('aria-checked', String(on));
          }
          T.Sound.click();
        });
        diff.appendChild(b);
      });
    }

    _syncSettings() {
      var s = this.app.settings;
      this.d['opt-name'].value = s.name;
      this.d['opt-bots'].value = s.bots;
      this.d['opt-bots-val'].textContent = s.bots;
      this.d['opt-troops'].value = Math.round(s.troops * 100);
      this.d['opt-troops-val'].textContent = Math.round(s.troops * 100) + '%';
      rangeFill(this.d['opt-bots']);
      rangeFill(this.d['opt-troops']);
      this._updateSoundIcon();
    }

    _bind() {
      var self = this;
      var app = this.app;
      var d = this.d;

      d['opt-name'].addEventListener('input', function () {
        app.settings.name = this.value;
      });

      d['opt-bots'].addEventListener('input', function () {
        app.settings.bots = Number(this.value);
        d['opt-bots-val'].textContent = this.value;
        rangeFill(this);
      });

      d['opt-troops'].addEventListener('input', function () {
        var v = Number(this.value) / 100;
        app.settings.troops = v;
        app.input.fraction = v;
        d['opt-troops-val'].textContent = this.value + '%';
        rangeFill(this);
      });

      d['btn-play'].addEventListener('click', function () {
        T.Sound.init();
        T.Sound.click();
        app.settings.name = d['opt-name'].value.trim() || 'Conqueror';
        self.saveSettings();
        app.startGame();
      });

      d['opt-name'].addEventListener('keydown', function (e) {
        if (e.key === 'Enter') d['btn-play'].click();
      });

      /* HUD */
      d['btn-pause'].addEventListener('click', function () { app.togglePause(); });
      d['btn-menu'].addEventListener('click', function () { app.pause(true); });
      d['btn-speed'].addEventListener('click', function () { app.cycleSpeed(); });
      d['btn-sound'].addEventListener('click', function () {
        app.setSound(!app.settings.sound);
        self.saveSettings();
      });
      d['btn-full'].addEventListener('click', function () { app.toggleFullscreen(); });

      d['btn-board-toggle'].addEventListener('click', function () {
        var panel = d['board-panel'];
        var collapsed = panel.classList.toggle('collapsed');
        this.setAttribute('aria-expanded', String(!collapsed));
        this.innerHTML = collapsed ? '+' : '&minus;';
      });

      d['btn-follow'].addEventListener('click', function () {
        app.setFollow(!app.input.follow);
      });

      d['btn-attack'].addEventListener('click', function () {
        var g = app.game;
        if (!g || !g.player || !g.player.alive) return;
        if (g.playerAttack(0, 0, app.settings.troops, false)) T.Sound.attack();
      });

      d['btn-boats'].addEventListener('click', function () {
        var g = app.game;
        if (!g || !g.player || !g.player.alive) return;
        var n = g.player;
        /* Aim at the biggest rival, or just pick a coast. */
        var best = null, bestD = Infinity;
        for (var i = 0; i < g.nations.length; i++) {
          var o = g.nations[i];
          if (!o.alive || o.id === n.id) continue;
          var dx = o.cx - n.cx, dy = o.cy - n.cy;
          var dd = dx * dx + dy * dy;
          if (dd < bestD) { bestD = dd; best = o; }
        }
        var ok = best ? g.launchBoat(n, best.cx - n.cx, best.cy - n.cy, best.cx, best.cy) : g.launchBoat(n, 0, 0);
        if (ok) T.Sound.boat();
      });

      /* Minimap navigation. */
      d['minimap'].addEventListener('pointerdown', function (e) {
        var g = app.game;
        if (!g) return;
        var r = this.getBoundingClientRect();
        var fx = (e.clientX - r.left) / r.width;
        var fy = (e.clientY - r.top) / r.height;
        app.renderer.centerOn(fx * g.W, fy * g.H);
        app.setFollow(false);
      });

      /* Pause modal */
      d['btn-resume'].addEventListener('click', function () { app.pause(false); });
      d['btn-restart'].addEventListener('click', function () { app.restart(); });
      d['btn-quit'].addEventListener('click', function () { app.quitToMenu(); });

      /* Result modal */
      d['btn-again'].addEventListener('click', function () {
        if (self.resultMode === 'dead') {
          self.hideResult();
        } else {
          app.restart();
        }
      });
      d['btn-result-menu'].addEventListener('click', function () { app.quitToMenu(); });
      d['btn-spectate-menu'].addEventListener('click', function () { app.quitToMenu(); });

      window.addEventListener('keydown', function (e) {
        if (e.key === 'Enter' && !d['result-screen'].hidden) {
          if (self.resultMode === 'dead') self.hideResult();
        }
      });
    }

    /* ------------------------------------------------------------ lifecycle */

    startGame(game) {
      var self = this;
      this.game = game;
      this.feedItems = [];
      this.d['feed'].innerHTML = '';
      this.d['toasts'].innerHTML = '';
      this.d['spectate-bar'].hidden = true;
      this.resultMode = 'end';
      this.hideResult();
      this.d['pause-screen'].hidden = true;
      this.d['menu'].hidden = true;
      this.d['hud'].hidden = false;
      this.d['hud'].classList.add('active');
      this.d['hud'].setAttribute('aria-hidden', 'false');
      this.d['board-panel'].classList.remove('collapsed');
      this.d['btn-board-toggle'].setAttribute('aria-expanded', 'true');
      this.d['btn-board-toggle'].innerHTML = '&minus;';

      this.d['self-name'].textContent = game.player.name;
      this.d['self-dot'].style.background = U.rgbCss(game.player.rgb);
      this.d['self-dot'].style.color = U.rgbCss(game.player.rgb);

      game.onEvent = function (ev) { self._onEvent(ev); };
      this.renderBoard(game.ranking(), this.d['board'], 8, game);
      this._updateHud(game, true);
      this._pushFeed('The world is unclaimed. Drag from your land to expand.');
      this.saveSettings();

      setTimeout(function () {
        if (self.game !== game) return;
        self.toast('Drag from your land to attack. Click the sea to send a boat.', 'gold');
      }, 900);
    }

    quit() {
      this.game = null;
      this.d['hud'].hidden = true;
      this.d['hud'].classList.remove('active');
      this.d['hud'].setAttribute('aria-hidden', 'true');
      this.d['menu'].hidden = false;
      this.d['pause-screen'].hidden = true;
      this.d['spectate-bar'].hidden = true;
      this.hideResult();
      this.d['toasts'].innerHTML = '';
    }

    showPause(on) {
      this.d['pause-screen'].hidden = !on;
    }

    /* -------------------------------------------------------------- events */

    _onEvent(ev) {
      var g = this.game;
      if (!g) return;

      if (ev.type === 'eliminate') {
        var dead = ev.data.nation;
        var by = ev.data.by;
        this._pushFeed(
          this._nameEl(dead.name, dead.rgb),
          ' was wiped out by ',
          by ? this._nameEl(by.name, by.rgb) : null,
          '.'
        );

        if (dead.id !== g.playerId) {
          this.toast(dead.name + ' has been eliminated', 'bad');
        }
      } else if (ev.type === 'collapse') {
        var fallen = ev.data.nation;
        var conqueror = ev.data.by;
        this._pushFeed(
          this._nameEl(fallen.name, fallen.rgb),
          ' capitulated to ',
          this._nameEl(conqueror.name, conqueror.rgb),
          '.'
        );
        if (fallen.id !== g.playerId) {
          this.toast(fallen.name + ' has capitulated', 'gold');
        }
      } else if (ev.type === 'totalWar') {
        this.toast('Total war has begun', 'gold');
        this._pushFeed('Total war: armies advance with renewed ferocity.');
      } else if (ev.type === 'timeLimit') {
        this.toast('One minute left — the largest realm will win', 'gold');
        this._pushFeed('The war council will crown the largest realm in one minute.');
      } else if (ev.type === 'win') {
        this.showEnd(ev.data.nation);
      } else if (ev.type === 'playerDead') {
        var killer = ev.data.nation.killedBy ? g.nations[ev.data.nation.killedBy - 1] : null;
        this.toast('Your empire has fallen', 'bad');
        this.showEliminated(killer);
      }
    }

    _nameEl(name, rgb) {
      var s = document.createElement('b');
      s.textContent = name;
      if (rgb) s.style.color = U.rgbCss(rgb);
      return s;
    }

    _pushFeed() {
      var li = document.createElement('li');
      var fx = document.createElement('span');
      fx.className = 'fx';
      fx.textContent = '\u2691';
      li.appendChild(fx);
      for (var i = 0; i < arguments.length; i++) {
        var a = arguments[i];
        if (a == null) continue;
        if (typeof a === 'string') li.appendChild(document.createTextNode(a));
        else li.appendChild(a);
      }
      var feed = this.d['feed'];
      feed.insertBefore(li, feed.firstChild);
      while (feed.children.length > 5) feed.removeChild(feed.lastChild);
    }

    toast(text, kind) {
      var t = document.createElement('div');
      t.className = 'toast' + (kind ? ' ' + kind : '');
      t.textContent = text;
      this.d['toasts'].appendChild(t);
      var box = this.d['toasts'];
      setTimeout(function () {
        t.style.transition = 'opacity .3s, transform .3s';
        t.style.opacity = '0';
        t.style.transform = 'translateY(-6px)';
        setTimeout(function () { if (t.parentNode) t.parentNode.removeChild(t); }, 320);
      }, 2400);
      while (box.children.length > 3) box.removeChild(box.firstChild);
    }

    /* --------------------------------------------------------------- update */

    update(dt) {
      var g = this.game;
      if (!g) return;
      var now = U.now();

      if (now - this.lastStats > 90) {
        this.lastStats = now;
        this._updateHud(g, false);
      }
      if (now - this.lastBoard > 280) {
        this.lastBoard = now;
        this.renderBoard(g.ranking(), this.d['board'], 8, g);
      }
      if (now - this.lastMini > 180) {
        this.lastMini = now;
        if (this.app.renderer) this.app.renderer.drawMinimap(this.d['minimap']);
      }
    }

    _updateHud(g, force) {
      var p = g.player;
      if (!p) return;

      var share = g.share(p);
      var land = p.land;
      var pop = Math.floor(p.pop);

      if (force || this._lastSelf.land !== land) {
        this.d['self-land'].textContent = U.fmtInt(land);
        this.d['self-pct'].textContent = U.fmtPct(share);
        this._lastSelf.land = land;
      }
      if (force || this._lastSelf.pop !== pop) {
        this.d['self-pop'].textContent = U.fmtInt(pop);
        this._lastSelf.pop = pop;
      }

      var attacking = p.force > 0;
      var btn = this.d['btn-attack'];
      if (attacking) {
        btn.textContent = 'Attacking\u2026';
        btn.disabled = true;
        btn.style.opacity = '.65';
      } else {
        btn.textContent = p.alive ? 'Attack all sides' : 'Eliminated';
        btn.disabled = !p.alive;
        btn.style.opacity = p.alive ? '1' : '.5';
      }

      /* Spectator state. */
      var bar = this.d['spectate-bar'];
      if (!p.alive) {
        bar.hidden = false;
        var killer = p.killedBy ? g.nations[p.killedBy - 1] : null;
        this.d['spec-name'].textContent = killer ? ('the world after ' + killer.name) : 'the world';
      } else if (this.d['result-screen'].hidden) {
        bar.hidden = true;
      }

      /* Follow button state. */
      var f = this.d['btn-follow'];
      f.setAttribute('aria-pressed', String(this.app.input.follow));
    }

    renderBoard(list, target, max, game) {
      var rows = Math.min(max, list.length);
      while (target.children.length < rows) {
        var li = document.createElement('li');
        li.className = 'board-row';
        var rk = document.createElement('span');
        rk.className = 'rank';
        var nm = document.createElement('span');
        nm.className = 'board-name';
        var sw = document.createElement('i');
        sw.className = 'board-swatch';
        var tx = document.createElement('span');
        nm.appendChild(sw);
        nm.appendChild(tx);
        var pc = document.createElement('span');
        pc.className = 'board-pct';
        li.appendChild(rk);
        li.appendChild(nm);
        li.appendChild(pc);
        target.appendChild(li);
      }
      while (target.children.length > rows) target.removeChild(target.lastChild);

      for (var i = 0; i < rows; i++) {
        var n = list[i];
        var row = target.children[i];
        row.classList.toggle('me', n.id === game.playerId);
        row.classList.toggle('dead', !n.alive);
        row.children[0].textContent = String(i + 1);
        row.children[1].children[0].style.background = U.rgbCss(n.rgb);
        row.children[1].children[1].textContent = n.name;
        row.children[2].textContent = n.alive ? U.fmtPct(game.share(n)) : '\u2014';
      }
    }

    /* --------------------------------------------------------------- result */

    showEliminated(killer) {
      var g = this.game;
      if (!g) return;
      var p = g.player;
      this.resultMode = 'dead';
      this.d['result-kicker'].textContent = 'Eliminated';
      this.d['result-title'].textContent = 'Your empire has fallen';
      this.d['result-sub'].textContent = killer
        ? (killer.name + ' took your last province. The war continues without you.')
        : 'Your last province has been taken. The war continues without you.';
      this._renderResult(p, g);
      this.d['btn-again'].textContent = 'Spectate';
      this.d['result-screen'].hidden = false;
      this.d['pause-screen'].hidden = true;
    }

    showEnd(winner) {
      var g = this.game;
      if (!g) return;
      var p = g.player;
      var won = p && winner.id === p.id;
      this.resultMode = 'end';
      this.d['result-kicker'].textContent = won ? 'Victory' : 'Defeat';
      this.d['result-title'].textContent = won ? 'The world is yours' : (winner.name + ' rules the world');
      this.d['result-sub'].textContent = won
        ? 'Every province flies your banner. A conquest for the histories.'
        : 'Your rivals outgrew you. Sharpen your strategy and try again.';
      this._renderResult(p, g);
      this.d['btn-again'].textContent = 'Play again';
      this.d['result-screen'].hidden = false;
      this.d['pause-screen'].hidden = true;
      if (won) T.Sound.win(); else T.Sound.lose();
    }

    _renderResult(p, g) {
      var stats = this.d['result-stats'];
      stats.innerHTML = '';
      var alive = p && p.alive;
      var items = [
        { k: 'Land', v: U.fmtPct(g.share(p)) },
        { k: 'Peak land', v: U.fmtInt(p.peakLand || p.land) },
        { k: 'Eliminations', v: String(p.kills || 0) },
        { k: 'Time', v: this._time(g.time) },
        { k: 'Troops', v: U.fmtInt(p.pop) },
        { k: 'Rivals left', v: String(g.nations.filter(function (n) { return n.alive && (!p || n.id !== p.id); }).length) }
      ];
      /* If the player is dead, replace troop count with final rank. */
      if (!alive) {
        var rank = 1;
        var sorted = g.ranking();
        for (var i = 0; i < sorted.length; i++) if (sorted[i].id === p.id) { rank = i + 1; break; }
        items[4] = { k: 'Placement', v: '#' + rank };
      }
      for (var s = 0; s < items.length; s++) {
        var box = document.createElement('div');
        box.className = 'rstat';
        var b = document.createElement('b');
        b.textContent = items[s].v;
        var sp = document.createElement('span');
        sp.textContent = items[s].k;
        box.appendChild(b);
        box.appendChild(sp);
        stats.appendChild(box);
      }
      this.renderBoard(g.ranking(), this.d['result-board'], 10, g);
    }

    _time(sec) {
      var m = Math.floor(sec / 60);
      var s = Math.floor(sec % 60);
      return m + ':' + (s < 10 ? '0' : '') + s;
    }

    hideResult() {
      this.d['result-screen'].hidden = true;
    }

    /* --------------------------------------------------------------- misc */

    _updateSoundIcon() {
      var on = this.app.settings.sound;
      this.d['btn-sound'].innerHTML = on ? '&#128266;' : '&#128263;';
      this.d['btn-sound'].classList.toggle('on', on);
      this.d['btn-sound'].setAttribute('aria-label', on ? 'Mute sound' : 'Unmute sound');
    }

    setSound(on) {
      this.app.settings.sound = on;
      this._updateSoundIcon();
    }

    setSpeedLabel(speed) {
      this.d['btn-speed'].textContent = speed + '\u00d7';
      this.d['btn-speed'].classList.toggle('on', speed > 1);
    }

    setFollow(on) {
      this.d['btn-follow'].setAttribute('aria-pressed', String(on));
    }

    setFraction(v) {
      this.d['opt-troops'].value = Math.round(v * 100);
      this.d['opt-troops-val'].textContent = Math.round(v * 100) + '%';
      rangeFill(this.d['opt-troops']);
    }

    showLoader(on) {
      this.d['loader'].hidden = !on;
    }
  }

  T.UI = UI;
})();

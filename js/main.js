/* =====================================================================
   main.js — bootstrap and game loop.
   This is the entry point: it wires the simulation, renderer, input and
   UI together. Start reading here, then follow into game.js.
   ===================================================================== */
(function () {
  'use strict';
  var T = (window.T = window.T || {});
  var U = T.util;
  var C = T.CONFIG;

  var app = {
    game: null,
    renderer: null,
    input: null,
    ui: null,
    settings: {
      name: 'Conqueror',
      colorIndex: 0,
      map: 'continents',
      bots: 14,
      difficulty: 'normal',
      troops: 0.5,
      sound: true
    },
    paused: false,
    last: 0,
    acc: 0
  };
  T.app = app;

  /* ------------------------------------------------------------- lifecycle */

  app.startGame = function () {
    var ui = app.ui;
    ui.showLoader(true);
    app.paused = false;

    /* A short timeout lets the loader paint before world generation blocks. */
    setTimeout(function () {
      try {
        var opts = {
          name: app.settings.name,
          colorIndex: app.settings.colorIndex,
          map: app.settings.map,
          bots: app.settings.bots,
          difficulty: app.settings.difficulty,
          seed: (Date.now() ^ ((Math.random() * 0xffffffff) >>> 0)) >>> 0
        };

        var g = new T.Game(opts);
        app.game = g;
        app.ui.startGame(g);
        app.renderer.setGame(g);
        app.input.attach(g);
        app.input.enabled = true;
        app.input.fraction = app.settings.troops;
        app.ui.setFraction(app.settings.troops);
        app.ui.setSpeedLabel(g.speed);
        app.paused = false;
        app.acc = 0;
        app.last = U.now();
        app.ui.showLoader(false);
        T.Sound.start();
      } catch (err) {
        app.ui.showLoader(false);
        app.ui.toast('Could not generate that world', 'bad');
        if (window.console) console.error(err);
      }
    }, 40);
  };

  app.restart = function () {
    app.paused = false;
    if (app.ui) app.ui.hideResult();
    app.startGame();
  };

  app.quitToMenu = function () {
    app.paused = false;
    app.game = null;
    app.acc = 0;
    if (app.input) {
      app.input.game = null;
      app.input.preview.active = false;
      app.input.enabled = true;
    }
    if (app.ui) app.ui.quit();
  };

  app.pause = function (on) {
    if (!app.game || app.game.over) return;
    app.paused = !!on;
    app.game.paused = !!on;
    app.acc = 0;
    if (app.ui) app.ui.showPause(!!on);
    if (app.input) {
      app.input.enabled = !on;
      if (on) {
        app.input.preview.active = false;
        app.input._clearBody();
      }
    }
    if (on) T.Sound.click();
  };

  app.togglePause = function () {
    if (!app.game || app.game.over) return;
    if (app.ui && app.ui.d['result-screen'] && !app.ui.d['result-screen'].hidden) return;
    app.pause(!app.paused);
  };

  app.cycleSpeed = function () {
    if (!app.game) return;
    var s = app.game.speed;
    app.game.speed = s === 1 ? 2 : s === 2 ? 3 : 1;
    if (app.ui) app.ui.setSpeedLabel(app.game.speed);
    T.Sound.click();
  };

  app.setSound = function (on) {
    app.settings.sound = !!on;
    T.Sound.init();
    T.Sound.setEnabled(!!on);
    if (app.ui) app.ui.setSound(!!on);
    if (on) T.Sound.click();
  };

  app.setFollow = function (on) {
    if (!app.input) return;
    app.input.follow = !!on;
    if (app.ui) app.ui.setFollow(!!on);
  };

  app.toggleFullscreen = function () {
    try {
      if (!document.fullscreenElement) {
        document.documentElement.requestFullscreen();
      } else {
        document.exitFullscreen();
      }
    } catch (e) {}
  };

  /* ------------------------------------------------------------------ loop */

  function frame(ts) {
    requestAnimationFrame(frame);

    var dt = (ts - app.last) / 1000;
    if (!app.last) dt = 0;
    app.last = ts;
    if (dt > 0.12) dt = 0.12;
    if (dt < 0) dt = 0;

    var g = app.game;
    if (!g || !app.renderer) return;

    if (!app.paused && !g.over) {
      app.acc += dt * g.speed;
      var stepDt = 1 / C.simRate;
      var steps = 0;
      while (app.acc >= stepDt && steps < C.maxCatchUp) {
        g.step(stepDt);
        app.acc -= stepDt;
        steps++;
        if (g.over) break;
      }
      if (app.acc > stepDt * 8) app.acc = 0;
    }

    app.input.updateCamera(dt);

    /* Smoothly trail the player unless they grabbed the camera. */
    if (app.input.follow && g.player && g.player.alive) {
      var k = Math.min(1, dt * 5);
      var cam = app.renderer.cam;
      cam.x += (g.player.cx - cam.x) * k;
      cam.y += (g.player.cy - cam.y) * k;
      app.renderer.clampCamera();
    }

    app.renderer.update(false);
    app.renderer.draw(app.input.preview);
    app.ui.update(dt);
  }

  /* ------------------------------------------------------------------ boot */

  function boot() {
    var canvas = U.$('game');
    app.renderer = new T.Renderer(canvas, null);
    app.input = new T.Input(canvas, app.renderer);
    app.ui = new T.UI(app);

    T.Sound.setEnabled(app.settings.sound);
    app.ui.setSpeedLabel(1);
    app.ui.setFollow(true);

    app.input.onPause = app.togglePause;
    app.input.onFollowChange = function (on) { app.setFollow(on); };
    app.input.onMute = function () { app.setSound(!app.settings.sound); };
    app.input.onFraction = function (f) {
      app.settings.troops = f;
      app.ui.setFraction(f);
    };

    /* Audio needs a user gesture before it can start. */
    document.addEventListener('pointerdown', function initAudio() {
      T.Sound.init();
      if (app.settings.sound) T.Sound.setEnabled(true);
      document.removeEventListener('pointerdown', initAudio);
    });

    window.addEventListener('resize', function () {
      app.renderer.resize();
    });
    window.addEventListener('orientationchange', function () {
      setTimeout(function () { app.renderer.resize(); }, 120);
    });

    document.addEventListener('visibilitychange', function () {
      if (document.hidden && app.game && !app.game.over && !app.paused) {
        var resultOpen = app.ui && app.ui.d['result-screen'] && !app.ui.d['result-screen'].hidden;
        if (!resultOpen) app.pause(true);
      }
    });

    /* Expose a few things for debugging in the console. */
    app.debug = {
      setSpeed: function (s) { if (app.game) { app.game.speed = s; app.ui.setSpeedLabel(s); } },
      finish: function () { if (app.game && app.game.player) app.game.finish(app.game.player); },
      map: function (type) { app.settings.map = type; }
    };

    requestAnimationFrame(frame);
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', boot);
  } else {
    boot();
  }
})();

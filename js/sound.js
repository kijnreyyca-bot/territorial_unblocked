/* =====================================================================
   sound.js — tiny WebAudio synth. No audio files, no external assets.
   Everything is generated on demand and stays quiet by default volume.
   ===================================================================== */
(function () {
  'use strict';
  var T = (window.T = window.T || {});

  var Sound = {
    ctx: null,
    master: null,
    enabled: true,
    _lastCapture: 0,
    _ready: false
  };

  Sound.init = function () {
    if (Sound._ready) {
      if (Sound.ctx && Sound.ctx.state === 'suspended') Sound.ctx.resume();
      return;
    }
    try {
      var AC = window.AudioContext || window.webkitAudioContext;
      if (!AC) return;
      Sound.ctx = new AC();
      Sound.master = Sound.ctx.createGain();
      Sound.master.gain.value = 0.16;
      Sound.master.connect(Sound.ctx.destination);
      Sound._ready = true;
    } catch (e) { /* audio is optional */ }
  };

  Sound.setEnabled = function (on) {
    Sound.enabled = !!on;
    if (Sound.master && Sound.ctx) {
      Sound.master.gain.setTargetAtTime(on ? 0.16 : 0, Sound.ctx.currentTime, 0.02);
    }
  };

  function tone(freq, dur, opts) {
    if (!Sound._ready || !Sound.enabled) return;
    opts = opts || {};
    var ctx = Sound.ctx;
    var t0 = ctx.currentTime + (opts.delay || 0);
    var osc = ctx.createOscillator();
    var gain = ctx.createGain();
    osc.type = opts.type || 'sine';
    osc.frequency.setValueAtTime(freq, t0);
    if (opts.slide) osc.frequency.exponentialRampToValueAtTime(Math.max(20, freq * opts.slide), t0 + dur);
    var peak = opts.gain == null ? 0.5 : opts.gain;
    gain.gain.setValueAtTime(0.0001, t0);
    gain.gain.exponentialRampToValueAtTime(peak, t0 + 0.012);
    gain.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
    osc.connect(gain).connect(Sound.master);
    osc.start(t0);
    osc.stop(t0 + dur + 0.02);
  }

  function noiseBurst(dur, opts) {
    if (!Sound._ready || !Sound.enabled) return;
    opts = opts || {};
    var ctx = Sound.ctx;
    var t0 = ctx.currentTime + (opts.delay || 0);
    var frames = Math.max(1, Math.floor(ctx.sampleRate * dur));
    var buffer = ctx.createBuffer(1, frames, ctx.sampleRate);
    var data = buffer.getChannelData(0);
    for (var i = 0; i < frames; i++) {
      var env = 1 - i / frames;
      data[i] = (Math.random() * 2 - 1) * env * env;
    }
    var src = ctx.createBufferSource();
    src.buffer = buffer;
    var filter = ctx.createBiquadFilter();
    filter.type = 'bandpass';
    filter.frequency.value = opts.freq || 800;
    filter.Q.value = opts.q || 0.8;
    var gain = ctx.createGain();
    gain.gain.value = opts.gain == null ? 0.35 : opts.gain;
    src.connect(filter).connect(gain).connect(Sound.master);
    src.start(t0);
  }

  Sound.click = function () { tone(420, 0.06, { type: 'triangle', gain: 0.25, slide: 0.8 }); };

  Sound.start = function () {
    tone(392, 0.12, { type: 'triangle', gain: 0.4 });
    tone(587, 0.16, { type: 'triangle', gain: 0.32, delay: 0.09 });
    tone(784, 0.22, { type: 'sine', gain: 0.26, delay: 0.18 });
  };

  Sound.attack = function () {
    noiseBurst(0.22, { freq: 620, gain: 0.4, q: 1.4 });
    tone(150, 0.18, { type: 'sawtooth', gain: 0.16, slide: 0.65 });
  };

  Sound.capture = function (strength) {
    var now = (window.performance && performance.now()) || Date.now();
    if (now - Sound._lastCapture < 90) return;
    Sound._lastCapture = now;
    tone(560 + (strength || 0) * 90, 0.07, { type: 'square', gain: 0.07 });
  };

  Sound.boat = function () {
    tone(220, 0.14, { type: 'sine', gain: 0.22, slide: 1.4 });
  };

  Sound.eliminate = function () {
    noiseBurst(0.5, { freq: 260, gain: 0.5, q: 0.7 });
    tone(110, 0.45, { type: 'sawtooth', gain: 0.22, slide: 0.5 });
  };

  Sound.win = function () {
    var notes = [523, 659, 784, 1046];
    for (var i = 0; i < notes.length; i++) {
      tone(notes[i], 0.5, { type: 'triangle', gain: 0.3, delay: i * 0.12 });
    }
  };

  Sound.lose = function () {
    var notes = [392, 330, 262, 196];
    for (var i = 0; i < notes.length; i++) {
      tone(notes[i], 0.4, { type: 'triangle', gain: 0.24, delay: i * 0.13 });
    }
  };

  T.Sound = Sound;
})();

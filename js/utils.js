/* =====================================================================
   utils.js — math, RNG, noise, colour and DOM helpers.
   ===================================================================== */
(function () {
  'use strict';
  var T = (window.T = window.T || {});

  var U = {};

  U.clamp = function (v, a, b) { return v < a ? a : v > b ? b : v; };
  U.lerp = function (a, b, t) { return a + (b - a) * t; };
  U.mix = function (a, b, t) { return a + (b - a) * t; };

  /** Deterministic 32-bit PRNG. Returns a function in [0,1). */
  U.mulberry32 = function (seed) {
    var a = seed >>> 0;
    return function () {
      a += 0x6D2B79F5;
      var t = a;
      t = Math.imul(t ^ (t >>> 15), t | 1);
      t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  };

  /** Fast integer hash -> [0,1). */
  U.hash2 = function (x, y, seed) {
    var h = (x | 0) * 374761393 + (y | 0) * 668265263 + (seed | 0) * 2246822519;
    h = (h ^ (h >>> 13)) * 1274126177;
    return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
  };

  function smooth(t) { return t * t * (3 - 2 * t); }

  /** Bilinear value noise. */
  U.valueNoise = function (x, y, seed) {
    var xi = Math.floor(x), yi = Math.floor(y);
    var xf = x - xi, yf = y - yi;
    var v00 = U.hash2(xi, yi, seed);
    var v10 = U.hash2(xi + 1, yi, seed);
    var v01 = U.hash2(xi, yi + 1, seed);
    var v11 = U.hash2(xi + 1, yi + 1, seed);
    var sx = smooth(xf), sy = smooth(yf);
    return U.lerp(U.lerp(v00, v10, sx), U.lerp(v01, v11, sx), sy);
  };

  /** Fractional Brownian motion, roughly [0,1]. */
  U.fbm = function (x, y, octaves, seed, gain, lacunarity) {
    gain = gain == null ? 0.5 : gain;
    lacunarity = lacunarity == null ? 2.0 : lacunarity;
    var sum = 0, amp = 1, norm = 0, fx = x, fy = y;
    for (var i = 0; i < octaves; i++) {
      sum += U.valueNoise(fx, fy, seed + i * 1013) * amp;
      norm += amp;
      amp *= gain;
      fx *= lacunarity;
      fy *= lacunarity;
    }
    return sum / norm;
  };

  U.rgba = function (rgb, a) {
    return 'rgba(' + (rgb[0] | 0) + ',' + (rgb[1] | 0) + ',' + (rgb[2] | 0) + ',' + a + ')';
  };
  U.rgbCss = function (rgb) {
    return 'rgb(' + (rgb[0] | 0) + ',' + (rgb[1] | 0) + ',' + (rgb[2] | 0) + ')';
  };
  U.hexToRgb = function (hex) {
    hex = String(hex).replace('#', '');
    if (hex.length === 3) hex = hex[0] + hex[0] + hex[1] + hex[1] + hex[2] + hex[2];
    var n = parseInt(hex, 16);
    return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
  };
  U.shade = function (rgb, f) {
    return [U.clamp(rgb[0] * f, 0, 255), U.clamp(rgb[1] * f, 0, 255), U.clamp(rgb[2] * f, 0, 255)];
  };
  /** HSL -> RGB, h in [0,360). */
  U.hslToRgb = function (h, s, l) {
    h = ((h % 360) + 360) % 360; s = U.clamp(s, 0, 1); l = U.clamp(l, 0, 1);
    var c = (1 - Math.abs(2 * l - 1)) * s;
    var x = c * (1 - Math.abs((h / 60) % 2 - 1));
    var m = l - c / 2;
    var r = 0, g = 0, b = 0;
    if (h < 60) { r = c; g = x; }
    else if (h < 120) { r = x; g = c; }
    else if (h < 180) { g = c; b = x; }
    else if (h < 240) { g = x; b = c; }
    else if (h < 300) { r = x; b = c; }
    else { r = c; b = x; }
    return [Math.round((r + m) * 255), Math.round((g + m) * 255), Math.round((b + m) * 255)];
  };

  U.fmtInt = function (n) {
    n = Math.round(n);
    if (n >= 1e9) return (n / 1e9).toFixed(n >= 1e10 ? 0 : 1) + 'B';
    if (n >= 1e6) return (n / 1e6).toFixed(n >= 1e7 ? 0 : 1) + 'M';
    if (n >= 1e4) return (n / 1e3).toFixed(0) + 'k';
    if (n >= 1e3) return (n / 1e3).toFixed(1) + 'k';
    return String(n);
  };
  U.fmtPct = function (v, d) {
    d = d == null ? 1 : d;
    if (v > 0 && v < 0.05) return '<0.1%';
    return v.toFixed(d) + '%';
  };

  U.pick = function (arr, rnd) { return arr[(rnd() * arr.length) | 0]; };

  U.shuffle = function (arr, rnd) {
    for (var i = arr.length - 1; i > 0; i--) {
      var j = (rnd() * (i + 1)) | 0;
      var t = arr[i]; arr[i] = arr[j]; arr[j] = t;
    }
    return arr;
  };

  U.dist2 = function (ax, ay, bx, by) {
    var dx = ax - bx, dy = ay - by;
    return dx * dx + dy * dy;
  };

  U.now = function () {
    return (window.performance && performance.now) ? performance.now() : Date.now();
  };

  U.storage = {
    get: function (key, fallback) {
      try {
        var raw = localStorage.getItem('territorial.' + key);
        return raw == null ? fallback : JSON.parse(raw);
      } catch (e) { return fallback; }
    },
    set: function (key, value) {
      try { localStorage.setItem('territorial.' + key, JSON.stringify(value)); } catch (e) {}
    }
  };

  /** Tiny DOM helpers. */
  U.$ = function (id) { return document.getElementById(id); };
  U.el = function (tag, cls, text) {
    var e = document.createElement(tag);
    if (cls) e.className = cls;
    if (text != null) e.textContent = text;
    return e;
  };
  U.on = function (el, type, fn, opts) { el.addEventListener(type, fn, opts); return el; };

  T.util = U;
})();

/* =====================================================================
   mapgen.js — procedural world generation.
   Produces a land mask, height field, terrain colours and water depth.
   ===================================================================== */
(function () {
  'use strict';
  var T = (window.T = window.T || {});
  var U = T.util;

  var TYPES = {
    continents:  { freq: 3.4, octaves: 6, land: 0.34, falloff: 0.62, minComp: 80, maxComp: 26, keepLargest: false },
    pangea:      { freq: 1.7, octaves: 5, land: 0.44, falloff: 0.86, minComp: 260, maxComp: 4,  keepLargest: true },
    archipelago: { freq: 5.6, octaves: 6, land: 0.30, falloff: 0.66, minComp: 22, maxComp: 90, keepLargest: false }
  };

  function smoothstep(a, b, x) {
    var t = U.clamp((x - a) / (b - a), 0, 1);
    return t * t * (3 - 2 * t);
  }

  /* Keep only meaningful landmasses and (for pangea) a single continent. */
  function filterComponents(mask, W, H, cfg) {
    var N = W * H;
    var seen = new Uint8Array(N);
    var queue = new Int32Array(N);
    var comps = [];

    for (var start = 0; start < N; start++) {
      if (!mask[start] || seen[start]) continue;
      var head = 0, tail = 0;
      queue[tail++] = start;
      seen[start] = 1;
      var size = 0;
      while (head < tail) {
        var i = queue[head++];
        size++;
        var x = i % W;
        if (x > 0 && mask[i - 1] && !seen[i - 1]) { seen[i - 1] = 1; queue[tail++] = i - 1; }
        if (x < W - 1 && mask[i + 1] && !seen[i + 1]) { seen[i + 1] = 1; queue[tail++] = i + 1; }
        if (i >= W && mask[i - W] && !seen[i - W]) { seen[i - W] = 1; queue[tail++] = i - W; }
        if (i < N - W && mask[i + W] && !seen[i + W]) { seen[i + W] = 1; queue[tail++] = i + W; }
      }
      comps.push({ seed: start, size: size });
    }

    comps.sort(function (a, b) { return b.size - a.size; });

    var keep = new Uint8Array(comps.length);
    if (cfg.keepLargest) {
      keep[0] = 1;
    } else {
      for (var c = 0; c < comps.length && c < cfg.maxComp; c++) {
        if (comps[c].size >= cfg.minComp) keep[c] = 1;
      }
    }

    /* Second pass: erase everything that is not in a kept component. */
    seen.fill(0);
    var out = new Uint8Array(N);
    var total = 0;
    for (var k = 0; k < comps.length; k++) {
      if (!keep[k]) continue;
      var head2 = 0, tail2 = 0;
      queue[tail2++] = comps[k].seed;
      seen[comps[k].seed] = 1;
      out[comps[k].seed] = 1;
      total++;
      while (head2 < tail2) {
        var j = queue[head2++];
        var xx = j % W;
        if (xx > 0 && mask[j - 1] && !seen[j - 1]) { seen[j - 1] = 1; out[j - 1] = 1; queue[tail2++] = j - 1; total++; }
        if (xx < W - 1 && mask[j + 1] && !seen[j + 1]) { seen[j + 1] = 1; out[j + 1] = 1; queue[tail2++] = j + 1; total++; }
        if (j >= W && mask[j - W] && !seen[j - W]) { seen[j - W] = 1; out[j - W] = 1; queue[tail2++] = j - W; total++; }
        if (j < N - W && mask[j + W] && !seen[j + W]) { seen[j + W] = 1; out[j + W] = 1; queue[tail2++] = j + W; total++; }
      }
    }

    return { mask: out, total: total, comps: comps.filter(function (c, idx) { return keep[idx]; }).map(function (c) { return { x: c.seed % W, y: (c.seed / W) | 0, size: c.size }; }) };
  }

  /* Multi-source BFS: distance from any land cell, capped. Used for shallow water. */
  function waterDepth(mask, W, H, cap) {
    var N = W * H;
    var dist = new Int16Array(N).fill(-1);
    var queue = new Int32Array(N);
    var head = 0, tail = 0;
    for (var i = 0; i < N; i++) {
      if (mask[i]) { dist[i] = 0; queue[tail++] = i; }
    }
    while (head < tail) {
      var j = queue[head++];
      var d = dist[j];
      if (d >= cap) continue;
      var x = j % W;
      if (x > 0 && dist[j - 1] < 0) { dist[j - 1] = d + 1; queue[tail++] = j - 1; }
      if (x < W - 1 && dist[j + 1] < 0) { dist[j + 1] = d + 1; queue[tail++] = j + 1; }
      if (j >= W && dist[j - W] < 0) { dist[j - W] = d + 1; queue[tail++] = j - W; }
      if (j < N - W && dist[j + W] < 0) { dist[j + W] = d + 1; queue[tail++] = j + W; }
    }
    return dist;
  }

  function buildColors(land, elev, depth, W, H, seed) {
    var N = W * H;
    var baseR = new Uint8Array(N), baseG = new Uint8Array(N), baseB = new Uint8Array(N);
    var waterR = new Uint8Array(N), waterG = new Uint8Array(N), waterB = new Uint8Array(N);

    /* Land band palette (low -> high). */
    var bands = [
      { t: 0.00, c: [206, 190, 140] }, // sand
      { t: 0.10, c: [150, 168, 112] }, // dry grass
      { t: 0.30, c: [104, 148, 84] },  // grass
      { t: 0.56, c: [78, 122, 68] },   // forest
      { t: 0.78, c: [112, 126, 92] },  // highland
      { t: 1.00, c: [156, 152, 138] }  // rock
    ];

    var maxElev = 0;
    for (var i = 0; i < N; i++) if (land[i] && elev[i] > maxElev) maxElev = elev[i];
    if (maxElev <= 0) maxElev = 1;

    for (var y = 0; y < H; y++) {
      for (var x = 0; x < W; x++) {
        var idx = y * W + x;
        if (land[idx]) {
          var t = U.clamp(elev[idx] / maxElev, 0, 1);
          var lo = 0, hi = bands.length - 1;
          for (var b = 0; b < bands.length - 1; b++) {
            if (t >= bands[b].t && t <= bands[b + 1].t) { lo = b; hi = b + 1; break; }
          }
          var span = bands[hi].t - bands[lo].t || 1;
          var f = U.clamp((t - bands[lo].t) / span, 0, 1);
          var c0 = bands[lo].c, c1 = bands[hi].c;
          var n = (U.hash2(x, y, seed) - 0.5) * 16;
          baseR[idx] = U.clamp(U.mix(c0[0], c1[0], f) + n, 0, 255);
          baseG[idx] = U.clamp(U.mix(c0[1], c1[1], f) + n, 0, 255);
          baseB[idx] = U.clamp(U.mix(c0[2], c1[2], f) + n, 0, 255);
        } else {
          var d = U.clamp(depth[idx] < 0 ? 14 : depth[idx], 0, 14) / 14;
          d = Math.sqrt(d);
          var shallow = [52, 118, 148], deep = [10, 34, 60];
          waterR[idx] = U.mix(shallow[0], deep[0], d);
          waterG[idx] = U.mix(shallow[1], deep[1], d);
          waterB[idx] = U.mix(shallow[2], deep[2], d);
          var wn = (U.hash2(x, y, seed + 3) - 0.5) * 7;
          waterR[idx] = U.clamp(waterR[idx] + wn, 0, 255);
          waterG[idx] = U.clamp(waterG[idx] + wn, 0, 255);
          waterB[idx] = U.clamp(waterB[idx] + wn, 0, 255);
        }
      }
    }

    return { baseR: baseR, baseG: baseG, baseB: baseB, waterR: waterR, waterG: waterG, waterB: waterB };
  }

  T.mapgen = {
    /**
     * @param {string} type continents | pangea | archipelago
     * @param {number} W grid width
     * @param {number} H grid height
     * @param {number} seed
     */
    generate: function (type, W, H, seed) {
      var cfg = TYPES[type] || TYPES.continents;
      var N = W * H;
      var elev = new Float32Array(N);
      var min = 1e9, max = -1e9;

      for (var y = 0; y < H; y++) {
        var ny = y / (H - 1) * 2 - 1;
        for (var x = 0; x < W; x++) {
          var nx = x / (W - 1) * 2 - 1;

          /* Warped rectangle falloff keeps land away from the map edge. */
          var warp = U.fbm(nx * 2.1 + 5.3, ny * 2.1 + 9.1, 3, seed + 71) - 0.5;
          var edge = Math.max(Math.abs(nx), Math.abs(ny));
          edge = U.clamp(edge * (1 + warp * 0.34), 0, 1.25);
          var fall = 1 - smoothstep(cfg.falloff, 1.08, edge);

          var n = U.fbm(nx * cfg.freq + 13.7, ny * cfg.freq + 3.1, cfg.octaves, seed + 7);
          /* Sharpen the noise a little so coastlines read clearly. */
          n = Math.pow(U.clamp(n, 0, 1), 1.15);
          var e = (n * 0.92 + 0.08) * fall;
          elev[y * W + x] = e;
          if (e < min) min = e;
          if (e > max) max = e;
        }
      }

      /* Pick the threshold that yields roughly the target land fraction. */
      function thresholdFor(frac) {
        var bins = new Int32Array(256);
        var scale = 255 / (max - min || 1);
        for (var i = 0; i < N; i++) {
          var b = (U.clamp((elev[i] - min) * scale, 0, 255)) | 0;
          bins[b]++;
        }
        var want = N * frac;
        var acc = 0;
        for (var k = 255; k >= 0; k--) {
          acc += bins[k];
          if (acc >= want) return min + k / scale;
        }
        return min;
      }

      var landFrac = cfg.land;
      var result = null;
      for (var attempt = 0; attempt < 4; attempt++) {
        var thr = thresholdFor(landFrac);
        var mask = new Uint8Array(N);
        for (var i2 = 0; i2 < N; i2++) mask[i2] = elev[i2] > thr ? 1 : 0;
        var filtered = filterComponents(mask, W, H, cfg);

        /* Safety net: if too little land survived, lower the bar and retry. */
        if (filtered.total < N * 0.12 || filtered.total < 1200) {
          landFrac = Math.min(0.62, landFrac + 0.08);
          continue;
        }
        result = filtered;
        break;
      }

      if (!result) {
        /* Absolute fallback: a rounded central island. */
        var mask2 = new Uint8Array(N);
        var cx = W / 2, cy = H / 2, rx = W * 0.42, ry = H * 0.42;
        for (var y2 = 0; y2 < H; y2++) {
          for (var x2 = 0; x2 < W; x2++) {
            var dx = (x2 - cx) / rx, dy = (y2 - cy) / ry;
            if (dx * dx + dy * dy < 1) mask2[y2 * W + x2] = 1;
          }
        }
        result = { mask: mask2, total: 0, comps: [] };
        for (var i3 = 0; i3 < N; i3++) if (mask2[i3]) result.total++;
      }

      var land = result.mask;
      var depth = waterDepth(land, W, H, 14);
      var colors = buildColors(land, elev, depth, W, H, seed);

      return {
        land: land,
        elev: elev,
        depth: depth,
        baseR: colors.baseR, baseG: colors.baseG, baseB: colors.baseB,
        waterR: colors.waterR, waterG: colors.waterG, waterB: colors.waterB,
        totalLand: result.total,
        components: result.comps
      };
    }
  };
})();

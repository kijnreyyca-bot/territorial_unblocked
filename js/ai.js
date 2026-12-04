/* =====================================================================
   ai.js — rival decision making.
   Bots only act through the same public API the player uses, so combat
   stays fair and balanced.
   ===================================================================== */
(function () {
  'use strict';
  var T = (window.T = window.T || {});
  var C = T.CONFIG;

  var AI = {};

  AI.step = function (game, dt) {
    var nations = game.nations;

    for (var i = 0; i < nations.length; i++) {
      var n = nations[i];
      if (!n.alive || !n.isBot) continue;
      if (game.time < n.nextThink) continue;

      var interval = C.botThinkMin + Math.random() * (C.botThinkMax - C.botThinkMin);
      n.nextThink = game.time + interval / (n.skill || 1);
      AI.decide(game, n);
    }
  };

  AI.decide = function (game, n) {
    if (n.force > 0) return;

    /* No land neighbours at all: this is an island. Take a boat. */
    if (!n.frontier.length) {
      AI.tryBoat(game, n);
      return;
    }

    /* Build up before spending troops. Aggressive leaders commit sooner. */
    var threshold = 0.38 + (1 - n.aggression) * 0.26;
    if (n.pop < n.maxPop * threshold) {
      if (Math.random() < 0.06) AI.tryBoat(game, n);
      return;
    }

    var neighbourIds = Object.keys(n.neighbors);
    var neutralCount = n.frontierNeutral;
    var wantsNeutral = neutralCount > 0 && (neighbourIds.length === 0 || Math.random() < 0.58);

    var fraction = 0.4 + Math.random() * 0.38;
    if (fraction > 0.95) fraction = 0.95;

    if (wantsNeutral) {
      /* Push toward a random unclaimed frontier cell, sometimes everywhere. */
      var point = AI.neutralPoint(game, n);
      if (point && Math.random() < 0.72) {
        game.startAttack(n, point.x - n.cx, point.y - n.cy, fraction, true);
      } else {
        game.startAttack(n, 0, 0, fraction * 0.85, false);
      }
      return;
    }

    if (neighbourIds.length) {
      var target = AI.weakestNeighbour(game, n, neighbourIds);
      if (target) {
        var dx = target.cx - n.cx;
        var dy = target.cy - n.cy;
        if (Math.abs(dx) + Math.abs(dy) < 2) {
          dx = (Math.random() - 0.5) * 20;
          dy = (Math.random() - 0.5) * 20;
        }
        /* Bigger commitment against a clearly weaker rival. */
        if (n.land > target.land * 1.6) fraction = Math.min(1, fraction + 0.18);
        game.startAttack(n, dx, dy, fraction, true);
        return;
      }
    }

    /* Fallback: expand anywhere. */
    game.startAttack(n, 0, 0, fraction * 0.8, false);
  };

  AI.neutralPoint = function (game, n) {
    var frontier = n.frontier;
    var owner = game.owner;
    var W = game.W;
    var found = 0;
    var pick = -1;

    for (var i = 0; i < frontier.length; i++) {
      var idx = frontier[(Math.random() * frontier.length) | 0];
      if (owner[idx] !== 0) continue;
      found++;
      pick = idx;
      if (found >= 6) break;
    }

    if (pick < 0) return null;
    return { x: (pick % W) + 0.5, y: ((pick / W) | 0) + 0.5 };
  };

  AI.weakestNeighbour = function (game, n, ids) {
    var best = null;
    var bestScore = Infinity;

    for (var i = 0; i < ids.length; i++) {
      var def = game.nations[(ids[i] | 0) - 1];
      if (!def || !def.alive) continue;

      /* Weight by size, troop reserve and a little randomness. */
      var score = def.land * 1.0 + def.pop * 0.45;
      score *= 0.75 + Math.random() * 0.5;
      if (score < bestScore) {
        bestScore = score;
        best = def;
      }
    }
    return best;
  };

  AI.tryBoat = function (game, n) {
    if (game.time < n.boatCd) return;
    if (n.pop < Math.max(C.boat.minTroops, n.pop * C.boat.cost)) return;

    /* Aim at the nearest big rival, otherwise wander. */
    var best = null;
    var bestD = Infinity;
    for (var i = 0; i < game.nations.length; i++) {
      var other = game.nations[i];
      if (!other.alive || other.id === n.id) continue;
      var dx = other.cx - n.cx;
      var dy = other.cy - n.cy;
      var d = dx * dx + dy * dy;
      if (d < bestD) { bestD = d; best = other; }
    }

    if (best) {
      /* Target the rival's coast directly so long ocean crossings resolve. */
      game.launchBoat(n, best.cx - n.cx, best.cy - n.cy, best.cx, best.cy);
    } else {
      game.launchBoat(n, Math.random() - 0.5, Math.random() - 0.5);
    }
  };

  T.AI = AI;
})();

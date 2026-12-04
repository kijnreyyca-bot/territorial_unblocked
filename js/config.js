/* =====================================================================
   config.js — every tunable number and content list in one place.
   Loaded first. Exposes window.T.CONFIG
   ===================================================================== */
(function () {
  'use strict';
  var T = (window.T = window.T || {});

  T.CONFIG = {
    /* ---- simulation ---- */
    simRate: 20,            // fixed simulation steps per second at 1x
    maxCatchUp: 4,          // never simulate more than this many steps in one frame
    gridW: 480,
    gridH: 270,

    /* ---- economy ---- */
    popPerCell: 55,         // population cap per owned cell
    growthPerCell: 2.8,     // population per second, per owned cell
    unitCost: 40,           // base troop cost of one cell
    costScale: 0.00006,     // cost grows with your own size
    neutralMult: 0.45,      // unclaimed land is cheap
    enemyMult: 1.5,         // contested land is expensive
    maxCapturesPerTick: 48,
    attackDuration: 30,     // hard safety cap on one offensive
    defensePopCells: 18,    // defender troop density divisor
    defenseMax: 1.0,
    defenderLoss: 0.9,      // defender pop lost per captured cell, x cost
    collapseAt: 0.33,       // capitulate after losing this share of peak land

    /* ---- late game ---- */
    totalWarAt: 360,        // seconds before total war begins
    totalWarRamp: 240,      // seconds to reach full intensity
    totalWarCostCut: 0.8,   // up to 80% cheaper attacks during total war

    /* ---- world ---- */
    frontierInterval: 0.12, // seconds between frontier rebuilds
    winShare: 0.92,         // land share needed to win
    matchTimeLimit: 2400,   // hard cap: largest realm wins at this time

    /* ---- boats ---- */
    boat: {
      cost: 0.3,            // fraction of population
      minTroops: 220,
      speed: 24,            // cells per second
      maxDist: 150,
      cooldown: 8,          // seconds per nation
      claimRadius: 2
    },

    /* ---- bots ---- */
    botThinkMin: 1.1,
    botThinkMax: 2.5,

    /* ---- content ---- */
    palette: [
      { name: 'Azure',   hex: '#3aa9ff' },
      { name: 'Crimson', hex: '#ff5a6e' },
      { name: 'Emerald', hex: '#3ddc97' },
      { name: 'Amber',   hex: '#ffb84d' },
      { name: 'Violet',  hex: '#a678ff' },
      { name: 'Teal',    hex: '#2fd4d4' },
      { name: 'Rose',    hex: '#ff7ab6' },
      { name: 'Lime',    hex: '#a8e05f' },
      { name: 'Coral',   hex: '#ff8a5c' },
      { name: 'Indigo',  hex: '#6b7dff' },
      { name: 'Gold',    hex: '#ffd93d' },
      { name: 'Mint',    hex: '#7dffc4' },
      { name: 'Magenta', hex: '#ff5ad9' },
      { name: 'Steel',   hex: '#9fb4c9' },
      { name: 'Olive',   hex: '#b6c95a' },
      { name: 'Plum',    hex: '#c77dff' }
    ],

    maps: [
      { id: 'continents',  name: 'Continents',  desc: 'Open seas, big borders' },
      { id: 'pangea',      name: 'Pangea',      desc: 'One vast landmass' },
      { id: 'archipelago', name: 'Archipelago', desc: 'Islands and boat wars' }
    ],

    difficulties: [
      { id: 'easy',   name: 'Relaxed',  desc: 'Slow rivals',   aggression: 0.55, think: 1.5,  skill: 0.78 },
      { id: 'normal', name: 'Balanced', desc: 'Fair fight',    aggression: 0.78, think: 1.0,  skill: 1.0 },
      { id: 'hard',   name: 'Ruthless', desc: 'No mercy',      aggression: 0.98, think: 0.72, skill: 1.22 }
    ],

    botNames: [
      'Varek', 'Aurelia', 'Kasimir', 'Selene', 'Draven', 'Halcyon',
      'Orin', 'Mira', 'Bastion', 'Caldera', 'Vesper', 'Talon',
      'Rurik', 'Zephyr', 'Ilaria', 'Onyx', 'Sable', 'Fenrir',
      'Isolde', 'Kestrel', 'Lumen', 'Morrow', 'Nyx', 'Obsidia',
      'Pallas', 'Quill', 'Ravenna', 'Solace', 'Thorne', 'Umbria',
      'Vanta', 'Wren', 'Xanthe', 'Yara', 'Zorak', 'Ashford',
      'Blackwood', 'Cinder', 'Dunmore', 'Eldrin', 'Fallow', 'Grimm'
    ]
  };
})();

# Territorial

An original, from-scratch browser strategy game inspired by territorial conquest
games. Claim land, grow your population, spend troops on expanding borders and
outlast every rival. No frameworks, no build step, no external services.

**Play:** open `index.html` (a local web server is recommended) or visit the
published GitHub Pages URL.

---

## Core files (start here)

| File | Role |
| --- | --- |
| **`js/game.js`** | **Simulation core.** Grid ownership, population growth, combat, boats, elimination, win state. |
| **`js/main.js`** | **Bootstrap + game loop.** Wires everything together and owns the frame loop. |
| `index.html` | Markup shell: menu, HUD and modals. No game logic. |
| `css/style.css` | All styling and responsive layout. |
| `js/config.js` | Every tunable constant, map list, difficulty and colour palette. |
| `js/mapgen.js` | Procedural world generation and terrain colouring. |
| `js/render.js` | Canvas renderer: rasterised map, camera, minimap, arrows, boats. |
| `js/input.js` | Pointer, touch, wheel and keyboard controls. |
| `js/ai.js` | Rival decisions. Bots use the same public API as the player. |
| `js/ui.js` | Menu controls, HUD updates, leaderboard, feed, toasts, modals. |
| `js/utils.js` | Math, seeded RNG, value noise, formatting and DOM helpers. |
| `js/sound.js` | Tiny WebAudio synth; no audio assets. |

All scripts are classic scripts sharing a `window.T` namespace, in the order
listed at the bottom of `index.html`. No module loader is required, so the game
also works when opened directly from disk.

### Where to change things

- **Balance** (growth, attack cost, win share): `js/config.js`
- **How combat resolves**: `Game.processAttack` and `Game.capture` in `js/game.js`
- **Map shapes and terrain colours**: `js/mapgen.js`
- **Rival behaviour**: `js/ai.js`
- **Look and feel**: `css/style.css` and `js/render.js`
- **New HUD element**: markup in `index.html`, wire it in `js/ui.js`

---

## Features

- **Three procedural maps** — Continents, Pangea and Archipelago, regenerated
  from a fresh seed on every match.
- **Up to 28 rivals** with three difficulty levels.
- **Directional attacks** — drag from your land toward a target to push that way,
  or attack on all sides at once.
- **Boats** — click the sea to launch a crossing and open a second front.
- **Live leaderboard, world feed and minimap.**
- **Pause, 1x/2x/3x speed, fullscreen and sound toggle.**
- **Late-game escalation** — total war makes land cheaper to take, and a realm
  that loses most of its peak territory capitulates. A 40-minute cap crowns
  whoever holds the most land if the war is still running.
- **Spectator mode** after elimination, plus a full end-of-match ranking.
- **Mobile/touch support** — drag to attack, pinch to zoom, two fingers to pan.
- **No assets to download.** Terrain, flags, effects and audio are generated at
  runtime.
- **Performance-minded design** — typed-array grid, one rasterisation per map
  update, fixed-step simulation and a cached leaderboard/minimap.

## Controls

| Input | Action |
| --- | --- |
| Left click / tap | Attack toward that point |
| Left drag | Attack in the drag direction |
| Right / middle drag, Space + drag | Pan the camera |
| Wheel / pinch | Zoom |
| Two-finger drag | Pan (touch) |
| `WASD` / arrow keys | Pan |
| `+` / `-` | Zoom |
| `1`–`9`, `0` | Set troop percentage (10%–100%) |
| `F` | Toggle follow-player camera |
| `M` | Mute / unmute |
| `Esc` | Pause |

## Run locally

Any static server works:

```bash
python -m http.server 8000
```

Then open `http://localhost:8000/`.

## Technical notes

- The map is a `480 x 270` cell grid stored in typed arrays:
  `owner` (`Int16Array`) and `land` (`Uint8Array`).
- The renderer paints the grid into a `480 x 270` offscreen canvas only when the
  simulation changes, then blits it with a camera transform. Overlays are drawn
  in screen space so lines stay crisp at any zoom.
- The simulation runs at a fixed 20 ticks/second, with catch-up capped at four
  steps per frame so slow frames never spiral.
- Frontier cells are rebuilt a few times per second; combat samples them instead
  of rescanning the whole grid.
- Bots act through `Game.startAttack` / `Game.launchBoat`, the same calls the
  player uses, so no hidden bonuses exist beyond the difficulty multipliers.

## Credits

Original code and art direction for this project. Inspired by the territorial
conquest genre; no assets or code from other games are included.

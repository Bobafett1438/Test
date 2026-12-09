# Roman RTS

A single-player browser real-time strategy game. The player commands Rome.

Milestone 1 of 10 covers the map, camera, selection, movement and pathfinding. Units can be selected and ordered to move over a generated map using A* pathfinding. Combat, economy and the other factions come in later milestones.

## Requirements and run commands

Requires Node.js and npm.

```
npm install        # install dependencies
npm run dev        # start the dev server (Vite)
npm test           # unit tests (Vitest)
npm run build      # type check and production build
npm run e2e        # browser tests (Playwright)
```

Open the game with `?stress=1` appended to the URL to start the stress scene (200 extra units). Use it for the frame-rate check.

## Controls

| Input | Action |
| --- | --- |
| Left-click | Select a unit. Clicking an enemy inspects it alone. |
| Shift + left-click | Add or remove a unit from the selection |
| Left-drag (box) | Select units in the box. Shift adds them to the selection. |
| Double-click a unit | Select all visible units of the same type. Shift adds them. |
| Right-click | Move the selected units to the clicked point |
| Shift + right-click | Queue a waypoint. Each Shift+right-click adds one more, visited in order once the current move is done. Every unit keeps its own place in the formation at each waypoint and walks on as soon as it reaches its own spot. Idle units start right away. |
| Ctrl + 1–9 | Assign the selected units to control group 1–9 |
| 1–9 | Recall control group 1–9. Pressing it twice quickly centers the camera on the group. |
| Arrows / W A S D | Pan the camera |
| F9 | Toggle edge scrolling (pan when the pointer is at the screen edge) |
| Middle-drag | Pan the camera |
| Mouse wheel | Zoom toward the cursor (0.5x to 2x) |
| Space | Center the camera on the selection |
| P | Pause and unpause |
| + / - | Step the game speed up or down |

## Project layout

- `src/sim/`: the simulation. Pure rules with no Phaser, DOM or wall-clock access. Runs at 20 ticks per second.
- `src/data/`: balance and tuning values as JSON (`units.json`, `factions.json`, `sim.json`).
- `src/render/`: Phaser scene, camera, terrain, sprites and icons. Draws the simulation state, interpolated between ticks.
- `src/input/`: mouse and keyboard handling and selection. Turns input into simulation commands.
- `src/ui/`: the HUD, a DOM overlay.
- `tests/`: unit tests, grouped by area (`data`, `input`, `render`, `sim`, `ui`).
- `e2e/`: Playwright browser tests.
- `docs/superpowers/`: the design spec and the implementation plan.
  - [Design spec](docs/superpowers/specs/2026-12-09-roman-rts-design.md)
  - [Milestone 1 plan](docs/superpowers/plans/2026-12-09-m1-map-movement.md)

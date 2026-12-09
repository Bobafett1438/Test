# Milestone 1: map, camera, selection and movement

Status: complete, 9 December 2026. Branch `claude/roman-rts-game-1jm0do`.

![Rome's starting army selected on the generated map](m1-screenshot.png)

## What works

- **Map.** A 128 by 128 tile map is generated from a seed, with grass, forest, shallow water, deep water, gold and stone. Both start areas are always connected by land, with a ford added if needed.
- **Camera.** Pan with WASD, the arrow keys, a middle-drag or the screen edge (F9 toggles edge scrolling). Zoom with the wheel, from 0.5x to 2x. Trackpad zoom is now proportional to the swipe.
- **Selection.** Click, drag a box, Shift to add, double-click to select every unit of that type on screen. Control groups use Ctrl+1 to 9 to set and 1 to 9 to recall; pressing the number twice centers the camera on the group.
- **Movement.** Right-click to move. Groups keep a formation instead of stacking on one tile. Units walk around forest and deep water and wade through shallow water at 60% speed. Shift+right-click queues points in order, and each unit takes its own spot at each one.
- **Pathfinding.** Pathfinding works on an 8-direction grid and never cuts corners. Searches are spread across ticks under a fixed budget, so a large order cannot stall a frame. A click on an unreachable spot sends units to the nearest point they can reach.
- **Stuck recovery.** A unit that stops making progress re-plans its route. In 120 random 27-unit orders across three maps, no unit was left frozen.
- **Game speed.** P pauses. Plus and minus step through 1x, 1.5x and 2x. Ctrl combinations are ignored, so browser zoom no longer changes the game speed.
- **HUD.** A resource bar (placeholder values), a selection panel with unit icons and names, a speed plaque and an FPS readout.
- **Tests.** 133 unit tests, a production build and 3 browser tests pass. The simulation is deterministic: the same seed and orders give the same result, and a test checks that.

## What is stubbed

- Resources show fixed placeholder numbers; nothing gathers yet.
- Only Rome's five starting unit types exist, with no combat stats.
- There is no rival, fog of war, minimap, buildings, ages or gods.
- Performance has been measured only under software rendering in the container: about 0.8 ms per simulation tick for 200 units, and 36 to 42 frames per second with 227 units on screen. The 60 fps proof on real hardware is scheduled for milestone 4, as the spec sets out.

## Known limits

- In a dense crowd, a unit blocked near its spot for 2 seconds stops where it is, sometimes 1 or 2 tiles short. This prevents endless shoving.
- A unit pushed off its spot after arriving does not walk back.
- Orders for very large armies (200 or more units) take a few seconds before every unit has a path. This is scheduled for milestone 4.
- The worker and pikeman icons look alike at normal zoom.

## What is next

Milestone 2 adds workers, gathering, drop-off, houses and population. Its first task makes pathfinding notice map changes, since felled trees and new buildings will change which tiles are open.

## How to run

```bash
npm install
npm run dev          # play at the printed local address
npm test             # unit tests
npm run build        # production build
```

Add `?stress=1` to the address to spawn 200 extra units for a load test.

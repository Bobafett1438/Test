# Milestone 1: Map, Camera, Selection, Movement, Pathfinding — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** A playable browser build where the player pans and zooms over a generated map, selects Roman placeholder units, and orders them to move with A* pathfinding.

**Architecture:** A pure TypeScript simulation (`src/sim`) advances at 20 ticks/s and changes state only through queued Commands. Phaser (`src/render`) reads the world and draws it, interpolated between ticks. Input (`src/input`) turns mouse and keyboard into Commands and selection changes. The HUD is a DOM overlay (`src/ui`).

**Tech Stack:** TypeScript 5, Vite 6, Phaser 3.90, Vitest 3, Playwright (preinstalled Chromium).

**Spec:** `docs/superpowers/specs/2026-12-09-roman-rts-design.md` (sections 5 and 6), with the owner's prompt in `docs/superpowers/specs/2026-12-09-original-prompt.md`.

## Global Constraints

- Nothing under `src/sim/` imports `phaser`, touches `window` or `document`, or calls `Math.random`, `Date`, or `performance`. Task 1 adds a test that enforces this.
- Balance and tuning numbers live in `src/data/*.json`, not in code.
- Tick rate is 20/s (50 ms). The render loop runs at most 5 ticks per frame.
- The map is 128 × 128 tiles with 32 px tiles. Zoom ranges from 0.5x to 2x.
- Passability is one `Uint8Array` per movement class (`land`, `water`).
- A* uses 8 directions, an octile heuristic, and no corner cutting.
- The path budget is 4000 node expansions per tick (from `src/data/sim.json`).
- Faction colors: Rome `#b3202a`, Greeks `#2f5fb3`, Gauls `#2f8f3a`, Britons `#6b3fa0`, North Africa `#d1a12a`.
- All names and art are original.
- Commit after each task. Push at the end of the milestone to `claude/roman-rts-game-1jm0do`.

## Review Focus

1. **Right-click on an impassable or unreachable tile** (forest, deep water, an enclosed lake shore). Units go to the nearest reachable tile and never freeze or jitter. Covered by tests in Task 4 and Task 5.
2. **A large group (100 units) ordered into a narrow gap.** Units do not stack on one tile, no slot lands on a blocked tile, and the tick stays within the path budget. Tests in Task 5.
3. **A long frame** (background tab, debugger pause). The loop runs no more than 5 ticks per frame and the sim does not spiral. Test in Task 6.
4. **Clicks and box drags that reach past the map edge.** Coordinates clamp, and no out-of-bounds index is read. Tests in Task 3 and Task 7.
5. **Spamming right-click with the same group.** A newer order replaces the unit's pending path request, so the queue never grows without bound. Test in Task 5.

---

### Task 1: Project scaffold, seeded RNG, sim purity guard

**Files:**
- Create: `package.json`, `tsconfig.json`, `vite.config.ts`, `index.html`, `.gitignore`, `src/main.ts` (blank Phaser game for now), `src/sim/rng.ts`
- Test: `tests/sim/rng.test.ts`, `tests/sim/purity.test.ts`

**Interfaces:**
- Produces: `class Rng { constructor(seed: number); next(): number /* [0,1) */; int(minIncl: number, maxExcl: number): number; state(): number }`, using mulberry32.
- Scripts: `npm run dev`, `npm run build`, `npm test` (vitest run), `npm run e2e`.

- [ ] **Step 1:** Install `phaser@^3.90`, plus dev dependencies `typescript vite vitest @playwright/test`. Set `strict: true` in `tsconfig.json`. Set `resolveJsonModule: true`.
- [ ] **Step 2: Write failing tests.** `rng.test.ts`: `new Rng(42)` yields the same first 5 values twice. `int(0,10)` stays in `[0,10)` over 1000 draws. Different seeds give different sequences. `purity.test.ts`: read every `.ts` file under `src/sim` recursively and assert that none matches `/from ['"]phaser|Math\.random|Date\.|performance\.|window\.|document\./`.
- [ ] **Step 3:** Run `npm test`. Expect FAIL, because `Rng` does not exist.
- [ ] **Step 4:** Implement `Rng`.
- [ ] **Step 5:** Run `npm test`. Expect PASS. Then run `npm run build`. Expect it to succeed.
- [ ] **Step 6:** Commit with the message `chore: scaffold Vite/Phaser/Vitest project with seeded RNG`.

### Task 2: Data files and validation

**Files:**
- Create: `src/data/sim.json`, `src/data/units.json`, `src/data/factions.json`, `src/data/index.ts`
- Test: `tests/data/data.test.ts`

**Interfaces:**
- Produces, in `src/data/index.ts`:
  - `type MoveClass = 'land' | 'water'`
  - `interface UnitDef { id: string; name: string; role: 'worker'|'sword'|'spear'|'archer'|'skirmisher'|'cavalry'|'siege'|'hero'|'myth'|'ship'; speed: number /* tiles per second */; radius: number /* tiles */; sight: number; moveClass: MoveClass; icon: string }`
  - `interface SimConfig { tickRate: 20; maxTicksPerFrame: 5; pathBudget: 4000; mapSize: 128; tileSize: 32; separationStrength: number; shallowWaterSpeed: number }`
  - `const SIM: SimConfig; const UNITS: Record<string, UnitDef>; const FACTIONS: Record<string, { name: string; color: string }>`
  - `function validateData(): string[]` returns a list of errors, empty when the data is valid.
- M1 Roman units (original names): `rome_worker` (Colonist), `rome_militia` (Town Guard), `rome_spear` (Pikeman), `rome_archer` (Bowman), `rome_scout` (Outrider, cavalry). Speeds in tiles/s: 1.6, 1.4, 1.4, 1.5, 3.0.

- [ ] **Step 1: Write failing tests.** `validateData()` returns `[]`. Every unit has `speed > 0`, `radius` in `(0, 1]`, a known `role`, and a `moveClass` in `['land','water']`. `SIM.tickRate === 20`, `SIM.pathBudget === 4000`, `SIM.mapSize === 128`. `FACTIONS` has exactly the five colors from Global Constraints.
- [ ] **Step 2:** Run `npm test -- data`. Expect FAIL.
- [ ] **Step 3:** Write the JSON files and `index.ts` with hand-written checks in `validateData`.
- [ ] **Step 4:** Run the tests. Expect PASS.
- [ ] **Step 5:** Commit with the message `feat(data): unit, faction and sim config data with validation`.

### Task 3: Tile map, passability, and map generator

**Files:**
- Create: `src/sim/map/tilemap.ts`, `src/sim/map/generate.ts`
- Test: `tests/sim/map.test.ts`

**Interfaces:**
- Produces:
  - `enum Terrain { Grass, Forest, Shallow, Deep, Gold, Stone }`
  - `class TileMap { readonly w: number; readonly h: number; terrain: Uint8Array; pass: Record<MoveClass, Uint8Array>; inBounds(x: number, y: number): boolean; idx(x: number, y: number): number; terrainAt(x,y): Terrain; passable(cls: MoveClass, x: number, y: number): boolean /* false when out of bounds */; costAt(cls: MoveClass, x, y): number /* 1, or 1/shallowWaterSpeed for land units on shallow water */; set(x, y, t: Terrain): void /* updates both pass layers */; clampTile(x: number, y: number): {x: number; y: number} }`
  - `interface GeneratedMap { map: TileMap; starts: {x: number; y: number}[] /* 2 entries */ }`
  - `function generateMap(seed: number, size: number): GeneratedMap`
- Passability: land is passable on Grass and Shallow. Water is passable on Shallow and Deep.

- [ ] **Step 1: Write failing tests.** `passable` returns false out of bounds, for example at `(-1,0)` and `(128,5)`. `clampTile(-5, 200)` gives `{x:0, y:127}`. `set` updates both layers. `generateMap(7,128)` is identical across two calls (compare `terrain` arrays). For seeds 1 to 20: both starts are land-passable, every tile within radius 6 of each start is Grass, a land flood fill from start 0 reaches start 1, and there are at least 4 Gold and 4 Stone tiles.
- [ ] **Step 2:** Run the tests. Expect FAIL.
- [ ] **Step 3:** Implement `TileMap`, then `generateMap`. Starts go at opposite corners, inset 16 tiles. Forest clumps come from random walks. Add one lake (deep center, shallow ring) or one river (shallow, with at least one fordable stretch). Scatter deposits. Clear the start radius last, then flood-fill. If the starts are not connected, carve a straight shallow ford. All randomness comes from `Rng`.
- [ ] **Step 4:** Run the tests. Expect PASS.
- [ ] **Step 5:** Commit with the message `feat(sim): tile map with per-class passability and seeded generator`.

### Task 4: A* pathfinding with smoothing

**Files:**
- Create: `src/sim/path/heap.ts`, `src/sim/path/astar.ts`, `src/sim/path/smooth.ts`
- Test: `tests/sim/path.test.ts`

**Interfaces:**
- Consumes: `TileMap`, `MoveClass`.
- Produces:
  - `class MinHeap<T> { push(item: T, key: number): void; pop(): T | undefined; get size(): number }`
  - `interface PathResult { tiles: {x: number; y: number}[]; reachedGoal: boolean; expanded: number }`
  - `function findPath(map: TileMap, cls: MoveClass, from: {x,y}, to: {x,y}, maxExpand: number): PathResult | null`. It returns `null` only when `maxExpand` runs out before the search finishes, so the caller retries next tick. When the goal is unreachable or blocked, it returns the path to the expanded tile closest to the goal (by heuristic) with `reachedGoal: false`.
  - `function nearestPassable(map: TileMap, cls: MoveClass, at: {x,y}, maxRadius: number): {x,y} | null`
  - `function smoothPath(map: TileMap, cls: MoveClass, tiles: {x,y}[]): {x: number; y: number}[]` returns the string-pulled waypoints. Coordinates are tile centers (x + 0.5).
- Diagonal cost is √2 × tile cost. A diagonal move is allowed only when both orthogonal neighbors are passable.

- [ ] **Step 1: Write failing tests.**
  - The heap pops keys `[5,1,4,2,3]` as `1..5`.
  - On an open 10×10 grid, the path from (0,0) to (9,9) has 10 tiles.
  - The path is not shorter than the octile distance.
  - Around a wall, the path never passes diagonally between two blocked orthogonal tiles.
  - A goal inside forest returns `reachedGoal: false` and ends adjacent to the forest edge.
  - A goal in an enclosed region ends at the closest reachable tile.
  - With `maxExpand: 5`, a long search returns `null`.
  - `smoothPath` on a straight open corridor returns 2 waypoints.
  - No smoothed segment crosses a blocked tile (sample along the segment every 0.25 tiles).
  - Land units prefer the dry route when a shallow detour costs less in time.
- [ ] **Step 2:** Run the tests. Expect FAIL.
- [ ] **Step 3:** Implement the code. For line of sight in `smoothPath`, use a supercover grid line walk (every tile the segment touches must be passable).
- [ ] **Step 4:** Run the tests. Expect PASS.
- [ ] **Step 5:** Commit with the message `feat(sim): A* with octile heuristic, nearest-reachable fallback, path smoothing`.

### Task 5: World, commands, movement, formations, separation

**Files:**
- Create: `src/sim/world.ts`, `src/sim/commands.ts`, `src/sim/spatial.ts`, `src/sim/systems/movement.ts`, `src/sim/formation.ts`
- Test: `tests/sim/world.test.ts`, `tests/sim/movement.test.ts`, `tests/sim/formation.test.ts`

**Interfaces:**
- Consumes: `Rng`, `TileMap`, `generateMap`, `findPath`, `smoothPath`, `nearestPassable`, `UNITS`, and `SIM`.
- Produces:
  - `interface Mover { speed: number; moveClass: MoveClass; waypoints: {x,y}[]; goal: {x,y} | null; pathPending: boolean }`
  - `interface Entity { id: number; owner: number; type: string; x: number; y: number; prevX: number; prevY: number; radius: number; mover?: Mover }`. Positions are in tile units (floats). `prevX/prevY` hold the position at the start of the tick, for interpolation.
  - `type Command = { kind: 'move'; ids: number[]; x: number; y: number; queued?: boolean } | { kind: 'stop'; ids: number[] }`
  - `class World { tick: number; rng: Rng; map: TileMap; starts; entities: Map<number, Entity>; constructor(seed: number); spawnUnit(type: string, owner: number, x: number, y: number): Entity; issue(cmd: Command): void; step(): void; hash(): string; lastTickExpanded: number }`
  - `step()` drains commands, serves the path queue within `SIM.pathBudget`, then runs movement and separation, and increments `tick`.
  - `class SpatialHash { constructor(cellSize: number); clear(): void; insert(e: Entity): void; query(x: number, y: number, r: number): Entity[] }`
  - `function formationSlots(map: TileMap, cls: MoveClass, center: {x,y}, count: number): {x,y}[]`. It returns a roughly square grid with 1-tile spacing. A blocked slot moves to `nearestPassable`. No two slots share a tile.
- Group move: one path for the group's centroid tile. Each unit takes the nearest free slot, assigned greedily in id order, and appends the slot to the end of the shared smoothed path. Units more than 8 tiles from the centroid get their own path request. A new move for an entity replaces its pending request (the queue is keyed by entity id).
- Separation: neighbors within `r1 + r2` push each other apart by `SIM.separationStrength` × overlap, only onto passable tiles. A unit arrives within 0.1 tiles of its final waypoint.

- [ ] **Step 1: Write failing tests.**
  - Spawning assigns increasing ids.
  - `hash()` is equal for two worlds with the same seed and the same commands after 200 ticks, and differs when one command differs.
  - A single unit ordered 20 tiles across open ground arrives within `ceil(20 / speed × 20) + 10` ticks.
  - `formationSlots` for 25 units gives 25 distinct passable tiles.
  - Slots next to a lake are all land-passable.
  - 100 units ordered into a 2-tile gap: after 600 ticks, no two units are within 0.3 tiles of each other, every unit stands on a passable tile, and no tick expanded more than `SIM.pathBudget` nodes. Expose `world.lastTickExpanded` for this check.
  - Issuing 50 move commands in one tick for the same 10 ids leaves at most 10 pending path requests.
  - An order into deep water ends on the shore.
  - `stop` clears waypoints.
- [ ] **Step 2:** Run the tests. Expect FAIL.
- [ ] **Step 3:** Implement `SpatialHash` (cell size 2 tiles), `formationSlots`, then the `World` and `movement` system.
- [ ] **Step 4:** Run the tests. Expect PASS.
- [ ] **Step 5:** Commit with the message `feat(sim): world, command queue, budgeted pathing, group formations, separation`.

### Task 6: Game loop, Phaser rendering, icons, and camera

**Files:**
- Create: `src/sim/loop.ts`, `src/render/icons.ts`, `src/render/GameScene.ts`, `src/render/camera.ts`
- Modify: `src/main.ts`
- Test: `tests/sim/loop.test.ts`

**Interfaces:**
- Consumes: `World`, `SIM`, `UNITS`, `FACTIONS`.
- Produces:
  - `class FixedStepper { constructor(stepMs: number, maxSteps: number); speed: number /* 0 = paused, 1, 1.5, 2 */; advance(realMs: number, step: () => void): number /* alpha in [0,1) for interpolation */ }`
  - `function generateIcons(scene: Phaser.Scene): void` creates textures keyed by `icon:<UnitDef.icon>:<faction>`.
  - `GameScene`: the terrain is drawn once to a RenderTexture. Each frame, sprites sit at `lerp(prev, cur, alpha) × tileSize`, and selected units get a ring.
  - `camera.ts` handles arrows and WASD pan, edge scroll (toggle key `F9`), middle-drag pan, wheel zoom toward the cursor, clamped between 0.5 and 2, camera bounds set to the map, and Space to center on the selection.
- Icons: a faction-color circle, a dark outline, and a white glyph per icon. `hammer` (worker), `helmet` (militia), `spear`, `bow`, and `horse` (scout) are drawn from Graphics primitives.
- Test scene: player 0 = Rome at `starts[0]`, with 6 workers, 6 militia, 6 pikemen, 6 bowmen and 3 outriders. Spawn 200 extra militia behind a URL flag `?stress=1` for the frame-rate check.

- [ ] **Step 1: Write failing tests.** `advance(50, step)` calls `step` once. `advance(1000, step)` with `maxSteps 5` calls it exactly 5 times and drops the backlog. `advance(25, step)` returns alpha 0.5. `speed = 0` calls it 0 times. `speed = 2` with `advance(50)` calls it twice.
- [ ] **Step 2:** Run the tests. Expect FAIL.
- [ ] **Step 3:** Implement `FixedStepper`, then the icons, scene and camera. Use the frontend-design skill only for the HUD in Task 8, not here.
- [ ] **Step 4:** Run the tests. Expect PASS. Run `npm run dev`, take a Playwright screenshot of the scene, and check that the map and units render.
- [ ] **Step 5:** Commit with the message `feat(render): fixed-step loop, code-drawn icons, terrain, interpolated units, camera`.

### Task 7: Selection, control groups, and right-click orders

**Files:**
- Create: `src/input/selection.ts` (pure logic), `src/input/InputController.ts` (Phaser wiring)
- Test: `tests/input/selection.test.ts`

**Interfaces:**
- Consumes: `World`, `Entity`, `Command`.
- Produces:
  - `class Selection { ids: Set<number>; set(ids: number[]): void; toggle(id: number): void; add(ids: number[]): void; prune(world: World): void }`
  - `function pickAt(world: World, x: number, y: number, owner: number | null): Entity | null` returns the closest entity whose radius contains the point.
  - `function boxSelect(world: World, x0, y0, x1, y1, owner: number): number[]` selects own units only, with corners in any order, clamped to the map.
  - `function sameTypeInRect(world, type: string, owner, rect): number[]`
  - `class ControlGroups { assign(n: 1..9, ids: number[]): void; recall(n): number[] /* drops dead ids */ }`
- Wiring: left-click selects (Shift toggles). Left-drag past 6 px draws a box. Double-click selects the same type on screen. Ctrl+digit assigns a group, a digit recalls it, and a double tap within 300 ms centers the camera. Right-click issues a `move` command to the world (Shift sets `queued`) and shows a marker that fades in 400 ms.

- [ ] **Step 1: Write failing tests.**
  - `boxSelect` with reversed corners gives the same result.
  - The box ignores enemy units (owner 1).
  - A box reaching to `(-50,-50)` to `(500,500)` returns all own units without throwing.
  - `pickAt` on empty ground returns null.
  - `toggle` adds, then removes.
  - `recall` after a unit is removed from the world omits it.
  - `assign(3, [])` clears the group.
- [ ] **Step 2:** Run the tests. Expect FAIL.
- [ ] **Step 3:** Implement `selection.ts`, then `InputController`.
- [ ] **Step 4:** Run the tests. Expect PASS. Manually check in Playwright: a box drag selects units, a right-click moves them, and they route around the lake.
- [ ] **Step 5:** Commit with the message `feat(input): selection, box select, control groups, move orders`.

### Task 8: HUD overlay, FPS counter, and e2e smoke test

**Files:**
- Create: `src/ui/hud.ts`, `src/ui/hud.css`, `e2e/smoke.spec.ts`, `playwright.config.ts`
- Modify: `index.html`, `src/main.ts`

**Interfaces:**
- Consumes: `Selection`, `UNITS`, `World`, and `FixedStepper.speed`.
- Produces: `class Hud { constructor(root: HTMLElement); update(world: World, sel: Selection, fps: number): void }`. It holds a top resource bar with 5 slots (Food, Wood, Gold, Stone, Favor) showing "—" in M1, a bottom selection panel with icon tiles and a count (a single unit shows name and type), a speed indicator, and a dev FPS readout in the top right.
- Style: use the frontend-design skill. The palette is stone `#d8d0c0`, bronze `#a8763e`, ink `#1d1a16`, and crimson `#b3202a`, with a serif display face for headings and a clean sans for numbers. The HUD must never capture mouse events over the map, except on its own panels.
- Hotkeys: `P` pauses, and `+` / `-` step the game speed.

- [ ] **Step 1: Write the failing e2e test.** `smoke.spec.ts` loads `/` and `/?stress=1`. It asserts there are no console errors, that `#hud` exists, and that the canvas is visible. After 3 seconds on `?stress=1`, it reads `window.__fps` (exposed by `main.ts` in dev) and asserts it is above 50 in headless Chromium.
- [ ] **Step 2:** Run `npm run e2e -- --trace off`. Expect FAIL.
- [ ] **Step 3:** Implement the HUD and expose `__fps`.
- [ ] **Step 4:** Run `npm test` and then `npm run e2e -- --trace off`. Expect both to pass. Take a screenshot at deviceScaleFactor 2 for the milestone note.
- [ ] **Step 5:** Commit with the message `feat(ui): HUD overlay, speed control, smoke test`.

### Task 9: Milestone close-out

- [ ] **Step 1:** Run `npm test`, `npm run build` and `npm run e2e -- --trace off`. All must pass.
- [ ] **Step 2:** Add a `README.md` covering how to run the game, the controls, and the project layout.
- [ ] **Step 3:** Commit, then `git push -u origin claude/roman-rts-game-1jm0do`.
- [ ] **Step 4:** Write the milestone note for the owner (what works, what is stubbed, what is next), with the screenshot, and run the human-voice-audit skill on it before sending.

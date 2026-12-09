# Roman RTS: Design

Date: 2026-12-09
Status: approved by owner 2026-12-09
Source spec: [`2026-12-09-original-prompt.md`](2026-12-09-original-prompt.md), the owner's build prompt verbatim. This doc calls it "the original prompt". Its tables for resources, age costs, gods, counters, factions, controls, AI, and victory are binding.

## 1. Intent

A single-player browser real-time strategy game. The player commands Rome against one AI rival: Greeks, Gauls, Britons, or North Africa (Carthage and Numidia). Play follows the classic age-based RTS loop: gather resources, build, advance through four ages, train an army that counters the enemy, and win by conquest, by holding a wonder, or by holding relics. On top of that sits a god layer. At each age-up the player chooses one of two gods, and the choice grants a power, a passive bonus, and a myth unit, all paid for with a fifth resource, favor.

**Why.** The owner wants to play it themselves. Fun and feel come before code purity. When the two conflict, choose the version that plays better and note the trade-off.

**Originality.** All art, names, text, and data are original. Genre mechanics (gathering, ages, counters, god powers) are fine. Nothing is copied from any Age of Empires or Age of Mythology title: no assets, unit names, power names, or text. Real historical and mythological names (Mars, Ceres, Carthage) are fine.

## 2. Goals, non-goals, anti-goals

**Goals**

- Ten milestones, each shipped as a playable build before the next starts (section 9).
- Game rules are deterministic, data-driven, and unit tested.
- 60 fps with 200 units on screen. Builder's reading: the whole world (both sides at the 200 cap, about 400 units plus projectiles) keeps ticking at 20/s, and 60 fps holds with 200 of them in view. M4 profiling must prove both parts.
- After each milestone, a short note to the owner: what works, what is stubbed, what is next.

**Non-goals**

- Multiplayer or networking.
- An isometric view. The game starts top-down, and isometric stays an option for later.
- A campaign, story, or tutorial beyond tooltips.
- Mobile or touch controls.

**Anti-goals**

- Any copied asset, name, or text (see Originality).
- Game rules that import Phaser or read the clock, `Math.random`, or the DOM.
- Frame drops or stutter during normal play. A feature that costs smoothness waits until it can be made cheap.
- New faction mechanics that are not in the original prompt, unless the owner approves them first.

## 3. Constraints

- TypeScript, Vite, Phaser 3. Vitest for tests. The environment has Node 22 and Chromium/Playwright.
- All unit, building, tech, god, and counter numbers live in JSON under `src/data/`. Code holds no balance numbers.
- Every counter multiplier and every cost gets a test.
- Damage formula: `damage = max(1, attack × multiplier − armor)`, with separate melee and pierce armor.
- Population: house +5, town center +5, hard cap 200. Workers count toward the cap.
- Commit after each milestone, on branch `claude/roman-rts-game-1jm0do`.
- Read the implementation plan before each milestone, and update it when scope changes.

## 4. Approaches considered

| Approach | Trade-off | Outcome |
|---|---|---|
| **Fixed-tick simulation.** Rules in plain TypeScript at 20 ticks/s. Phaser only reads state, draws it, and interpolates between ticks. | About a day more groundwork before the first playable build. In return, save/load, the AI, tests, and frame-rate-independent timing come almost free. | **Chosen by the owner.** |
| Phaser-driven objects. Each unit is a Phaser object with its own `update()`, and only formulas sit in tested modules. | Fastest first build. Save/load and AI get tangled, and timing drifts with frame rate. | Rejected. |
| Entity-component system (bitECS). | Very fast at thousands of units, but more ceremony per feature. 200 units does not need it. | Rejected. |

## 5. Architecture

```
src/
  sim/            pure TypeScript game rules: no Phaser, no DOM, no clock
    world.ts        World state, entity store, tick()
    commands.ts     Command types and the command queue
    rng.ts          seeded PRNG (mulberry32)
    map/            tile grid, terrain, map generator
    path/           A*, binary heap, path smoothing, path request budget
    systems/        movement, (later) gather, build, combat, fog, ages, favor
    spatial.ts      uniform spatial hash for neighbor and area queries
  data/           JSON: units, buildings, techs, ages, gods, counters, factions
  render/         Phaser scenes; reads World and draws it, never writes it
    icons.ts        code-drawn placeholder icons, generated as textures at boot
  input/          mouse and keyboard to Command objects
  ui/             HTML/CSS HUD overlay (DOM, not canvas)
  main.ts
tests/            Vitest, mirrors src/sim
e2e/              one Playwright smoke test: page boots, no console errors
```

**Simulation loop.** `World.tick()` advances 50 ms of game time. The render loop runs a fixed-step accumulator: it runs as many ticks as real time allows (capped at 5 per frame so a background tab does not spiral), then draws each entity interpolated between its previous and current tick position. Game speed (pause, 1x, 1.5x, 2x) scales the accumulator.

**Commands.** Input and the AI never touch state directly. They push `Command` objects (`move`, `stop`, and later `gather`, `build`, `train`, `attack`, `castPower`, ...) to a queue that `tick()` drains first. This one path keeps the AI and the player on equal terms and makes replays possible later.

**Entities.** Plain objects in a `Map<number, Entity>` with monotonically increasing ids. Components are optional fields (`mover`, `health`, `gatherer`, ...), not classes. State is plain data, so saving is `JSON.stringify` plus a version number.

**Determinism.** Only the seeded PRNG supplies randomness. Iteration follows id order. Floats are acceptable because there is no multiplayer. The same seed and command list produce the same world on the same browser, and tests assert this.

## 6. Milestone 1 in detail

Milestone 1 delivers the map, camera, selection, movement, and pathfinding.

**Map.** A 128 × 128 tile grid with 32 px tiles. Terrain is grass, forest (impassable, and wood later), shallow water (passable to land units at reduced speed, and to ships), deep water (ships only), and a gold or stone deposit marker (impassable, used in M2). A seeded generator places a start area for each side, forest clumps, a lake or river, and a few deposits. A start area is always open ground and always connected to the enemy's start area by land.

**Passability by movement class.** The original prompt includes ships (dock, fishing, trireme, war galleys, and Neptune's naval bonus), so passability is stored as one `Uint8Array` per movement class (`land`, `water`) from M1 onward, and A* takes the class as a parameter. M1 ships only land units, but the grid shape will not need redoing when the navy arrives in M3 and M4.

**Camera.** Arrow keys and WASD pan the view, as do screen-edge scrolling (toggleable) and middle-mouse drag. The mouse wheel zooms between 0.5x and 2x, toward the cursor. The camera is clamped to the map. Space centers on the current selection.

**Selection.**

- Left-click selects one entity. Shift-click adds or removes it.
- Left-drag draws a box that selects own units only.
- Double-click selects all own units of that type on screen.
- Ctrl+1 to Ctrl+9 assigns a control group, 1 to 9 recalls it, and a quick double tap centers the camera on it.
- Selected units show a ring, and the HUD shows their icons and count.

**Movement and pathfinding.**

- A* runs on the tile grid with 8 directions, an octile heuristic, no corner cutting, and a binary-heap open list.
- A string-pulling pass (line-of-sight smoothing) turns tile paths into a few waypoints so units do not zig-zag.
- A group move computes one path for the group's centroid. Each unit then takes a slot in a loose grid formation around the target, so units do not stack on a single tile. Slots that land on blocked tiles move to the nearest open tile.
- Local separation: units gently push apart from neighbors found through the spatial hash. There is no full collision avoidance in M1.
- A path budget of at most N node expansions per tick (data-driven, starting at 4000) queues the extra requests. Units wait a tick or two instead of freezing the frame.
- An unreachable target sends the unit to the nearest reachable tile.
- Right-click issues the move and shows a brief marker where the order was given.

**Placeholder art (owner's choice: simple drawn icons).** At boot, `icons.ts` draws each unit and building type with Phaser `Graphics` into a texture: a body circle in the faction color, a dark outline, and a white glyph for the role (crested helmet for heavy infantry, spearhead, bow, horse head, hammer for the worker, and so on). Buildings are faction-colored squares with a roof or symbol glyph. Faction colors: Rome crimson, Greeks blue, Gauls green, Britons purple, North Africa gold. When real sprites arrive, they replace textures by key and no other code changes.

**M1 test scene.** The map has a few Roman units of each placeholder type, so selection and movement can be tried with groups. There is no economy and no enemy yet.

**HUD.** A DOM overlay styled in a restrained Roman palette (stone, bronze, crimson) using the frontend-design skill. M1 shows the selection panel, a dev FPS counter, and an empty resource bar stub.

**M1 tests.** A* correctness (shortest length, blocked targets, no corner cutting), heap ordering, path smoothing, formation slot assignment, the command queue, movement reaching a target within N ticks, a determinism check (same seed and commands give an identical world hash), map generator connectivity, and JSON data validation. Plus the Playwright boot smoke test.

## 7. Later milestones: design decisions

These items are settled now so M1 does not paint them into a corner. Exact numbers live in JSON and are tuned in play.

- **Economy (M2).** Workers gather, carry up to a capacity, return to the nearest valid drop-off, and repeat. Resource nodes deplete. Farms are infinite until exhausted and can be rebuilt. Gather-rate upgrades multiply per resource.
- **Buildings (M3).** Placement uses a footprint on the grid that must be clear and explored. Construction progress depends on the number of builders, with diminishing returns. Production queues hold up to 5 items, and rally points are supported. Each faction reskins buildings with its own names.
- **Combat (M4).** Counter multipliers live in `counters.json`, keyed by attacker class and target class (the table from the prompt), with a default of 1.0. Melee and pierce armor are separate. Projectiles are simulated and can miss moving targets. Fog of war is a per-player grid with three states (unexplored, explored, visible), recomputed every 4 ticks from unit sight. A minimap with fog arrives here. **Profiling happens at M4** with 200 units, and the results go in the milestone note.
- **Ages (M5).** The four Roman ages (Kingdom, Republic, Legion, Empire) use the costs in the prompt. Rivals have their own age names. A tech tree in JSON lists prerequisites by age and building.
- **Gods (M6).** The god pick at Republic, Legion, and Empire grants a power, a passive, and a myth unit. Each power has a favor cost and a cooldown, and every recast costs 25% more than the last. The Wonder phase lowers cost and cooldown. Rome earns favor from workers praying at temples, capped at 200. Historical mode turns off gods, favor, and myth units. Heroes beat myth units.
- **Rival gods (M7, M9).** The original prompt names only Roman gods. Each rival gets its own pair per age, drawn from its own culture's mythology, and the AI picks gods too. Before M7, the builder proposes the rival god lists to the owner for approval, since they are new content.
- **Heroes (M6).** Heroes become available in Legion (Rome's is the Centurion), with a limit of one alive at a time per hero type. Relic carrying is a hero ability. Both rules are the builder's call.
- **Relics (M6).** One relic per 32 × 32 tiles of map, at least 3. Placement is seeded, away from the start areas. This is the builder's call.
- **Factions (M7, M9).** A shared base roster plus unique units, one economy bonus, and one military bonus per faction, as the prompt lists. Each rival earns favor its own way (prayer, kills, sacred groves, trade caravans).
- **AI (M8).** A scripted state machine that issues ordinary Commands: keep producing workers, split them by need, age up on a timer per difficulty, scout and counter the player's army mix, attack in growing waves, and cast powers on clustered targets. Easy, Normal, and Hard differ in timing and decision quality. Hard gets no free resources.
- **Victory.** Conquest (all enemy town centers and forts destroyed), Wonder (held for 5 minutes), and Relic (optional; all relics in temples for 5 minutes).
- **M10.** Menus, save and load (serialized World with a version), sound (Web Audio synthesized effects, since no audio skill is installed), and polish.

## 8. Decided by the owner

- Purpose: a game the owner plays themselves, with fun ahead of purity.
- Architecture: the fixed-tick simulation.
- Placeholder art: simple code-drawn icons.
- Pace: stop after milestone 1 for review, then one milestone at a time.
- All rules in the original prompt (resources, ages, gods, counters, factions, controls, AI, victory, milestones).

## 9. Milestones

1. Map, camera, selection, movement, pathfinding (A*)
2. Workers, resources, drop-off, houses, population
3. Buildings, placement rules, construction, training queues
4. Combat, counters, armor, death, fog of war, minimap, profiling
5. Ages and tech tree
6. Gods, favor, powers, myth units, heroes
7. Rome versus Greeks, full roster on both sides
8. AI opponent with three difficulties
9. Gauls, Britons, North Africa
10. Menus, save and load, sound, polish

## 10. Builder's calls

These were not specified by the owner. They are proposals and can be changed.

- 20 ticks/s, 128 × 128 map, 32 px tiles, zoom 0.5x to 2x.
- HUD in DOM/CSS rather than Phaser.
- A basic minimap arrives in M4 with fog, not in M1.
- JSON is validated by tests with hand-written checks, with no schema library.
- Synthesized sound effects, not recorded audio files.
- Faction colors as listed in section 6.
- Exact hotkeys, apart from those in the prompt.
- Performance target as stated in section 2 (whole world ticking, 200 units in view).
- Shallow water is wadeable by land units. Passability is kept per movement class from M1.
- Hero cap, relic carrying, and relic count (section 7).

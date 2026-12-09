# Original build prompt (owner's spec, verbatim)

This is the owner's source spec. The design doc refers to it as "the original prompt". Do not edit it. Record changes in the design doc instead.

---

## Role and goal

You are the lead developer on a browser real-time strategy (RTS) game. It plays like Age of Empires II with the god layer of Age of Mythology. The player commands Rome. The AI opponent is one of four rivals: Greeks, Gauls, Britons, or North Africa (Carthage and Numidia). All art, names, and data must be original. Do not copy assets, unit names, or text from any Age of Empires or Age of Mythology title.

Before writing code, run superpowers:brainstorming, then superpowers:writing-plans. Use superpowers:test-driven-development for game logic. Use frontend-design for the HUD. Use any game dev skills I have installed for sprites and audio. Commit after each milestone.

## Tech stack

- TypeScript, Vite, Phaser 3
- Isometric or top-down 2D tile map (start top-down; isometric is a later option)
- Game rules live in plain TypeScript modules with no Phaser imports, so they can be unit tested with Vitest
- All unit, building, and tech stats live in JSON data files, not in code
- Placeholder art: colored shapes with faction colors until real sprites exist

## Core loop

Gather resources with workers. Build. Advance through ages. Train an army that counters the enemy mix. Destroy the enemy capital or meet another victory condition.

## Resources

Five resources:

1. Food: farms, berry bushes, hunting, fishing
2. Wood: trees
3. Gold: mines
4. Stone: quarries, used for walls, towers, and forts
5. Favor: the god resource (see "Gods and favor")

Workers carry resources to a drop-off building. Gather rate upgrades exist for each resource. Resources on the map run out.

## Population

Each house adds 5 population. The town center adds 5. Hard cap is 200. Workers count toward the cap.

## Ages (Rome)

Four ages. Each costs resources and research time at the town center. Each unlocks buildings, units, and tech.

| Age | Advance cost | Unlocks |
|---|---|---|
| 1. Kingdom | Start | Workers, houses, granary, lumber camp, mining camp, barracks, militia, scouts |
| 2. Republic | 500 food | Archery range, stable, market, temple, watchtower, first god choice |
| 3. Legion | 800 food, 200 gold | Siege workshop, fort, legionaries, second god choice, heroes |
| 4. Empire | 1000 food, 800 gold | Elite upgrades, wonder, third god choice, siege engines |

Rivals use the same four tiers with their own names.

## Gods and favor

At each age-up the player picks one of two gods. The pick grants one god power, one passive bonus, and one myth unit.

Rome example picks (tune freely):

- Republic: Mars (+10% infantry attack, power: War Cry) or Ceres (+15% farm rate, power: Bountiful Harvest)
- Legion: Minerva (cheaper tech, power: Owl Sight reveals the map) or Neptune (naval bonus, power: Storm Surge)
- Empire: Jupiter (power: Thunderbolt, area damage) or Vulcan (siege bonus, power: Forge Fire)

Favor rules for Rome: workers praying at temples generate favor. Cap at 200.

God power rules:

- Each power costs favor and has a cooldown
- Each recast costs 25% more favor than the last
- Building a wonder enters a Wonder phase that cuts power costs and cooldowns
- Powers include area damage, economy boosts, healing, and map reveal

Each rival gets favor a different way, so factions feel distinct:

- Greeks: temple prayer, like Rome, but faster with more myth units
- Gauls: favor from combat kills (aggressive play)
- Britons: favor from sacred groves (stand near ancient trees)
- North Africa: favor from trade caravans between markets

Add a game option: "Historical mode" turns off gods, favor, and myth units. Everything else still works.

## Unit types and counters

Use a rock-paper-scissors counter web with damage multipliers in the data files.

| Class | Strong against | Weak against |
|---|---|---|
| Spear infantry | Cavalry | Archers, swords |
| Sword infantry | Spears, buildings | Cavalry, archers |
| Archers | Infantry | Cavalry, skirmishers |
| Skirmishers | Archers | Cavalry, swords |
| Cavalry | Archers, siege | Spears, camels |
| Siege | Buildings | Cavalry, swords |
| Heroes | Myth units | Massed infantry |
| Myth units | Human units | Heroes |

Damage formula: `damage = max(1, attack × multiplier − armor)`. Separate melee and pierce armor.

## Factions

Each faction has a shared base roster plus a few unique units, one economy bonus, and one military bonus.

**Rome (player).** Legionary (tough sword infantry, can form testudo for pierce armor), Ballista, Centurion hero. Bonus: forts and roads build 20% faster. Military bonus: infantry gain armor per age.

**Greeks.** Hoplite (phalanx: bonus armor when grouped), Toxotes archer, Trireme. Myth units: centaur, cyclops. Bonus: cheaper tech.

**Gauls.** Fast swordsmen, Druid healer, light cavalry. Myth unit: wild boar spirit. Bonus: workers gather wood faster. Military bonus: infantry charge damage.

**Britons.** Chariots, slingers, longbow-style skirmishers. Myth unit: wicker giant. Bonus: cheaper houses. Military bonus: units hidden in forests.

**North Africa.** War elephants, Numidian light cavalry, Balearic slingers, war galleys. Myth unit: desert djinn. Bonus: stronger trade income. Military bonus: elephants cause fear (slow nearby enemies).

## Buildings

Town center, house, granary, lumber camp, mining camp, farm, barracks, archery range, stable, siege workshop, temple, market, dock, watchtower, wall, gate, fort, wonder. Each faction reskins these with its own names.

## Controls

- Left-click select, drag-box multi-select, right-click to move, gather, or attack
- Control groups 1 to 9
- Hotkeys for building and training
- Idle worker button
- Minimap with fog of war (unexplored, explored, visible)
- Rally points for production buildings

## AI opponent

Build a simple scripted AI first. It should:

1. Keep training workers and split them across resources by need
2. Age up on a timer tuned per difficulty
3. Scout, read the player's army mix, and train counters
4. Attack in waves that grow over time
5. Use god powers when favor allows and targets are clustered

Three difficulty levels: Easy, Normal, Hard. Hard gets no free resources; it just plays tighter.

## Victory conditions

- Conquest: destroy all enemy town centers and forts
- Wonder: build a wonder and hold it for 5 minutes
- Relic (optional): hold all sacred relics in temples for 5 minutes

## Build milestones

Ship each milestone as a playable build before starting the next.

1. Map, camera, selection, movement, pathfinding (A* on a grid)
2. Workers, resources, drop-off, houses, population
3. Buildings, placement rules, construction, training queues
4. Combat, counters, armor, death, fog of war
5. Ages and tech tree
6. Gods, favor, powers, myth units, heroes
7. Rome versus Greeks, full roster both sides
8. AI opponent with three difficulties
9. Gauls, Britons, North Africa
10. Menus, save and load, sound, polish

## Rules for you

- Keep game logic deterministic and tested. Every counter multiplier and cost needs a test.
- Keep frame rate at 60 fps with 200 units on screen. Profile at milestone 4.
- Read the plan before each milestone. Update it when scope changes.
- Ask me before adding a new faction mechanic not in this prompt.
- At the end of each milestone, give me a short note: what works, what is stubbed, what is next.

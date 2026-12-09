import { describe, it, expect } from 'vitest';
import { SIM, UNITS } from '../../src/data';
import { TileMap, Terrain } from '../../src/sim/map/tilemap';
import type { Entity } from '../../src/sim/world';
import { worldOn } from './helpers';

const arrived = (e: Entity) => !e.mover!.pathPending && e.mover!.goal === null && e.mover!.waypoints.length === 0;

describe('movement', () => {
  it('a single unit crosses 20 tiles of open ground within ceil(20 / speed * 20) + 10 ticks', () => {
    const w = worldOn(new TileMap(64, 64));
    const e = w.spawnUnit('rome_militia', 0, 10.5, 10.5);
    w.issue({ kind: 'move', ids: [e.id], x: 30, y: 10 });
    const limit = Math.ceil((20 / UNITS.rome_militia.speed) * 20) + 10;
    let ticks = 0;
    do {
      w.step();
      ticks++;
    } while (!arrived(e) && ticks <= limit);
    expect(ticks).toBeLessThanOrEqual(limit);
    expect(Math.hypot(e.x - 30.5, e.y - 10.5)).toBeLessThanOrEqual(0.1);
  });

  it('moves slower in shallow water by the shallowWaterSpeed factor', () => {
    const m = new TileMap(64, 64);
    for (let y = 0; y < 64; y++) for (let x = 0; x < 64; x++) m.set(x, y, Terrain.Shallow);
    const w = worldOn(m);
    const e = w.spawnUnit('rome_militia', 0, 10.5, 10.5);
    w.issue({ kind: 'move', ids: [e.id], x: 40, y: 10 });
    w.step();
    w.step();
    expect(e.x - e.prevX).toBeCloseTo((UNITS.rome_militia.speed * SIM.shallowWaterSpeed) / SIM.tickRate, 9);
  });

  it('100 units ordered through a 2-tile gap end spread out on passable ground within the path budget', () => {
    const m = new TileMap(64, 64);
    for (let y = 0; y < 64; y++) if (y !== 31 && y !== 32) m.set(32, y, Terrain.Deep);
    const w = worldOn(m);
    const units: Entity[] = [];
    for (let i = 0; i < 100; i++) units.push(w.spawnUnit('rome_militia', 0, 10.5 + (i % 10), 27.5 + Math.floor(i / 10)));
    w.issue({ kind: 'move', ids: units.map((u) => u.id), x: 50, y: 32 });
    let maxExpanded = 0;
    for (let t = 0; t < 600; t++) {
      w.step();
      maxExpanded = Math.max(maxExpanded, w.lastTickExpanded);
    }
    expect(maxExpanded).toBeLessThanOrEqual(SIM.pathBudget);
    let minDist = Infinity;
    for (let i = 0; i < units.length; i++) {
      const a = units[i];
      expect(m.passable('land', Math.floor(a.x), Math.floor(a.y))).toBe(true);
      for (let j = i + 1; j < units.length; j++) minDist = Math.min(minDist, Math.hypot(a.x - units[j].x, a.y - units[j].y));
    }
    expect(minDist).toBeGreaterThan(0.3);
    // most of the army made it through the gap
    expect(units.filter((u) => u.x > 33).length).toBeGreaterThan(50);
  });

  it('an order into deep water ends on the shore', () => {
    const m = new TileMap(40, 40);
    for (let y = 0; y < 40; y++) for (let x = 0; x < 40; x++) if (Math.hypot(x - 25, y - 20) <= 6) m.set(x, y, Terrain.Deep);
    const w = worldOn(m);
    const e = w.spawnUnit('rome_militia', 0, 5.5, 20.5);
    w.issue({ kind: 'move', ids: [e.id], x: 25, y: 20 });
    w.step();
    for (let t = 0; t < 400 && !arrived(e); t++) w.step();
    expect(arrived(e)).toBe(true);
    const tx = Math.floor(e.x);
    const ty = Math.floor(e.y);
    expect(m.passable('land', tx, ty)).toBe(true);
    let touchesWater = false;
    for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) if (m.terrainAt(tx + dx, ty + dy) === Terrain.Deep) touchesWater = true;
    expect(touchesWater).toBe(true);
  });

  it('an order into an enclosed pocket ends on reachable ground', () => {
    const m = new TileMap(40, 40);
    for (let i = 20; i <= 26; i++) {
      m.set(i, 20, Terrain.Forest);
      m.set(i, 26, Terrain.Forest);
      m.set(20, i, Terrain.Forest);
      m.set(26, i, Terrain.Forest);
    }
    const w = worldOn(m);
    const e = w.spawnUnit('rome_scout', 0, 5.5, 5.5);
    w.issue({ kind: 'move', ids: [e.id], x: 23, y: 23 });
    w.step();
    for (let t = 0; t < 400 && !arrived(e); t++) w.step();
    expect(arrived(e)).toBe(true);
    const inside = e.x > 21 && e.x < 26 && e.y > 21 && e.y < 26;
    expect(inside).toBe(false);
    expect(Math.hypot(e.x - 23.5, e.y - 23.5)).toBeLessThan(5);
  });

  it('separation never pushes a unit onto an impassable tile', () => {
    const m = new TileMap(16, 16);
    for (let y = 0; y < 16; y++) m.set(8, y, Terrain.Deep);
    const w = worldOn(m);
    // a stack of units jammed against the wall at the same spot
    const us: Entity[] = [];
    for (let i = 0; i < 12; i++) us.push(w.spawnUnit('rome_militia', 0, 7.9, 7.5));
    for (let t = 0; t < 100; t++) {
      w.step();
      for (const u of us) expect(m.passable('land', Math.floor(u.x), Math.floor(u.y))).toBe(true);
    }
    let minDist = Infinity;
    for (let i = 0; i < us.length; i++)
      for (let j = i + 1; j < us.length; j++) minDist = Math.min(minDist, Math.hypot(us[i].x - us[j].x, us[i].y - us[j].y));
    expect(minDist).toBeGreaterThan(0.3);
  });

  it('separation never pushes a unit through a diagonal crack between two blocked tiles', () => {
    // a diagonal wall x + y = 9 splits the map; its tiles touch only at corners
    const m = new TileMap(10, 10);
    for (let k = 0; k <= 9; k++) m.set(k, 9 - k, Terrain.Forest);
    const w = worldOn(m);
    const a = w.spawnUnit('rome_militia', 0, 4.98, 4.98);
    const b = w.spawnUnit('rome_militia', 0, 4.85, 4.85);
    for (let t = 0; t < 20; t++) {
      w.step();
      for (const u of [a, b]) expect(Math.floor(u.x) + Math.floor(u.y)).toBeLessThan(9);
    }
  });
});

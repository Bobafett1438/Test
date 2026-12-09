import { describe, it, expect } from 'vitest';
import { Rng } from '../../src/sim/rng';
import { World } from '../../src/sim/world';
import { TileMap, Terrain } from '../../src/sim/map/tilemap';
import { worldOn } from './helpers';
import type { Entity } from '../../src/sim/world';

const idle = (e: Entity) => !e.mover!.pathPending && e.mover!.goal === null && e.mover!.waypoints.length === 0;

/** 27 militia on the passable tiles nearest the first start. */
function army(w: World): Entity[] {
  const s = w.starts[0];
  const out: Entity[] = [];
  for (let r = 0; out.length < 27; r++) {
    for (let dy = -r; dy <= r && out.length < 27; dy++) {
      for (let dx = -r; dx <= r && out.length < 27; dx++) {
        if (Math.max(Math.abs(dx), Math.abs(dy)) !== r) continue;
        if (w.map.passable('land', s.x + dx, s.y + dy)) out.push(w.spawnUnit('rome_militia', 0, s.x + dx + 0.5, s.y + dy + 0.5));
      }
    }
  }
  return out;
}

/**
 * Runs `orders` random group orders; returns the number of unit-orders that ended with a unit
 * holding a goal without moving for 100 ticks, and how many units stopped far from the target.
 */
function stress(seed: number, orders: number): { frozen: number; far: number } {
  const w = new World(seed);
  const units = army(w);
  const rng = new Rng(seed * 7919);
  let frozen = 0;
  let far = 0;
  for (let k = 0; k < orders; k++) {
    let cx = 0;
    let cy = 0;
    for (const u of units) {
      cx += u.x / units.length;
      cy += u.y / units.length;
    }
    const tx = Math.floor(cx) + rng.int(-25, 26);
    const ty = Math.floor(cy) + rng.int(-25, 26);
    w.issue({ kind: 'move', ids: units.map((u) => u.id), x: tx, y: ty });
    const anchor = units.map((u) => ({ x: u.x, y: u.y, t: w.tick }));
    const stuck = new Set<number>();
    for (let t = 0; t < 1500 && (t === 0 || !units.every(idle)); t++) {
      w.step();
      units.forEach((u, i) => {
        const a = anchor[i];
        if (Math.hypot(u.x - a.x, u.y - a.y) > 0.05 || idle(u) || u.mover!.pathPending) {
          anchor[i] = { x: u.x, y: u.y, t: w.tick };
        } else if (w.tick - a.t >= 100) stuck.add(u.id);
      });
    }
    frozen += stuck.size;
    for (const u of units) if (Math.hypot(u.x - tx - 0.5, u.y - ty - 0.5) > 8) far++;
  }
  return { frozen, far };
}

describe('stuck recovery', () => {
  for (const seed of [1, 2, 3]) {
    it(`seed ${seed}: 40 random 27-unit group orders leave no unit frozen with a goal for 100 ticks`, () => {
      const r = stress(seed, 40);
      expect(r.frozen).toBe(0);
    }, 60000);
  }

  it('a unit pushed off its line with the next waypoint behind a wall re-plans and arrives', () => {
    const m = new TileMap(32, 32);
    for (let y = 0; y < 24; y++) m.set(15, y, Terrain.Forest);
    const w = worldOn(m);
    const e = w.spawnUnit('rome_militia', 0, 14.5, 10.5);
    // state as left by a separation push: the waypoint is straight through the wall
    e.mover!.waypoints = [{ x: 20.5, y: 10.5 }];
    e.mover!.goal = { x: 20.5, y: 10.5 };
    let t = 0;
    for (; t < 1000 && !idle(e); t++) w.step();
    expect(idle(e)).toBe(true);
    expect(Math.hypot(e.x - 20.5, e.y - 10.5)).toBeLessThan(0.2);
  });

  it('a 27-unit group order into an enclosed lake pocket ends with every unit idle on reachable ground', () => {
    const m = new TileMap(64, 64);
    for (let y = 0; y < 64; y++) for (let x = 0; x < 64; x++) if (Math.hypot(x - 40, y - 32) <= 8) m.set(x, y, Terrain.Deep);
    m.set(40, 32, Terrain.Grass); // a dry islet nobody can reach
    const w = worldOn(m);
    const units: Entity[] = [];
    for (let i = 0; i < 27; i++) units.push(w.spawnUnit('rome_militia', 0, 8.5 + (i % 9), 28.5 + Math.floor(i / 9)));
    w.issue({ kind: 'move', ids: units.map((u) => u.id), x: 40, y: 32 });
    for (let t = 0; t < 1500 && (t === 0 || !units.every(idle)); t++) w.step();
    for (const u of units) {
      expect(idle(u)).toBe(true);
      expect(m.passable('land', Math.floor(u.x), Math.floor(u.y))).toBe(true);
      expect(Math.hypot(u.x - 40.5, u.y - 32.5)).toBeGreaterThan(8);
      expect(Math.hypot(u.x - 40.5, u.y - 32.5)).toBeLessThan(16);
    }
  });

  it('a 27-unit group order to an out-of-bounds point is clamped onto the map and completes', () => {
    const m = new TileMap(48, 48);
    const w = worldOn(m);
    const units: Entity[] = [];
    for (let i = 0; i < 27; i++) units.push(w.spawnUnit('rome_militia', 0, 8.5 + (i % 9), 8.5 + Math.floor(i / 9)));
    w.issue({ kind: 'move', ids: units.map((u) => u.id), x: 500, y: -300 });
    for (let t = 0; t < 1500 && (t === 0 || !units.every(idle)); t++) w.step();
    for (const u of units) {
      expect(idle(u)).toBe(true);
      expect(m.inBounds(Math.floor(u.x), Math.floor(u.y))).toBe(true);
      // the formation is packed into the top-right corner
      expect(Math.hypot(u.x - 47.5, u.y - 0.5)).toBeLessThan(9);
    }
  });
});

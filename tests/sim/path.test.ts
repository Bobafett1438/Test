import { describe, it, expect } from 'vitest';
import { TileMap, Terrain } from '../../src/sim/map/tilemap';
import { MinHeap } from '../../src/sim/path/heap';
import { findPath, nearestPassable, PathSearch } from '../../src/sim/path/astar';
import { labelRegions, nearestInRegion } from '../../src/sim/path/regions';
import { smoothPath } from '../../src/sim/path/smooth';
import { generateMap } from '../../src/sim/map/generate';
import { Rng } from '../../src/sim/rng';

const octileDist = (a: { x: number; y: number }, b: { x: number; y: number }) => {
  const dx = Math.abs(a.x - b.x);
  const dy = Math.abs(a.y - b.y);
  return Math.max(dx, dy) - Math.min(dx, dy) + Math.min(dx, dy) * Math.SQRT2;
};

describe('MinHeap', () => {
  it('pops in key order', () => {
    const h = new MinHeap<number>();
    for (const k of [5, 1, 4, 2, 3]) h.push(k, k);
    expect(h.size).toBe(5);
    const out: number[] = [];
    while (h.size) out.push(h.pop() as number);
    expect(out).toEqual([1, 2, 3, 4, 5]);
    expect(h.pop()).toBeUndefined();
  });
});

describe('findPath', () => {
  it('crosses an open 10x10 grid diagonally in 10 tiles', () => {
    const m = new TileMap(10, 10);
    const r = findPath(m, 'land', { x: 0, y: 0 }, { x: 9, y: 9 }, 4000)!;
    expect(r.reachedGoal).toBe(true);
    expect(r.tiles).toHaveLength(10);
    expect(r.tiles[0]).toEqual({ x: 0, y: 0 });
    expect(r.tiles[9]).toEqual({ x: 9, y: 9 });
  });

  it('never beats the octile distance', () => {
    const m = new TileMap(10, 10);
    for (let y = 0; y < 8; y++) m.set(5, y, Terrain.Deep);
    const from = { x: 1, y: 1 };
    const to = { x: 8, y: 3 };
    const r = findPath(m, 'land', from, to, 4000)!;
    let len = 0;
    for (let i = 1; i < r.tiles.length; i++) len += octileDist(r.tiles[i - 1], r.tiles[i]);
    expect(len).toBeGreaterThanOrEqual(octileDist(from, to) - 1e-9);
  });

  it('does not cut corners between two blocked orthogonals', () => {
    const m = new TileMap(6, 6);
    m.set(2, 3, Terrain.Deep);
    m.set(3, 2, Terrain.Deep);
    const r = findPath(m, 'land', { x: 2, y: 2 }, { x: 3, y: 3 }, 4000)!;
    expect(r.reachedGoal).toBe(true);
    for (let i = 1; i < r.tiles.length; i++) {
      const a = r.tiles[i - 1];
      const b = r.tiles[i];
      if (a.x !== b.x && a.y !== b.y) {
        expect(m.passable('land', b.x, a.y)).toBe(true);
        expect(m.passable('land', a.x, b.y)).toBe(true);
      }
    }
    expect(r.tiles.length).toBeGreaterThan(2);
  });

  it('goal inside forest ends adjacent to the forest edge', () => {
    const m = new TileMap(16, 16);
    for (let y = 8; y < 14; y++) for (let x = 8; x < 14; x++) m.set(x, y, Terrain.Forest);
    const r = findPath(m, 'land', { x: 0, y: 0 }, { x: 10, y: 10 }, 4000)!;
    expect(r.reachedGoal).toBe(false);
    const end = r.tiles[r.tiles.length - 1];
    expect(m.passable('land', end.x, end.y)).toBe(true);
    let adjacent = false;
    for (let dy = -1; dy <= 1; dy++)
      for (let dx = -1; dx <= 1; dx++)
        if (m.inBounds(end.x + dx, end.y + dy) && m.terrainAt(end.x + dx, end.y + dy) === Terrain.Forest) adjacent = true;
    expect(adjacent).toBe(true);
  });

  it('goal in an enclosed region ends at the closest reachable tile', () => {
    const m = new TileMap(12, 12);
    // ring of deep water around (8..10, 8..10)
    for (let i = 7; i <= 11; i++) {
      m.set(i, 7, Terrain.Deep);
      m.set(i, 11, Terrain.Deep);
      m.set(7, i, Terrain.Deep);
      m.set(11, i, Terrain.Deep);
    }
    const r = findPath(m, 'land', { x: 0, y: 0 }, { x: 9, y: 9 }, 4000)!;
    expect(r.reachedGoal).toBe(false);
    // (9,6) and (6,9) are the closest reachable tiles, 3 away from the goal
    expect(octileDist(r.tiles[r.tiles.length - 1], { x: 9, y: 9 })).toBeCloseTo(3);
  });

  it('returns null when the expansion budget runs out', () => {
    const m = new TileMap(64, 64);
    expect(findPath(m, 'land', { x: 0, y: 0 }, { x: 63, y: 5 }, 5)).toBeNull();
  });

  it('minimizes time-weighted cost: crosses a 1-wide shallow strip instead of a long dry detour', () => {
    const m = new TileMap(30, 30);
    for (let y = 0; y < 25; y++) m.set(10, y, Terrain.Deep);
    m.set(10, 10, Terrain.Shallow);
    const r = findPath(m, 'land', { x: 5, y: 10 }, { x: 15, y: 10 }, 4000)!;
    expect(r.reachedGoal).toBe(true);
    expect(r.tiles.some((t) => m.terrainAt(t.x, t.y) === Terrain.Shallow)).toBe(true);
  });

  it('takes a dry detour that is only slightly longer than a wide shallow crossing', () => {
    const m = new TileMap(30, 30);
    for (let y = 0; y < 12; y++) for (let x = 8; x < 16; x++) m.set(x, y, Terrain.Shallow);
    const r = findPath(m, 'land', { x: 4, y: 10 }, { x: 20, y: 10 }, 4000)!;
    expect(r.reachedGoal).toBe(true);
    expect(r.tiles.some((t) => m.terrainAt(t.x, t.y) === Terrain.Shallow)).toBe(false);
  });
});

describe('nearestPassable', () => {
  it('returns the tile itself when passable, else the closest one', () => {
    const m = new TileMap(8, 8);
    m.set(4, 4, Terrain.Deep);
    expect(nearestPassable(m, 'land', { x: 1, y: 1 }, 3)).toEqual({ x: 1, y: 1 });
    const p = nearestPassable(m, 'land', { x: 4, y: 4 }, 3)!;
    expect(Math.max(Math.abs(p.x - 4), Math.abs(p.y - 4))).toBe(1);
    expect(nearestPassable(m, 'water', { x: 0, y: 0 }, 2)).toBeNull();
  });
});

describe('smoothPath', () => {
  it('reduces a straight open corridor to 2 waypoints at tile centers', () => {
    const m = new TileMap(20, 5);
    const r = findPath(m, 'land', { x: 0, y: 2 }, { x: 19, y: 2 }, 4000)!;
    const s = smoothPath(m, 'land', r.tiles);
    expect(s).toEqual([{ x: 0.5, y: 2.5 }, { x: 19.5, y: 2.5 }]);
  });

  it('no smoothed segment crosses a blocked tile', () => {
    const m = new TileMap(30, 30);
    for (let y = 0; y < 22; y++) m.set(10, y, Terrain.Deep);
    for (let x = 10; x < 24; x++) m.set(x, 22, Terrain.Forest);
    for (let y = 8; y < 14; y++) m.set(18, y, Terrain.Deep);
    const r = findPath(m, 'land', { x: 2, y: 3 }, { x: 25, y: 4 }, 4000)!;
    expect(r.reachedGoal).toBe(true);
    const s = smoothPath(m, 'land', r.tiles);
    expect(s.length).toBeGreaterThan(2);
    for (let i = 1; i < s.length; i++) {
      const a = s[i - 1];
      const b = s[i];
      const len = Math.hypot(b.x - a.x, b.y - a.y);
      const steps = Math.ceil(len / 0.25);
      for (let k = 0; k <= steps; k++) {
        const t = steps === 0 ? 0 : k / steps;
        const px = a.x + (b.x - a.x) * t;
        const py = a.y + (b.y - a.y) * t;
        expect(m.passable('land', Math.floor(px), Math.floor(py))).toBe(true);
      }
    }
  });
});

/** True when the unit center, walking the waypoints, ever stands on a shallow tile (sampled every 0.05). */
function wades(m: TileMap, wps: { x: number; y: number }[]): boolean {
  for (let i = 1; i < wps.length; i++) {
    const a = wps[i - 1];
    const b = wps[i];
    const steps = Math.ceil(Math.hypot(b.x - a.x, b.y - a.y) / 0.05);
    for (let k = 0; k <= steps; k++) {
      const t = steps === 0 ? 0 : k / steps;
      if (m.terrainAt(Math.floor(a.x + (b.x - a.x) * t), Math.floor(a.y + (b.y - a.y) * t)) === Terrain.Shallow) return true;
    }
  }
  return false;
}

describe('smoothPath keeps dry paths dry', () => {
  it('a dry A* path past a shallow block is not shortcut through the water', () => {
    // A* hugs the shallow block's corners; the straight shortcut from the start clips the block
    const m = new TileMap(20, 20);
    for (let y = 5; y < 15; y++) for (let x = 8; x < 12; x++) m.set(x, y, Terrain.Shallow);
    const r = findPath(m, 'land', { x: 2, y: 3 }, { x: 18, y: 16 }, 4000)!;
    expect(r.tiles.every((t) => m.terrainAt(t.x, t.y) === Terrain.Grass)).toBe(true);
    expect(wades(m, smoothPath(m, 'land', r.tiles))).toBe(false);
  });

  it('on generated maps, smoothing never routes a dry A* path through shallow water', () => {
    let dryPaths = 0;
    for (const seed of [1, 2, 3]) {
      const m = generateMap(seed, 128).map;
      const rng = new Rng(seed);
      for (let k = 0; k < 150; k++) {
        const a = { x: rng.int(0, 128), y: rng.int(0, 128) };
        const b = { x: a.x + rng.int(-30, 31), y: a.y + rng.int(-30, 31) };
        if (!m.passable('land', a.x, a.y) || !m.passable('land', b.x, b.y)) continue;
        const r = findPath(m, 'land', a, b, 1e6)!;
        if (r.tiles.some((t) => m.terrainAt(t.x, t.y) === Terrain.Shallow)) continue;
        dryPaths++;
        expect(wades(m, smoothPath(m, 'land', r.tiles))).toBe(false);
      }
    }
    expect(dryPaths).toBeGreaterThan(50);
  });
});

describe('PathSearch (resumable)', () => {
  it('finishes a detour search across several budgeted steps', () => {
    const m = new TileMap(128, 128);
    for (let y = 0; y < 120; y++) m.set(64, y, Terrain.Deep);
    const ps = new PathSearch(m, 'land', { x: 10, y: 10 }, { x: 120, y: 10 });
    let res = null;
    let steps = 0;
    let prev = 0;
    let nullSteps = 0;
    while (!res && steps < 500) {
      res = ps.step(200);
      steps++;
      expect(ps.expandedTotal - prev).toBeLessThanOrEqual(200);
      prev = ps.expandedTotal;
      if (!res) nullSteps++;
    }
    expect(nullSteps).toBeGreaterThan(0);
    expect(res!.reachedGoal).toBe(true);
    expect(ps.expandedTotal).toBeGreaterThan(200);
  });

  it('out-of-bounds or impassable start yields an empty unreached path', () => {
    const m = new TileMap(8, 8);
    m.set(2, 2, Terrain.Deep);
    const empty = { tiles: [], reachedGoal: false, expanded: 0 };
    expect(findPath(m, 'land', { x: -1, y: 0 }, { x: 5, y: 5 }, 100)).toEqual(empty);
    expect(findPath(m, 'land', { x: 2, y: 2 }, { x: 5, y: 5 }, 100)).toEqual(empty);
  });
});

describe('regions', () => {
  it('labels an enclosed pocket apart from the outside and Forest as -1', () => {
    const m = new TileMap(12, 12);
    for (let i = 3; i <= 7; i++) {
      m.set(i, 3, Terrain.Forest);
      m.set(i, 7, Terrain.Forest);
      m.set(3, i, Terrain.Forest);
      m.set(7, i, Terrain.Forest);
    }
    const r = labelRegions(m, 'land');
    expect(r[m.idx(5, 5)]).toBeGreaterThanOrEqual(0);
    expect(r[m.idx(0, 0)]).toBeGreaterThanOrEqual(0);
    expect(r[m.idx(5, 5)]).not.toBe(r[m.idx(0, 0)]);
    expect(r[m.idx(3, 3)]).toBe(-1);
  });

  it('nearestInRegion snaps forest and lake-pocket goals to the unit region', () => {
    const m = new TileMap(16, 16);
    for (let y = 8; y < 13; y++) for (let x = 8; x < 13; x++) m.set(x, y, Terrain.Forest);
    const r = labelRegions(m, 'land');
    const outside = r[m.idx(0, 0)];
    const snapped = nearestInRegion(m, 'land', r, outside, { x: 10, y: 10 }, 10)!;
    expect(r[m.idx(snapped.x, snapped.y)]).toBe(outside);
    expect(Math.max(Math.abs(snapped.x - 10), Math.abs(snapped.y - 10))).toBe(3);

    // lake pocket (deep) with the unit outside: goal in the lake snaps to the shore
    const m2 = new TileMap(12, 12);
    for (let y = 4; y < 8; y++) for (let x = 4; x < 8; x++) m2.set(x, y, Terrain.Deep);
    const r2 = labelRegions(m2, 'land');
    const shore = nearestInRegion(m2, 'land', r2, r2[m2.idx(0, 0)], { x: 5, y: 5 }, 10)!;
    expect(m2.terrainAt(shore.x, shore.y)).toBe(Terrain.Grass);
    expect(Math.max(Math.abs(shore.x - 5), Math.abs(shore.y - 5))).toBe(2);
  });
});

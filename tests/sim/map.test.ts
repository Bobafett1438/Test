import { describe, it, expect } from 'vitest';
import { TileMap, Terrain } from '../../src/sim/map/tilemap';
import { generateMap, carveFord, reaches } from '../../src/sim/map/generate';

describe('TileMap', () => {
  it('passable is false out of bounds', () => {
    const m = new TileMap(128, 128);
    expect(m.passable('land', -1, 0)).toBe(false);
    expect(m.passable('water', 128, 5)).toBe(false);
    expect(m.passable('land', 0, 0)).toBe(true);
  });
  it('clampTile clamps to the map', () => {
    const m = new TileMap(128, 128);
    expect(m.clampTile(-5, 200)).toEqual({ x: 0, y: 127 });
  });
  it('set updates both pass layers and costs', () => {
    const m = new TileMap(8, 8);
    m.set(2, 2, Terrain.Deep);
    expect(m.terrainAt(2, 2)).toBe(Terrain.Deep);
    expect(m.passable('land', 2, 2)).toBe(false);
    expect(m.passable('water', 2, 2)).toBe(true);
    m.set(2, 2, Terrain.Shallow);
    expect(m.passable('land', 2, 2)).toBe(true);
    expect(m.passable('water', 2, 2)).toBe(true);
    expect(m.costAt('land', 2, 2)).toBeCloseTo(1 / 0.6);
    expect(m.costAt('water', 2, 2)).toBe(1);
    expect(m.costAt('land', 0, 0)).toBe(1);
    m.set(3, 3, Terrain.Forest);
    expect(m.passable('land', 3, 3)).toBe(false);
    expect(m.passable('water', 3, 3)).toBe(false);
  });
});

function landReach(map: TileMap, sx: number, sy: number): Uint8Array {
  const seen = new Uint8Array(map.w * map.h);
  const stack = [map.idx(sx, sy)];
  seen[stack[0]] = 1;
  while (stack.length) {
    const i = stack.pop()!;
    const x = i % map.w;
    const y = (i / map.w) | 0;
    for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
      const nx = x + dx, ny = y + dy;
      if (!map.passable('land', nx, ny)) continue;
      const j = map.idx(nx, ny);
      if (!seen[j]) { seen[j] = 1; stack.push(j); }
    }
  }
  return seen;
}

describe('generateMap', () => {
  it('is deterministic', () => {
    const a = generateMap(7, 128);
    const b = generateMap(7, 128);
    expect(Array.from(a.map.terrain)).toEqual(Array.from(b.map.terrain));
    expect(a.starts).toEqual(b.starts);
  });
  for (let seed = 1; seed <= 20; seed++) {
    it(`seed ${seed} is playable`, () => {
      const { map, starts } = generateMap(seed, 128);
      expect(starts).toHaveLength(2);
      for (const s of starts) {
        expect(map.passable('land', s.x, s.y)).toBe(true);
        for (let y = s.y - 6; y <= s.y + 6; y++)
          for (let x = s.x - 6; x <= s.x + 6; x++)
            if (Math.hypot(x - s.x, y - s.y) <= 6) expect(map.terrainAt(x, y)).toBe(Terrain.Grass);
      }
      const seen = landReach(map, starts[0].x, starts[0].y);
      expect(seen[map.idx(starts[1].x, starts[1].y)]).toBe(1);
      let gold = 0, stone = 0;
      for (const t of map.terrain) { if (t === Terrain.Gold) gold++; if (t === Terrain.Stone) stone++; }
      expect(gold).toBeGreaterThanOrEqual(4);
      expect(stone).toBeGreaterThanOrEqual(4);
    });
  }
});

describe('ford fallback', () => {
  it.each([Terrain.Forest, Terrain.Deep])('carveFord reconnects starts split by a %s wall', (wall) => {
    const map = new TileMap(64, 64);
    for (let y = 0; y < 64; y++) for (let x = 30; x < 34; x++) map.set(x, y, wall);
    const a = { x: 16, y: 16 };
    const b = { x: 47, y: 47 };
    expect(reaches(map, a, b)).toBe(false);
    carveFord(map, a, b);
    expect(reaches(map, a, b)).toBe(true);
    for (let y = a.y - 6; y <= a.y + 6; y++)
      for (let x = a.x - 6; x <= a.x + 6; x++)
        if (Math.hypot(x - a.x, y - a.y) <= 6) expect(map.terrainAt(x, y)).toBe(Terrain.Grass);
    expect(map.terrainAt(31, 16)).toBe(Terrain.Shallow);
  });
});

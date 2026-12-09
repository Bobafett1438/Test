import { describe, it, expect } from 'vitest';
import { TileMap, Terrain } from '../../src/sim/map/tilemap';
import { formationSlots } from '../../src/sim/formation';

function lakeMap(): TileMap {
  const m = new TileMap(40, 40);
  for (let y = 0; y < 40; y++)
    for (let x = 0; x < 40; x++) if (Math.hypot(x - 20, y - 20) <= 5) m.set(x, y, Terrain.Deep);
  return m;
}

const key = (p: { x: number; y: number }) => `${p.x},${p.y}`;

describe('formationSlots', () => {
  it('gives 25 distinct passable tiles in a roughly square grid with 1-tile spacing', () => {
    const m = new TileMap(40, 40);
    const slots = formationSlots(m, 'land', { x: 10, y: 10 }, 25);
    expect(slots).toHaveLength(25);
    expect(new Set(slots.map(key)).size).toBe(25);
    for (const s of slots) {
      expect(m.passable('land', s.x, s.y)).toBe(true);
      expect(Math.max(Math.abs(s.x - 10), Math.abs(s.y - 10))).toBeLessThanOrEqual(2);
    }
  });

  it('moves slots that fall into a lake onto land, keeping them distinct', () => {
    const m = lakeMap();
    // center right on the lake shore: about half the grid lands in deep water
    const slots = formationSlots(m, 'land', { x: 14, y: 20 }, 25);
    expect(slots).toHaveLength(25);
    expect(new Set(slots.map(key)).size).toBe(25);
    for (const s of slots) expect(m.passable('land', s.x, s.y)).toBe(true);
  });

  it('respects an optional region filter', () => {
    const m = new TileMap(20, 20);
    for (let y = 0; y < 20; y++) m.set(10, y, Terrain.Deep); // wall splits the map
    const labels = new Int32Array(400).map((_, i) => (i % 20 < 10 ? 0 : i % 20 === 10 ? -1 : 1));
    const slots = formationSlots(m, 'land', { x: 10, y: 10 }, 9, { labels, id: 0 });
    expect(slots).toHaveLength(9);
    for (const s of slots) expect(s.x).toBeLessThan(10);
  });
});

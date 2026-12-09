import type { MoveClass } from '../data';
import type { TileMap } from './map/tilemap';

export interface RegionFilter {
  labels: Int32Array;
  id: number;
}

/**
 * Formation slots (tiles) around `center`: a roughly square grid with 1-tile spacing.
 * A blocked slot moves to the nearest passable free tile; no two slots share a tile.
 * With `region`, a slot must also lie in that connected region.
 */
export function formationSlots(
  map: TileMap,
  cls: MoveClass,
  center: { x: number; y: number },
  count: number,
  region?: RegionFilter,
): { x: number; y: number }[] {
  if (count <= 0) return [];
  const side = Math.ceil(Math.sqrt(count));
  const half = Math.floor((side - 1) / 2);
  const taken = new Set<number>();
  const free = (x: number, y: number): boolean =>
    map.passable(cls, x, y) &&
    !taken.has(map.idx(x, y)) &&
    (!region || region.labels[map.idx(x, y)] === region.id);

  const grid: { x: number; y: number }[] = [];
  for (let i = 0; i < count; i++) grid.push({ x: center.x + (i % side) - half, y: center.y + Math.floor(i / side) - half });

  const slots: ({ x: number; y: number } | null)[] = grid.map((g) => {
    if (!free(g.x, g.y)) return null;
    taken.add(map.idx(g.x, g.y));
    return g;
  });

  const maxRadius = map.w + map.h;
  for (let i = 0; i < count; i++) {
    if (slots[i]) continue;
    const g = grid[i];
    for (let r = 1; r <= maxRadius && !slots[i]; r++) {
      let bestD = Infinity;
      for (let dy = -r; dy <= r; dy++) {
        for (let dx = -r; dx <= r; dx++) {
          if (Math.max(Math.abs(dx), Math.abs(dy)) !== r) continue;
          const d = dx * dx + dy * dy;
          if (d < bestD && free(g.x + dx, g.y + dy)) {
            bestD = d;
            slots[i] = { x: g.x + dx, y: g.y + dy };
          }
        }
      }
    }
    const s = slots[i];
    if (s) taken.add(map.idx(s.x, s.y));
  }
  return slots.filter((s): s is { x: number; y: number } => s !== null);
}

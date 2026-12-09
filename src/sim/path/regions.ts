import type { MoveClass } from '../../data';
import type { TileMap } from '../map/tilemap';

const DIRS: [number, number][] = [
  [1, 0], [-1, 0], [0, 1], [0, -1],
  [1, 1], [1, -1], [-1, 1], [-1, -1],
];

/** Connected-component labels of passable tiles (A* connectivity); -1 for impassable. */
export function labelRegions(map: TileMap, cls: MoveClass): Int32Array {
  const w = map.w;
  const labels = new Int32Array(w * map.h).fill(-1);
  const stack: number[] = [];
  let next = 0;
  for (let y = 0; y < map.h; y++) {
    for (let x = 0; x < w; x++) {
      const i = map.idx(x, y);
      if (labels[i] !== -1 || !map.passable(cls, x, y)) continue;
      labels[i] = next;
      stack.push(i);
      while (stack.length) {
        const c = stack.pop() as number;
        const cx = c % w;
        const cy = (c / w) | 0;
        for (const [dx, dy] of DIRS) {
          const nx = cx + dx;
          const ny = cy + dy;
          if (!map.passable(cls, nx, ny)) continue;
          if (dx !== 0 && dy !== 0 && (!map.passable(cls, nx, cy) || !map.passable(cls, cx, ny))) continue;
          const ni = map.idx(nx, ny);
          if (labels[ni] !== -1) continue;
          labels[ni] = next;
          stack.push(ni);
        }
      }
      next++;
    }
  }
  return labels;
}

/** Nearest tile (Chebyshev rings, Euclidean tie-break) whose region label equals `region`. */
export function nearestInRegion(
  map: TileMap,
  cls: MoveClass,
  regions: Int32Array,
  region: number,
  at: { x: number; y: number },
  maxRadius: number,
): { x: number; y: number } | null {
  for (let r = 0; r <= maxRadius; r++) {
    let found: { x: number; y: number } | null = null;
    let bestD = Infinity;
    for (let dy = -r; dy <= r; dy++) {
      for (let dx = -r; dx <= r; dx++) {
        if (Math.max(Math.abs(dx), Math.abs(dy)) !== r) continue;
        const x = at.x + dx;
        const y = at.y + dy;
        if (!map.passable(cls, x, y) || regions[map.idx(x, y)] !== region) continue;
        const d = dx * dx + dy * dy;
        if (d < bestD) {
          bestD = d;
          found = { x, y };
        }
      }
    }
    if (found) return found;
  }
  return null;
}

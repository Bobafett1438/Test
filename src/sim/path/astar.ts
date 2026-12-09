import type { MoveClass } from '../../data';
import type { TileMap } from '../map/tilemap';
import { MinHeap } from './heap';

export interface PathResult {
  tiles: { x: number; y: number }[];
  reachedGoal: boolean;
  expanded: number;
}

const SQRT2 = Math.SQRT2;
const DIRS: [number, number][] = [
  [1, 0], [-1, 0], [0, 1], [0, -1],
  [1, 1], [1, -1], [-1, 1], [-1, -1],
];

function octile(ax: number, ay: number, bx: number, by: number): number {
  const dx = Math.abs(ax - bx);
  const dy = Math.abs(ay - by);
  return Math.max(dx, dy) - Math.min(dx, dy) + Math.min(dx, dy) * SQRT2;
}

/**
 * 8-direction A* with octile heuristic and no corner cutting.
 * Returns null only if `maxExpand` is exhausted before the search finishes.
 * If the goal is unreachable, returns the path to the expanded tile closest
 * to the goal with reachedGoal=false.
 */
export function findPath(
  map: TileMap,
  cls: MoveClass,
  from: { x: number; y: number },
  to: { x: number; y: number },
  maxExpand: number,
): PathResult | null {
  if (!map.inBounds(from.x, from.y)) {
    return { tiles: [], reachedGoal: false, expanded: 0 };
  }
  const w = map.w;
  const n = map.w * map.h;
  const g = new Float64Array(n).fill(Infinity);
  const parent = new Int32Array(n).fill(-1);
  const closed = new Uint8Array(n);
  const open = new MinHeap<number>();

  const start = map.idx(from.x, from.y);
  g[start] = 0;
  open.push(start, octile(from.x, from.y, to.x, to.y));

  let best = start;
  let bestH = octile(from.x, from.y, to.x, to.y);
  let bestG = 0;
  let expanded = 0;
  const goalIdx = map.inBounds(to.x, to.y) ? map.idx(to.x, to.y) : -1;

  const build = (end: number, reached: boolean): PathResult => {
    const tiles: { x: number; y: number }[] = [];
    for (let c = end; c !== -1; c = parent[c]) tiles.push({ x: c % w, y: (c / w) | 0 });
    tiles.reverse();
    return { tiles, reachedGoal: reached, expanded };
  };

  for (;;) {
    const cur = open.pop();
    if (cur === undefined) break;
    if (closed[cur]) continue;
    if (cur === goalIdx) return build(cur, true);
    if (expanded >= maxExpand) return null;
    closed[cur] = 1;
    expanded++;

    const cx = cur % w;
    const cy = (cur / w) | 0;
    const h = octile(cx, cy, to.x, to.y);
    if (h < bestH || (h === bestH && g[cur] < bestG)) {
      best = cur;
      bestH = h;
      bestG = g[cur];
    }

    for (const [dx, dy] of DIRS) {
      const nx = cx + dx;
      const ny = cy + dy;
      if (!map.passable(cls, nx, ny)) continue;
      const diag = dx !== 0 && dy !== 0;
      if (diag && (!map.passable(cls, cx + dx, cy) || !map.passable(cls, cx, cy + dy))) continue;
      const ni = map.idx(nx, ny);
      if (closed[ni]) continue;
      const ng = g[cur] + map.costAt(cls, nx, ny) * (diag ? SQRT2 : 1);
      if (ng < g[ni]) {
        g[ni] = ng;
        parent[ni] = cur;
        open.push(ni, ng + octile(nx, ny, to.x, to.y));
      }
    }
  }
  return build(best, best === goalIdx);
}

/** Closest passable tile to `at` within `maxRadius` (Chebyshev rings, Euclidean tie-break). */
export function nearestPassable(
  map: TileMap,
  cls: MoveClass,
  at: { x: number; y: number },
  maxRadius: number,
): { x: number; y: number } | null {
  if (map.passable(cls, at.x, at.y)) return { x: at.x, y: at.y };
  for (let r = 1; r <= maxRadius; r++) {
    let found: { x: number; y: number } | null = null;
    let bestD = Infinity;
    for (let dy = -r; dy <= r; dy++) {
      for (let dx = -r; dx <= r; dx++) {
        if (Math.max(Math.abs(dx), Math.abs(dy)) !== r) continue;
        const x = at.x + dx;
        const y = at.y + dy;
        if (!map.passable(cls, x, y)) continue;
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

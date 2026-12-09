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
 * Resumable 8-direction A* with octile heuristic and no corner cutting.
 * `step` returns null while unfinished (state is kept across calls). If the goal is
 * unreachable, the finished result is the path to the expanded tile closest to the
 * goal with reachedGoal=false.
 */
export class PathSearch {
  expandedTotal = 0;
  private readonly g: Float64Array;
  private readonly parent: Int32Array;
  private readonly closed: Uint8Array;
  private readonly open = new MinHeap<number>();
  private best: number;
  private bestH: number;
  private bestG = 0;
  private readonly goalIdx: number;
  private result: PathResult | null = null;

  constructor(
    private readonly map: TileMap,
    private readonly cls: MoveClass,
    from: { x: number; y: number },
    private readonly to: { x: number; y: number },
  ) {
    const n = map.w * map.h;
    this.g = new Float64Array(n).fill(Infinity);
    this.parent = new Int32Array(n).fill(-1);
    this.closed = new Uint8Array(n);
    this.goalIdx = map.inBounds(to.x, to.y) ? map.idx(to.x, to.y) : -1;
    this.best = -1;
    this.bestH = Infinity;
    // Out-of-bounds or impassable start: finished immediately with an empty path.
    if (!map.passable(cls, from.x, from.y)) {
      this.result = { tiles: [], reachedGoal: false, expanded: 0 };
      return;
    }
    const start = map.idx(from.x, from.y);
    this.g[start] = 0;
    this.best = start;
    this.bestH = octile(from.x, from.y, to.x, to.y);
    this.open.push(start, this.bestH);
  }

  private build(end: number, reached: boolean): PathResult {
    const w = this.map.w;
    const tiles: { x: number; y: number }[] = [];
    for (let c = end; c !== -1; c = this.parent[c]) tiles.push({ x: c % w, y: (c / w) | 0 });
    tiles.reverse();
    return { tiles, reachedGoal: reached, expanded: this.expandedTotal };
  }

  step(maxExpand: number): PathResult | null {
    if (this.result) return this.result;
    const { map, cls, to, g, parent, closed, open } = this;
    const w = map.w;
    let stepExpanded = 0;
    for (;;) {
      const cur = open.pop();
      if (cur === undefined) break;
      if (closed[cur]) continue;
      if (cur === this.goalIdx) return (this.result = this.build(cur, true));
      if (stepExpanded >= maxExpand) {
        open.push(cur, g[cur] + octile(cur % w, (cur / w) | 0, to.x, to.y));
        return null;
      }
      closed[cur] = 1;
      stepExpanded++;
      this.expandedTotal++;

      const cx = cur % w;
      const cy = (cur / w) | 0;
      const h = octile(cx, cy, to.x, to.y);
      if (h < this.bestH || (h === this.bestH && g[cur] < this.bestG)) {
        this.best = cur;
        this.bestH = h;
        this.bestG = g[cur];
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
    return (this.result = this.build(this.best, this.best === this.goalIdx));
  }
}

/** One-shot wrapper: null if `maxExpand` is exhausted before the search finishes. */
export function findPath(
  map: TileMap,
  cls: MoveClass,
  from: { x: number; y: number },
  to: { x: number; y: number },
  maxExpand: number,
): PathResult | null {
  return new PathSearch(map, cls, from, to).step(maxExpand);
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

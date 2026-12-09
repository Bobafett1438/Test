import { SIM } from '../../data';
import type { MoveClass } from '../../data';
import type { TileMap } from '../map/tilemap';
import type { SpatialHash } from '../spatial';
import type { Entity } from '../world';

/** A unit has arrived when within this distance of its final waypoint. */
const ARRIVE_EPS = 0.1;
/** Intermediate waypoints are passed within this distance (tolerates crowd jostling). */
const WAYPOINT_EPS = 0.35;
/** Extra query reach so entities nudged earlier in the same tick are still found. */
const QUERY_SLACK = 0.25;
const GOLDEN_ANGLE = 2.399963229728653;

/** Moving from (x0,y0) to (x1,y1) lands on a passable tile without cutting a blocked corner. */
export function canStep(map: TileMap, cls: MoveClass, x0: number, y0: number, x1: number, y1: number): boolean {
  const tx0 = Math.floor(x0);
  const ty0 = Math.floor(y0);
  const tx1 = Math.floor(x1);
  const ty1 = Math.floor(y1);
  if (!map.passable(cls, tx1, ty1)) return false;
  if (tx0 !== tx1 && ty0 !== ty1) return map.passable(cls, tx1, ty0) && map.passable(cls, tx0, ty1);
  return true;
}

/** Moves toward (nx, ny), sliding along one axis when blocked. True only for the full move. */
function tryMove(map: TileMap, cls: MoveClass, e: Entity, nx: number, ny: number): boolean {
  if (canStep(map, cls, e.x, e.y, nx, ny)) {
    e.x = nx;
    e.y = ny;
    return true;
  }
  if (canStep(map, cls, e.x, e.y, nx, e.y)) e.x = nx;
  else if (canStep(map, cls, e.x, e.y, e.x, ny)) e.y = ny;
  return false;
}

/**
 * Advances every mover along its waypoints by speed × costFactor / tickRate tiles, where
 * costFactor = 1 / costAt(tile under the unit). Units with a pending path stay still.
 * `onArrive` fires when a unit consumes its final waypoint. `mover.blocked` is set when terrain
 * stopped the unit short of its full step this tick.
 */
export function moveUnits(list: Entity[], map: TileMap, onArrive: (e: Entity) => void): void {
  for (const e of list) {
    const m = e.mover;
    if (!m) continue;
    m.blocked = false;
    if (m.pathPending || m.waypoints.length === 0) continue;
    const cost = map.costAt(m.moveClass, Math.floor(e.x), Math.floor(e.y));
    let budget = (m.speed * (cost === Infinity ? 1 : 1 / cost)) / SIM.tickRate;
    const wps = m.waypoints;
    while (wps.length > 0) {
      const wp = wps[0];
      const dx = wp.x - e.x;
      const dy = wp.y - e.y;
      const d = Math.hypot(dx, dy);
      if (d <= (wps.length === 1 ? ARRIVE_EPS : WAYPOINT_EPS)) {
        wps.shift();
        continue;
      }
      if (budget <= 1e-9) break;
      const mv = Math.min(d, budget);
      budget -= mv;
      if (!tryMove(map, m.moveClass, e, e.x + (dx / d) * mv, e.y + (dy / d) * mv)) {
        m.blocked = true;
        break;
      }
    }
    if (wps.length === 0) {
      m.goal = null;
      onArrive(e);
    }
  }
}

function nudge(map: TileMap, e: Entity, dx: number, dy: number): void {
  const nx = e.x + dx;
  const ny = e.y + dy;
  // never push onto an impassable tile or through a diagonal crack: skip the push instead
  if (!canStep(map, e.mover ? e.mover.moveClass : 'land', e.x, e.y, nx, ny)) return;
  e.x = nx;
  e.y = ny;
}

/**
 * Pairwise separation: overlapping neighbors (centers closer than r1 + r2) are pushed apart
 * by separationStrength × overlap, split evenly between the two.
 */
export function separate(list: Entity[], map: TileMap, grid: SpatialHash, scratch: Entity[]): void {
  grid.clear();
  let maxR = 0;
  for (const e of list) {
    grid.insert(e);
    if (e.radius > maxR) maxR = e.radius;
  }
  const strength = SIM.separationStrength;
  for (const a of list) {
    const near = grid.query(a.x, a.y, a.radius + maxR + QUERY_SLACK, scratch);
    for (const b of near) {
      if (b.id <= a.id) continue;
      const minD = a.radius + b.radius;
      let dx = b.x - a.x;
      let dy = b.y - a.y;
      const d2 = dx * dx + dy * dy;
      if (d2 >= minD * minD) continue;
      let d = Math.sqrt(d2);
      if (d < 1e-9) {
        // coincident: deterministic direction from the pair's ids
        const ang = (a.id * 31 + b.id) * GOLDEN_ANGLE;
        dx = Math.cos(ang);
        dy = Math.sin(ang);
        d = 1;
      }
      const push = (strength * (minD - Math.sqrt(d2))) / 2 / d;
      nudge(map, a, -dx * push, -dy * push);
      nudge(map, b, dx * push, dy * push);
    }
  }
}

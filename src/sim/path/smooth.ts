import type { MoveClass } from '../../data';
import type { TileMap } from '../map/tilemap';

/**
 * Supercover walk: every tile the segment between two tile centers touches must be passable
 * (and, with `maxCost`, cost no more than `maxCost` to enter).
 */
export function lineOfSight(
  map: TileMap,
  cls: MoveClass,
  a: { x: number; y: number },
  b: { x: number; y: number },
  maxCost = Infinity,
): boolean {
  const ok = (tx: number, ty: number): boolean => map.passable(cls, tx, ty) && map.costAt(cls, tx, ty) <= maxCost;
  let x = a.x;
  let y = a.y;
  const dx = b.x - a.x;
  const dy = b.y - a.y;
  const nx = Math.abs(dx);
  const ny = Math.abs(dy);
  const sx = dx > 0 ? 1 : -1;
  const sy = dy > 0 ? 1 : -1;
  if (!ok(x, y)) return false;
  let ix = 0;
  let iy = 0;
  while (ix < nx || iy < ny) {
    const lhs = (1 + 2 * ix) * ny;
    const rhs = (1 + 2 * iy) * nx;
    if (lhs === rhs) {
      // passes exactly through a tile corner: both side tiles are touched
      if (!ok(x + sx, y) || !ok(x, y + sy)) return false;
      x += sx;
      y += sy;
      ix++;
      iy++;
    } else if (lhs < rhs) {
      x += sx;
      ix++;
    } else {
      y += sy;
      iy++;
    }
    if (!ok(x, y)) return false;
  }
  return true;
}

/**
 * String-pulls a tile path into waypoints (tile centers, x + 0.5). A shortcut may not cross
 * tiles costlier than both its ends, so it never wades through shallows A* walked around.
 */
export function smoothPath(
  map: TileMap,
  cls: MoveClass,
  tiles: { x: number; y: number }[],
): { x: number; y: number }[] {
  if (tiles.length === 0) return [];
  const out = [{ x: tiles[0].x + 0.5, y: tiles[0].y + 0.5 }];
  let i = 0;
  while (i < tiles.length - 1) {
    let j = tiles.length - 1;
    const ci = map.costAt(cls, tiles[i].x, tiles[i].y);
    while (j > i + 1 && !lineOfSight(map, cls, tiles[i], tiles[j], Math.max(ci, map.costAt(cls, tiles[j].x, tiles[j].y)))) j--;
    out.push({ x: tiles[j].x + 0.5, y: tiles[j].y + 0.5 });
    i = j;
  }
  return out;
}

import type { MoveClass } from '../../data';
import type { TileMap } from '../map/tilemap';

/** Supercover walk: every tile the segment between two tile centers touches must be passable. */
export function lineOfSight(map: TileMap, cls: MoveClass, a: { x: number; y: number }, b: { x: number; y: number }): boolean {
  let x = a.x;
  let y = a.y;
  const dx = b.x - a.x;
  const dy = b.y - a.y;
  const nx = Math.abs(dx);
  const ny = Math.abs(dy);
  const sx = dx > 0 ? 1 : -1;
  const sy = dy > 0 ? 1 : -1;
  if (!map.passable(cls, x, y)) return false;
  let ix = 0;
  let iy = 0;
  while (ix < nx || iy < ny) {
    const lhs = (1 + 2 * ix) * ny;
    const rhs = (1 + 2 * iy) * nx;
    if (lhs === rhs) {
      // passes exactly through a tile corner: both side tiles are touched
      if (!map.passable(cls, x + sx, y) || !map.passable(cls, x, y + sy)) return false;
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
    if (!map.passable(cls, x, y)) return false;
  }
  return true;
}

/** String-pulls a tile path into waypoints (tile centers, x + 0.5). */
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
    while (j > i + 1 && !lineOfSight(map, cls, tiles[i], tiles[j])) j--;
    out.push({ x: tiles[j].x + 0.5, y: tiles[j].y + 0.5 });
    i = j;
  }
  return out;
}

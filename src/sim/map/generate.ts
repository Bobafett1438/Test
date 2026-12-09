import { Rng } from '../rng';
import { TileMap, Terrain } from './tilemap';

export interface GeneratedMap {
  map: TileMap;
  starts: { x: number; y: number }[];
}

const START_INSET = 16;
const START_CLEAR_RADIUS = 6;
const DEPOSIT_MIN_START_DIST = 9;

function setIfIn(map: TileMap, x: number, y: number, t: Terrain): void {
  if (map.inBounds(x, y)) map.set(x, y, t);
}

function forestClumps(map: TileMap, rng: Rng): void {
  const clumps = Math.round((map.w * map.h) / 600);
  for (let c = 0; c < clumps; c++) {
    let x = rng.int(0, map.w);
    let y = rng.int(0, map.h);
    const steps = rng.int(20, 60);
    for (let s = 0; s < steps; s++) {
      setIfIn(map, x, y, Terrain.Forest);
      x += rng.int(-1, 2);
      y += rng.int(-1, 2);
    }
  }
}

function lake(map: TileMap, rng: Rng): void {
  const cx = rng.int(Math.floor(map.w * 0.35), Math.floor(map.w * 0.65));
  const cy = rng.int(Math.floor(map.h * 0.35), Math.floor(map.h * 0.65));
  const r = rng.int(8, 13);
  for (let y = cy - r - 3; y <= cy + r + 3; y++) {
    for (let x = cx - r - 3; x <= cx + r + 3; x++) {
      const d = Math.hypot(x - cx, y - cy);
      if (d <= r) setIfIn(map, x, y, Terrain.Deep);
      else if (d <= r + 2.5) setIfIn(map, x, y, Terrain.Shallow);
    }
  }
}

function river(map: TileMap, rng: Rng): void {
  const ford = rng.int(Math.floor(map.h * 0.3), Math.floor(map.h * 0.7));
  let x = rng.int(Math.floor(map.w * 0.4), Math.floor(map.w * 0.6));
  for (let y = 0; y < map.h; y++) {
    const isFord = y >= ford && y < ford + 5;
    for (let dx = -2; dx <= 2; dx++) {
      const edge = Math.abs(dx) === 2;
      setIfIn(map, x + dx, y, isFord || edge ? Terrain.Shallow : Terrain.Deep);
    }
    x = Math.min(map.w - 4, Math.max(3, x + rng.int(-1, 2)));
  }
}

function deposits(map: TileMap, rng: Rng, starts: { x: number; y: number }[], t: Terrain): void {
  let placed = 0;
  let guard = 0;
  while (placed < 8 && guard++ < 1000) {
    const x = rng.int(1, map.w - 1);
    const y = rng.int(1, map.h - 1);
    if (starts.some((s) => Math.hypot(x - s.x, y - s.y) < DEPOSIT_MIN_START_DIST)) continue;
    if (map.terrainAt(x, y) !== Terrain.Grass) continue;
    map.set(x, y, t);
    placed++;
    // small clump
    const extra = rng.int(0, 3);
    for (let k = 0; k < extra; k++) {
      const nx = x + rng.int(-1, 2);
      const ny = y + rng.int(-1, 2);
      if (map.inBounds(nx, ny) && map.terrainAt(nx, ny) === Terrain.Grass) map.set(nx, ny, t);
    }
  }
}

function clearStart(map: TileMap, s: { x: number; y: number }): void {
  for (let y = s.y - START_CLEAR_RADIUS; y <= s.y + START_CLEAR_RADIUS; y++)
    for (let x = s.x - START_CLEAR_RADIUS; x <= s.x + START_CLEAR_RADIUS; x++)
      if (Math.hypot(x - s.x, y - s.y) <= START_CLEAR_RADIUS) setIfIn(map, x, y, Terrain.Grass);
}

export function reaches(map: TileMap, a: { x: number; y: number }, b: { x: number; y: number }): boolean {
  const seen = new Uint8Array(map.w * map.h);
  const stack = [map.idx(a.x, a.y)];
  seen[stack[0]] = 1;
  const target = map.idx(b.x, b.y);
  while (stack.length) {
    const i = stack.pop()!;
    if (i === target) return true;
    const x = i % map.w;
    const y = (i - x) / map.w;
    const nbrs = [[x + 1, y], [x - 1, y], [x, y + 1], [x, y - 1]];
    for (const [nx, ny] of nbrs) {
      if (!map.passable('land', nx, ny)) continue;
      const j = map.idx(nx, ny);
      if (!seen[j]) {
        seen[j] = 1;
        stack.push(j);
      }
    }
  }
  return false;
}

/** Carve a straight shallow ford (L-shaped: horizontal then vertical) between two tiles. */
export function carveFord(map: TileMap, a: { x: number; y: number }, b: { x: number; y: number }): void {
  const sx = Math.sign(b.x - a.x) || 1;
  for (let x = a.x; x !== b.x; x += sx) carveTile(map, x, a.y);
  const sy = Math.sign(b.y - a.y) || 1;
  for (let y = a.y; y !== b.y + sy; y += sy) carveTile(map, b.x, y);
}

function carveTile(map: TileMap, x: number, y: number): void {
  if (!map.passable('land', x, y)) map.set(x, y, Terrain.Shallow);
}

export function generateMap(seed: number, size: number): GeneratedMap {
  const rng = new Rng(seed);
  const map = new TileMap(size, size);
  const inset = Math.min(START_INSET, Math.floor(size / 4));
  const starts = [
    { x: inset, y: inset },
    { x: size - 1 - inset, y: size - 1 - inset },
  ];

  forestClumps(map, rng);
  if (rng.next() < 0.5) lake(map, rng);
  else river(map, rng);
  deposits(map, rng, starts, Terrain.Gold);
  deposits(map, rng, starts, Terrain.Stone);
  for (const s of starts) clearStart(map, s);

  if (!reaches(map, starts[0], starts[1])) carveFord(map, starts[0], starts[1]);
  return { map, starts };
}

import { SIM } from '../../data';
import type { MoveClass } from '../../data';

export enum Terrain {
  Grass,
  Forest,
  Shallow,
  Deep,
  Gold,
  Stone,
}

const LAND_PASS: Record<number, number> = {
  [Terrain.Grass]: 1,
  [Terrain.Shallow]: 1,
};
const WATER_PASS: Record<number, number> = {
  [Terrain.Shallow]: 1,
  [Terrain.Deep]: 1,
};

export class TileMap {
  readonly w: number;
  readonly h: number;
  terrain: Uint8Array;
  pass: Record<MoveClass, Uint8Array>;

  constructor(w: number, h: number) {
    this.w = w;
    this.h = h;
    this.terrain = new Uint8Array(w * h); // all Grass
    this.pass = { land: new Uint8Array(w * h).fill(1), water: new Uint8Array(w * h) };
  }

  inBounds(x: number, y: number): boolean {
    return x >= 0 && y >= 0 && x < this.w && y < this.h;
  }

  idx(x: number, y: number): number {
    return y * this.w + x;
  }

  terrainAt(x: number, y: number): Terrain {
    return this.terrain[this.idx(x, y)] as Terrain;
  }

  passable(cls: MoveClass, x: number, y: number): boolean {
    return this.inBounds(x, y) && this.pass[cls][this.idx(x, y)] === 1;
  }

  /** Movement cost of entering a tile; callers check `passable` first. */
  costAt(cls: MoveClass, x: number, y: number): number {
    if (!this.passable(cls, x, y)) return Infinity;
    if (cls === 'land' && this.terrainAt(x, y) === Terrain.Shallow) return 1 / SIM.shallowWaterSpeed;
    return 1;
  }

  set(x: number, y: number, t: Terrain): void {
    const i = this.idx(x, y);
    this.terrain[i] = t;
    this.pass.land[i] = LAND_PASS[t] ?? 0;
    this.pass.water[i] = WATER_PASS[t] ?? 0;
  }

  clampTile(x: number, y: number): { x: number; y: number } {
    return {
      x: Math.min(this.w - 1, Math.max(0, x)),
      y: Math.min(this.h - 1, Math.max(0, y)),
    };
  }
}

import type { Entity } from './world';

/** Uniform-grid broadphase. Cell arrays are kept across `clear()` to avoid per-tick allocation. */
export class SpatialHash {
  private readonly cells = new Map<number, Entity[]>();
  private readonly used: Entity[][] = [];

  constructor(private readonly cellSize: number) {}

  private key(cx: number, cy: number): number {
    return (cx + 0x8000) * 0x10000 + (cy + 0x8000);
  }

  clear(): void {
    for (const c of this.used) c.length = 0;
    this.used.length = 0;
  }

  insert(e: Entity): void {
    const k = this.key(Math.floor(e.x / this.cellSize), Math.floor(e.y / this.cellSize));
    let c = this.cells.get(k);
    if (!c) {
      c = [];
      this.cells.set(k, c);
    }
    if (c.length === 0) this.used.push(c);
    c.push(e);
  }

  /** Entities whose center lies within `r` of (x, y). Fills and returns `out` when given. */
  query(x: number, y: number, r: number, out: Entity[] = []): Entity[] {
    out.length = 0;
    const cs = this.cellSize;
    const x0 = Math.floor((x - r) / cs);
    const x1 = Math.floor((x + r) / cs);
    const y0 = Math.floor((y - r) / cs);
    const y1 = Math.floor((y + r) / cs);
    const r2 = r * r;
    for (let cy = y0; cy <= y1; cy++) {
      for (let cx = x0; cx <= x1; cx++) {
        const c = this.cells.get(this.key(cx, cy));
        if (!c) continue;
        for (const e of c) {
          const dx = e.x - x;
          const dy = e.y - y;
          if (dx * dx + dy * dy <= r2) out.push(e);
        }
      }
    }
    return out;
  }
}

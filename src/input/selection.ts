import type { Entity, World } from '../sim/world';

/** Set of selected entity ids. Wrap an existing Set to share it with the renderer. */
export class Selection {
  constructor(public readonly ids: Set<number> = new Set()) {}

  set(ids: number[]): void {
    this.ids.clear();
    for (const id of ids) this.ids.add(id);
  }

  toggle(id: number): void {
    if (!this.ids.delete(id)) this.ids.add(id);
  }

  add(ids: number[]): void {
    for (const id of ids) this.ids.add(id);
  }

  /** Drops ids whose entity no longer exists. */
  prune(world: World): void {
    for (const id of this.ids) if (!world.entities.has(id)) this.ids.delete(id);
  }
}

/** Closest entity whose circle (radius plus `pad`) contains tile point (x, y); `owner` null accepts any owner. */
export function pickAt(world: World, x: number, y: number, owner: number | null, pad = 0): Entity | null {
  let best: Entity | null = null;
  let bestD = Infinity;
  for (const e of world.entities.values()) {
    if (owner !== null && e.owner !== owner) continue;
    const d = Math.hypot(e.x - x, e.y - y);
    const r = e.radius + pad;
    if (d <= r && d < bestD) {
      best = e;
      bestD = d;
    }
  }
  return best;
}

export interface Rect {
  x0: number;
  y0: number;
  x1: number;
  y1: number;
}

function inRect(e: Entity, r: Rect): boolean {
  return e.x >= r.x0 && e.x <= r.x1 && e.y >= r.y0 && e.y <= r.y1;
}

/** Normalizes corner order and clamps to the map. */
function normalized(world: World, x0: number, y0: number, x1: number, y1: number): Rect {
  const clamp = (v: number, hi: number): number => Math.min(Math.max(v, 0), hi);
  return {
    x0: clamp(Math.min(x0, x1), world.map.w),
    x1: clamp(Math.max(x0, x1), world.map.w),
    y0: clamp(Math.min(y0, y1), world.map.h),
    y1: clamp(Math.max(y0, y1), world.map.h),
  };
}

/** Ids of `owner`'s units whose centers lie in the rectangle (tile units, corners in any order). */
export function boxSelect(world: World, x0: number, y0: number, x1: number, y1: number, owner: number): number[] {
  const r = normalized(world, x0, y0, x1, y1);
  const out: number[] = [];
  for (const e of world.entities.values()) if (e.owner === owner && inRect(e, r)) out.push(e.id);
  return out;
}

/** Ids of `owner`'s units of `type` inside `rect` (tile units). */
export function sameTypeInRect(world: World, type: string, owner: number, rect: Rect): number[] {
  const r = normalized(world, rect.x0, rect.y0, rect.x1, rect.y1);
  const out: number[] = [];
  for (const e of world.entities.values()) if (e.owner === owner && e.type === type && inRect(e, r)) out.push(e.id);
  return out;
}

export type GroupNumber = 1 | 2 | 3 | 4 | 5 | 6 | 7 | 8 | 9;

export class ControlGroups {
  private readonly groups = new Map<number, number[]>();

  constructor(private readonly world: World) {}

  assign(n: GroupNumber, ids: number[]): void {
    if (ids.length === 0) this.groups.delete(n);
    else this.groups.set(n, [...ids]);
  }

  /** Live members of group `n`; dead ids are dropped from the stored group too. */
  recall(n: GroupNumber): number[] {
    const live = (this.groups.get(n) ?? []).filter((id) => this.world.entities.has(id));
    if (live.length) this.groups.set(n, live);
    else this.groups.delete(n);
    return live;
  }
}

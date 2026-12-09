import { SIM, UNITS } from '../data';
import type { MoveClass } from '../data';
import { Rng } from './rng';
import type { TileMap } from './map/tilemap';
import { generateMap } from './map/generate';
import type { GeneratedMap } from './map/generate';
import { PathSearch, nearestPassable } from './path/astar';
import type { PathResult } from './path/astar';
import { labelRegions, nearestInRegion } from './path/regions';
import { lineOfSight, smoothPath } from './path/smooth';
import { formationSlots } from './formation';
import { SpatialHash } from './spatial';
import { moveUnits, separate } from './systems/movement';
import type { Command } from './commands';

export interface Point {
  x: number;
  y: number;
}

export interface Mover {
  speed: number;
  moveClass: MoveClass;
  waypoints: Point[];
  /** Final destination (tile center), null when idle. */
  goal: Point | null;
  pathPending: boolean;
  /** One queued destination (tile) processed after the current goal. */
  queuedGoal: Point | null;
}

export interface Entity {
  id: number;
  owner: number;
  type: string;
  x: number;
  y: number;
  prevX: number;
  prevY: number;
  radius: number;
  mover?: Mover;
}

/** Group members farther than this from the group centroid get their own path. */
const GROUP_RADIUS = 8;
const SPATIAL_CELL = 2;
const MOVE_CLASSES: readonly MoveClass[] = ['land', 'water'];

interface PathRequest {
  cls: MoveClass;
  from: Point;
  to: Point;
  /** Each member's final tile. A single-member non-group request is an individual path. */
  members: { id: number; slot: Point }[];
  group: boolean;
  /** Created lazily when first served, so queued requests hold no search buffers. */
  search: PathSearch | null;
}

const center = (t: Point): Point => ({ x: t.x + 0.5, y: t.y + 0.5 });
const tileOf = (p: Point): Point => ({ x: Math.floor(p.x), y: Math.floor(p.y) });

export class World {
  tick = 0;
  rng: Rng;
  map: TileMap;
  starts: Point[];
  entities = new Map<number, Entity>();
  /** Path-search node expansions spent in the last `step()`; never above SIM.pathBudget. */
  lastTickExpanded = 0;

  private nextId = 1;
  private readonly list: Entity[] = [];
  private readonly commands: Command[] = [];
  private queue: PathRequest[] = [];
  /** Entity id -> its pending request; a newer order replaces the entry. */
  private readonly pending = new Map<number, PathRequest>();
  private readonly regions: Record<MoveClass, Int32Array>;
  private readonly grid = new SpatialHash(SPATIAL_CELL);
  private readonly scratch: Entity[] = [];
  private readonly onArrive = (e: Entity): void => this.arrive(e);

  /** `gen` overrides the generated map (tests, scenarios); the seed still drives `rng`. */
  constructor(seed: number, gen?: GeneratedMap) {
    this.rng = new Rng(seed);
    const g = gen ?? generateMap(seed, SIM.mapSize);
    this.map = g.map;
    this.starts = g.starts;
    this.regions = { land: labelRegions(this.map, 'land'), water: labelRegions(this.map, 'water') };
  }

  /** Spawns a unit with its center at (x, y) in tile units. */
  spawnUnit(type: string, owner: number, x: number, y: number): Entity {
    const def = UNITS[type];
    if (!def) throw new Error(`unknown unit type "${type}"`);
    const e: Entity = {
      id: this.nextId++,
      owner,
      type,
      x,
      y,
      prevX: x,
      prevY: y,
      radius: def.radius,
      mover: { speed: def.speed, moveClass: def.moveClass, waypoints: [], goal: null, pathPending: false, queuedGoal: null },
    };
    this.entities.set(e.id, e);
    this.list.push(e);
    return e;
  }

  issue(cmd: Command): void {
    this.commands.push(cmd);
  }

  /** Number of live (not superseded) path requests waiting to be served. */
  get pendingPathRequests(): number {
    let n = 0;
    for (const r of this.queue) if (this.alive(r)) n++;
    return n;
  }

  /** Raw path-queue length, superseded entries included (they are dropped as orders are applied). */
  get pathQueueLength(): number {
    return this.queue.length;
  }

  step(): void {
    for (const e of this.list) {
      e.prevX = e.x;
      e.prevY = e.y;
    }
    for (const c of this.commands) this.apply(c);
    this.commands.length = 0;
    this.servePaths();
    moveUnits(this.list, this.map, this.onArrive);
    separate(this.list, this.map, this.grid, this.scratch);
    this.tick++;
  }

  /** Deterministic FNV-1a over the tick and entity positions (id order, rounded to 1e-6). */
  hash(): string {
    let h = 0x811c9dc5;
    const mix = (v: number): void => {
      for (let k = 0; k < 4; k++) {
        h ^= (v >>> (k * 8)) & 0xff;
        h = Math.imul(h, 0x01000193);
      }
    };
    mix(this.tick);
    for (const e of this.list) {
      mix(e.id);
      mix(Math.round(e.x * 1e6));
      mix(Math.round(e.y * 1e6));
    }
    return (h >>> 0).toString(16).padStart(8, '0');
  }

  // ---- commands ----

  private apply(cmd: Command): void {
    const ents: Entity[] = [];
    for (const id of [...new Set(cmd.ids)].sort((a, b) => a - b)) {
      const e = this.entities.get(id);
      if (e?.mover) ents.push(e);
    }
    if (cmd.kind === 'stop') {
      for (const e of ents) this.cancel(e);
    } else {
      const target = this.map.clampTile(Math.floor(cmd.x), Math.floor(cmd.y));
      const now: Entity[] = [];
      for (const e of ents) {
        const m = e.mover as Mover;
        if (cmd.queued && (m.goal || m.pathPending)) m.queuedGoal = target;
        else {
          this.cancel(e);
          now.push(e);
        }
      }
      for (const cls of MOVE_CLASSES) {
        const members = now.filter((e) => (e.mover as Mover).moveClass === cls);
        if (members.length) this.planGroup(members, cls, target);
      }
    }
    // drop requests whose members were all re-ordered
    this.queue = this.queue.filter((r) => this.alive(r));
  }

  private cancel(e: Entity): void {
    const m = e.mover as Mover;
    this.pending.delete(e.id);
    m.waypoints = [];
    m.goal = null;
    m.pathPending = false;
    m.queuedGoal = null;
  }

  private regionOf(cls: MoveClass, p: Point): number {
    const t = tileOf(p);
    return this.map.inBounds(t.x, t.y) ? this.regions[cls][this.map.idx(t.x, t.y)] : -1;
  }

  /** Snaps a tile into `region` (or onto passable ground when the region is unknown). */
  private snap(cls: MoveClass, region: number, t: Point): Point {
    const c = this.map.clampTile(t.x, t.y);
    const maxR = this.map.w + this.map.h;
    const inRegion = region >= 0 ? nearestInRegion(this.map, cls, this.regions[cls], region, c, maxR) : null;
    return inRegion ?? nearestPassable(this.map, cls, c, maxR) ?? c;
  }

  private planGroup(members: Entity[], cls: MoveClass, rawTarget: Point): void {
    let cx = 0;
    let cy = 0;
    for (const e of members) {
      cx += e.x;
      cy += e.y;
    }
    cx /= members.length;
    cy /= members.length;

    // the group's region is that of the member closest to the centroid
    let anchor: Entity | null = null;
    let bestD = Infinity;
    for (const e of members) {
      const d = Math.hypot(e.x - cx, e.y - cy);
      if (d < bestD && this.regionOf(cls, e) >= 0) {
        bestD = d;
        anchor = e;
      }
    }
    if (!anchor) {
      for (const e of members) this.requestIndividual(e, rawTarget);
      return;
    }
    const region = this.regionOf(cls, anchor);
    const target = this.snap(cls, region, rawTarget);
    const slots = formationSlots(this.map, cls, target, members.length, { labels: this.regions[cls], id: region });
    const start = this.snap(cls, region, tileOf({ x: cx, y: cy }));
    const req: PathRequest = { cls, from: start, to: target, members: [], group: true, search: null };
    const taken = new Uint8Array(slots.length);

    for (const e of members) {
      // nearest free slot, measured in the formation frame (unit offset from centroid, moved to the target)
      const wx = target.x + 0.5 + (e.x - cx);
      const wy = target.y + 0.5 + (e.y - cy);
      let k = -1;
      let kd = Infinity;
      for (let i = 0; i < slots.length; i++) {
        if (taken[i]) continue;
        const d = (slots[i].x + 0.5 - wx) ** 2 + (slots[i].y + 0.5 - wy) ** 2;
        if (d < kd) {
          kd = d;
          k = i;
        }
      }
      const slot = k >= 0 ? slots[k] : target;
      if (k >= 0) taken[k] = 1;
      if (this.regionOf(cls, e) !== region || Math.hypot(e.x - cx, e.y - cy) > GROUP_RADIUS) {
        this.requestIndividual(e, slot);
      } else {
        const m = e.mover as Mover;
        m.goal = center(slot);
        m.pathPending = true;
        req.members.push({ id: e.id, slot });
        this.pending.set(e.id, req);
      }
    }
    if (req.members.length) this.queue.push(req);
  }

  private requestIndividual(e: Entity, tile: Point): void {
    const m = e.mover as Mover;
    const goal = this.snap(m.moveClass, this.regionOf(m.moveClass, e), tile);
    const req: PathRequest = {
      cls: m.moveClass,
      from: tileOf(e),
      to: goal,
      members: [{ id: e.id, slot: goal }],
      group: false,
      search: null,
    };
    m.waypoints = [];
    m.goal = center(goal);
    m.pathPending = true;
    this.pending.set(e.id, req);
    this.queue.push(req);
  }

  private arrive(e: Entity): void {
    const m = e.mover as Mover;
    const next = m.queuedGoal;
    if (!next) return;
    m.queuedGoal = null;
    this.requestIndividual(e, next);
  }

  // ---- path queue ----

  private alive(r: PathRequest): boolean {
    for (const m of r.members) if (this.pending.get(m.id) === r) return true;
    return false;
  }

  /** Serves requests in order with resumable searches until SIM.pathBudget expansions are spent. */
  private servePaths(): void {
    let remaining = SIM.pathBudget;
    const q = this.queue;
    let w = 0;
    // completions may append new requests; they are served in the same pass if budget remains
    for (let i = 0; i < q.length; i++) {
      const r = q[i];
      if (!this.alive(r)) continue;
      if (remaining > 0) {
        if (!r.search) r.search = new PathSearch(this.map, r.cls, r.from, r.to);
        const before = r.search.expandedTotal;
        const res = r.search.step(remaining);
        remaining -= r.search.expandedTotal - before;
        if (res) {
          if (r.group) this.completeGroup(r, res);
          else this.completeIndividual(r, res);
          continue;
        }
      }
      q[w++] = r;
    }
    q.length = w;
    this.lastTickExpanded = SIM.pathBudget - remaining;
  }

  private completeIndividual(r: PathRequest, res: PathResult): void {
    const id = r.members[0].id;
    this.pending.delete(id);
    const e = this.entities.get(id) as Entity;
    const m = e.mover as Mover;
    const wps = smoothPath(this.map, r.cls, res.tiles);
    const here = tileOf(e);
    if (wps.length > 1 && res.tiles[0].x === here.x && res.tiles[0].y === here.y) wps.shift();
    m.pathPending = false;
    m.waypoints = wps;
    m.goal = wps.length ? wps[wps.length - 1] : null;
    if (!wps.length) this.arrive(e);
  }

  /** Each member follows the shared smoothed path (minus its start) and ends at its own slot. */
  private completeGroup(r: PathRequest, res: PathResult): void {
    const map = this.map;
    const cls = r.cls;
    const shared = smoothPath(map, cls, res.tiles);
    for (const mem of r.members) {
      if (this.pending.get(mem.id) !== r) continue;
      this.pending.delete(mem.id);
      const e = this.entities.get(mem.id) as Entity;
      const m = e.mover as Mover;
      const route = shared.slice(1);
      const slotC = center(mem.slot);
      // replace the shared end (the formation center) with this unit's slot when in sight
      const end = route.length ? route[route.length - 1] : null;
      const prev = route.length > 1 ? route[route.length - 2] : e;
      if (end && lineOfSight(map, cls, tileOf(prev), mem.slot)) route.pop();
      const last = route.length ? route[route.length - 1] : e;
      const ok =
        lineOfSight(map, cls, tileOf(e), tileOf(route.length ? route[0] : slotC)) &&
        lineOfSight(map, cls, tileOf(last), mem.slot);
      if (!ok) {
        this.requestIndividual(e, mem.slot);
        continue;
      }
      route.push(slotC);
      m.waypoints = route;
      m.goal = slotC;
      m.pathPending = false;
    }
  }
}

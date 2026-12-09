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
  /** Queued destinations (this unit's formation slot tiles), taken in order after the current goal. */
  queue: Point[];
  /** Set by movement when terrain stopped the unit short of its full step this tick. */
  blocked: boolean;
  /** Stuck detection state for the current order (see World.checkStuck). */
  track: StuckTrack;
}

/** Per-mover progress tracking used to detect and recover units stuck on terrain. */
export interface StuckTrack {
  /** The waypoint being tracked; a different `waypoints[0]` means one was consumed. */
  wp: Point | null;
  /** Closest distance to `wp` so far. */
  best: number;
  /** Consecutive terrain-blocked ticks without progress toward `wp`. */
  still: number;
  /** Unblocked ticks without progress toward `wp` (other units in the way). */
  jam: number;
  /** Consecutive ticks without line of sight to `wp`. */
  noLos: number;
  /** Tile index line of sight was last computed from (-1: recompute). */
  losTile: number;
  losOk: boolean;
  /** A waypoint was consumed since the last re-plan (true before the first one). */
  advanced: boolean;
  /** Consecutive re-plans that did not get the unit past a waypoint. */
  fails: number;
  /** Re-plans since the unit last got closer to its goal than ever before (by GOAL_GAIN). */
  repaths: number;
  /** Closest distance to the goal so far. */
  goalBest: number;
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
/** Terrain-blocked ticks without progress before a re-plan; doubled per failed re-plan. */
const STUCK_TICKS = 10;
/** Ticks without line of sight to the next waypoint before a re-plan; doubled per failed re-plan. */
const LOS_TICKS = 5;
/** Getting this much closer to the waypoint counts as progress. */
const PROGRESS_EPS = 0.1;
/** Re-plans in a row that do not get past a waypoint before the unit gives up its goal. */
const MAX_FAILS = 3;
/** Re-plans without getting GOAL_GAIN closer to the goal than ever before, before giving up. */
const MAX_REPATHS = 8;
const GOAL_GAIN = 2;
/** A unit held back by other units this close to its goal for JAM_TICKS stops where it is. */
const JAM_RADIUS = 3;
const JAM_TICKS = 40;
const SPATIAL_CELL = 2;
const MOVE_CLASSES: readonly MoveClass[] = ['land', 'water'];

interface PathRequest {
  cls: MoveClass;
  from: Point;
  to: Point;
  /** Each member's final tile. A single-member non-group request is an individual path. */
  members: { id: number; slot: Point }[];
  group: boolean;
  /** A stuck re-plan: the path keeps its first waypoint (the start tile center) so the unit re-centers. */
  repath: boolean;
  /** Created lazily when first served, so queued requests hold no search buffers. */
  search: PathSearch | null;
}

const center = (t: Point): Point => ({ x: t.x + 0.5, y: t.y + 0.5 });
const newTrack = (): StuckTrack => ({
  wp: null,
  best: Infinity,
  still: 0,
  jam: 0,
  noLos: 0,
  losTile: -1,
  losOk: true,
  advanced: true,
  fails: 0,
  repaths: 0,
  goalBest: Infinity,
});
const tileOf = (p: Point): Point => ({ x: Math.floor(p.x), y: Math.floor(p.y) });

export class World {
  tick = 0;
  rng: Rng;
  map: TileMap;
  starts: Point[];
  /** Live entities by id. Read-only outside the world: use `spawnUnit` / `remove`. */
  get entities(): ReadonlyMap<number, Entity> {
    return this.byId;
  }
  /** Path-search node expansions spent in the last `step()`; never above SIM.pathBudget. */
  lastTickExpanded = 0;

  private nextId = 1;
  private readonly byId = new Map<number, Entity>();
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
      mover: {
        speed: def.speed,
        moveClass: def.moveClass,
        waypoints: [],
        goal: null,
        pathPending: false,
        queue: [],
        blocked: false,
        track: newTrack(),
      },
    };
    this.byId.set(e.id, e);
    this.list.push(e);
    return e;
  }

  /** Removes an entity: it leaves the world, the hash and any path request at once. Unknown ids are ignored. */
  remove(id: number): void {
    const e = this.byId.get(id);
    if (!e) return;
    this.byId.delete(id);
    this.list.splice(this.list.indexOf(e), 1);
    this.pending.delete(id);
    for (const r of this.queue) r.members = r.members.filter((m) => m.id !== id);
    this.queue = this.queue.filter((r) => this.alive(r));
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
    this.checkStuck();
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
      const e = this.byId.get(id);
      if (e?.mover) ents.push(e);
    }
    if (cmd.kind === 'stop') {
      for (const e of ents) this.cancel(e);
    } else {
      const target = this.map.clampTile(Math.floor(cmd.x), Math.floor(cmd.y));
      for (const cls of MOVE_CLASSES) {
        const members = ents.filter((e) => (e.mover as Mover).moveClass === cls);
        if (!members.length) continue;
        if (cmd.queued) this.planQueued(members, cls, target);
        else {
          for (const e of members) this.cancel(e);
          this.planGroup(members, cls, target);
        }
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
    m.queue = [];
    m.track = newTrack();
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

  /**
   * Formation slots around `rawTarget` for `members`, each placed as it stands at `at(e)`:
   * the nearest free slot in the formation frame (offset from the centroid, moved to the target).
   * Null when no member stands in a region of `cls`.
   */
  private assignSlots(
    members: Entity[],
    cls: MoveClass,
    rawTarget: Point,
    at: (e: Entity) => Point,
  ): { region: number; target: Point; slots: Point[] } | null {
    let cx = 0;
    let cy = 0;
    for (const e of members) {
      const p = at(e);
      cx += p.x;
      cy += p.y;
    }
    cx /= members.length;
    cy /= members.length;

    // the group's region is that of the member closest to the centroid
    let region = -1;
    let bestD = Infinity;
    for (const e of members) {
      const p = at(e);
      const d = Math.hypot(p.x - cx, p.y - cy);
      const r = this.regionOf(cls, p);
      if (d < bestD && r >= 0) {
        bestD = d;
        region = r;
      }
    }
    if (region < 0) return null;
    const target = this.snap(cls, region, rawTarget);
    const free = formationSlots(this.map, cls, target, members.length, { labels: this.regions[cls], id: region });
    const taken = new Uint8Array(free.length);
    const slots: Point[] = [];
    for (const e of members) {
      const p = at(e);
      const wx = target.x + 0.5 + (p.x - cx);
      const wy = target.y + 0.5 + (p.y - cy);
      let k = -1;
      let kd = Infinity;
      for (let i = 0; i < free.length; i++) {
        if (taken[i]) continue;
        const d = (free[i].x + 0.5 - wx) ** 2 + (free[i].y + 0.5 - wy) ** 2;
        if (d < kd) {
          kd = d;
          k = i;
        }
      }
      if (k >= 0) taken[k] = 1;
      slots.push(k >= 0 ? free[k] : target);
    }
    return { region, target, slots };
  }

  /**
   * Shift-order: busy members append their own formation slot to their queue; idle members
   * start at once. Slots are assigned as a group, each member placed where it will be when the
   * order starts (its last queued slot, else its goal, else where it stands), so the formation
   * carries over and no two members share a slot.
   */
  private planQueued(members: Entity[], cls: MoveClass, target: Point): void {
    const at = (e: Entity): Point => {
      const m = e.mover as Mover;
      if (m.queue.length) return center(m.queue[m.queue.length - 1]);
      return m.goal ?? e;
    };
    const plan = this.assignSlots(members, cls, target, at);
    const idle: Entity[] = [];
    const idleSlots: Point[] = [];
    members.forEach((e, i) => {
      const m = e.mover as Mover;
      const slot = plan ? plan.slots[i] : target;
      if (m.goal || m.pathPending) m.queue.push(slot);
      else {
        idle.push(e);
        idleSlots.push(slot);
      }
    });
    if (idle.length) this.planGroup(idle, cls, target, plan ? idleSlots : undefined);
  }

  /** Moves `members` to `rawTarget` in formation (`slots`: preassigned per member). */
  private planGroup(members: Entity[], cls: MoveClass, rawTarget: Point, slots?: Point[]): void {
    let cx = 0;
    let cy = 0;
    for (const e of members) {
      cx += e.x;
      cy += e.y;
    }
    cx /= members.length;
    cy /= members.length;

    const plan = this.assignSlots(members, cls, rawTarget, (e) => e);
    if (!plan) {
      for (const e of members) this.requestIndividual(e, rawTarget);
      return;
    }
    const { region, target } = plan;
    const start = this.snap(cls, region, tileOf({ x: cx, y: cy }));
    const req: PathRequest = { cls, from: start, to: target, members: [], group: true, repath: false, search: null };

    members.forEach((e, i) => {
      const slot = slots ? slots[i] : plan.slots[i];
      if (this.regionOf(cls, e) !== region || Math.hypot(e.x - cx, e.y - cy) > GROUP_RADIUS) {
        this.requestIndividual(e, slot);
      } else {
        const m = e.mover as Mover;
        m.goal = center(slot);
        m.pathPending = true;
        req.members.push({ id: e.id, slot });
        this.pending.set(e.id, req);
      }
    });
    if (req.members.length) this.queue.push(req);
  }

  private requestIndividual(e: Entity, tile: Point, repath = false): void {
    const m = e.mover as Mover;
    const goal = this.snap(m.moveClass, this.regionOf(m.moveClass, e), tile);
    const req: PathRequest = {
      cls: m.moveClass,
      from: tileOf(e),
      to: goal,
      members: [{ id: e.id, slot: goal }],
      group: false,
      repath,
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
    m.track = newTrack();
    const next = m.queue.shift();
    if (next) this.requestIndividual(e, next);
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
    const e = this.byId.get(id);
    if (!e?.mover) return;
    const m = e.mover;
    const wps = smoothPath(this.map, r.cls, res.tiles);
    const here = tileOf(e);
    // a re-plan keeps the start tile center: from there every segment is in line of sight
    if (!r.repath && wps.length > 1 && res.tiles[0].x === here.x && res.tiles[0].y === here.y) wps.shift();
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
      const e = this.byId.get(mem.id);
      if (!e?.mover) continue;
      const m = e.mover;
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

  // ---- stuck recovery ----

  /**
   * Re-plans units that stopped making progress against terrain (STUCK_TICKS) or lost line of
   * sight to their next waypoint (LOS_TICKS), e.g. after separation pushed them off their line.
   * Thresholds double per re-plan that did not get the unit past a waypoint; after MAX_FAILS
   * such re-plans, or MAX_REPATHS without reaching a new best distance to the goal, the unit
   * gives up its goal (and moves on to a queued order). A unit held back by other units within
   * JAM_RADIUS of its goal for JAM_TICKS also stops: close enough, the crowd is in the way.
   */
  private checkStuck(): void {
    for (const e of this.list) {
      const m = e.mover;
      if (!m || m.pathPending || m.waypoints.length === 0 || !m.goal) continue;
      const t = m.track;
      const wp = m.waypoints[0];
      const d = Math.hypot(wp.x - e.x, wp.y - e.y);
      if (t.wp !== wp) {
        if (t.wp !== null) {
          t.advanced = true;
          t.fails = 0;
        }
        t.wp = wp;
        t.best = d;
        t.still = 0;
        t.jam = 0;
        t.noLos = 0;
        t.losTile = -1;
      } else if (d < t.best - PROGRESS_EPS) {
        t.best = d;
        t.still = 0;
        t.jam = 0;
      } else if (m.blocked) {
        t.still++;
      } else {
        t.jam++;
      }
      const gd = Math.hypot(m.goal.x - e.x, m.goal.y - e.y);
      if (gd < t.goalBest - GOAL_GAIN) {
        t.goalBest = gd;
        t.repaths = 0;
      }

      const here = tileOf(e);
      const ti = this.map.idx(here.x, here.y);
      if (t.losTile !== ti) {
        t.losTile = ti;
        t.losOk = lineOfSight(this.map, m.moveClass, here, tileOf(wp));
      }
      t.noLos = t.losOk ? 0 : t.noLos + 1;

      if (t.jam >= JAM_TICKS && gd <= JAM_RADIUS) this.giveUp(e);
      else if (t.still >= STUCK_TICKS << t.fails || t.noLos >= LOS_TICKS << t.fails) this.unstick(e);
    }
  }

  /** Stops the unit where it is and moves on to any queued order. */
  private giveUp(e: Entity): void {
    const m = e.mover as Mover;
    m.waypoints = [];
    m.goal = null;
    this.arrive(e);
  }

  private unstick(e: Entity): void {
    const m = e.mover as Mover;
    const t = m.track;
    if (!t.advanced) t.fails++;
    if (t.fails >= MAX_FAILS || t.repaths >= MAX_REPATHS) {
      this.giveUp(e);
      return;
    }
    const goal = tileOf(m.goal as Point);
    t.repaths++;
    t.advanced = false;
    t.wp = null;
    t.still = 0;
    t.noLos = 0;
    t.losTile = -1;
    this.requestIndividual(e, goal, true);
  }
}

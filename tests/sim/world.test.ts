import { describe, it, expect } from 'vitest';
import { SIM, UNITS } from '../../src/data';
import { TileMap, Terrain } from '../../src/sim/map/tilemap';
import { World } from '../../src/sim/world';
import type { Entity } from '../../src/sim/world';
import { worldOn } from './helpers';

function scripted(seed: number, targetX: number): World {
  const w = new World(seed);
  const s = w.starts[0];
  const ids: number[] = [];
  for (let i = 0; i < 6; i++) ids.push(w.spawnUnit('rome_militia', 0, s.x + 0.5 + (i % 3), s.y + 0.5 + Math.floor(i / 3)).id);
  const scout = w.spawnUnit('rome_scout', 0, s.x + 3.5, s.y - 2.5).id;
  w.issue({ kind: 'move', ids, x: targetX, y: s.y + 10 });
  for (let t = 0; t < 200; t++) {
    if (t === 40) w.issue({ kind: 'move', ids: [scout], x: s.x - 5, y: s.y + 4 });
    if (t === 90) w.issue({ kind: 'move', ids: ids.slice(0, 3), x: s.x, y: s.y, queued: true });
    w.step();
  }
  return w;
}

describe('World', () => {
  it('spawning assigns increasing ids and unit stats from data', () => {
    const w = worldOn(new TileMap(16, 16));
    const a = w.spawnUnit('rome_worker', 0, 2.5, 2.5);
    const b = w.spawnUnit('rome_scout', 1, 4.5, 4.5);
    const c = w.spawnUnit('rome_archer', 0, 6.5, 6.5);
    expect(a.id).toBeLessThan(b.id);
    expect(b.id).toBeLessThan(c.id);
    expect(b.radius).toBe(UNITS.rome_scout.radius);
    expect(b.mover?.speed).toBe(UNITS.rome_scout.speed);
    expect(b.mover?.moveClass).toBe('land');
    expect(w.entities.get(c.id)).toBe(c);
  });

  it('hash is deterministic for the same seed and commands, and differs when a command differs', () => {
    const h1 = scripted(42, 30).hash();
    const h2 = scripted(42, 30).hash();
    const h3 = scripted(42, 31).hash();
    expect(h1).toBe(h2);
    expect(h1).not.toBe(h3);
  });

  it('50 move commands in one tick for the same 10 ids leave at most 10 pending path requests', () => {
    // a long wall forces expensive searches that cannot all finish in one tick
    const m = new TileMap(128, 128);
    for (let y = 0; y < 127; y++) m.set(64, y, Terrain.Deep);
    const w = worldOn(m);
    const ids: number[] = [];
    for (let i = 0; i < 10; i++) ids.push(w.spawnUnit('rome_militia', 0, 10.5, 5.5 + i * 10).id);
    for (let k = 0; k < 50; k++) w.issue({ kind: 'move', ids, x: 120, y: 5 + k });
    w.step();
    expect(w.pendingPathRequests).toBeGreaterThan(0);
    expect(w.pendingPathRequests).toBeLessThanOrEqual(10);
    expect(w.pathQueueLength).toBeLessThanOrEqual(10);
    expect(w.lastTickExpanded).toBeLessThanOrEqual(SIM.pathBudget);
    for (let t = 0; t < 400 && w.pendingPathRequests > 0; t++) {
      w.step();
      expect(w.lastTickExpanded).toBeLessThanOrEqual(SIM.pathBudget);
    }
    expect(w.pendingPathRequests).toBe(0);
    for (const id of ids) expect(w.entities.get(id)!.mover!.pathPending).toBe(false);
  });

  it('superseded requests spend no expansions', () => {
    const m = new TileMap(128, 128);
    for (let y = 0; y < 127; y++) m.set(64, y, Terrain.Deep);
    const w = worldOn(m);
    const e = w.spawnUnit('rome_militia', 0, 10.5, 5.5);
    // an expensive search across the wall, immediately replaced by a trivial one
    w.issue({ kind: 'move', ids: [e.id], x: 120, y: 5 });
    w.issue({ kind: 'move', ids: [e.id], x: 12, y: 5 });
    w.step();
    expect(w.pathQueueLength).toBe(0);
    expect(w.lastTickExpanded).toBeLessThan(10);
    expect(e.mover!.goal).toEqual({ x: 12.5, y: 5.5 });
  });

  it('re-ordering or stopping members of a pending group drops them from the group request', () => {
    const m = new TileMap(128, 128);
    for (let y = 0; y < 127; y++) m.set(64, y, Terrain.Deep);
    const w = worldOn(m);
    const units: Entity[] = [];
    for (let i = 0; i < 10; i++) units.push(w.spawnUnit('rome_militia', 0, 10.5 + (i % 5), 5.5 + Math.floor(i / 5)));
    const [a, b, ...rest] = units;
    w.issue({ kind: 'move', ids: units.map((u) => u.id), x: 120, y: 5 });
    w.step();
    // the group search spans several ticks
    expect(w.pathQueueLength).toBe(1);
    for (const u of units) expect(u.mover!.pathPending).toBe(true);

    w.issue({ kind: 'move', ids: [a.id], x: 20, y: 40 });
    w.issue({ kind: 'stop', ids: [b.id] });
    w.step();
    // live requests: the group (8 members left) and A's own request, still queued behind it
    expect(w.pathQueueLength).toBe(2);
    expect(rest[0].mover!.pathPending).toBe(true);
    expect(b.mover!.pathPending).toBe(false);
    const bx = b.x;
    const by = b.y;

    for (let t = 0; t < 4000 && rest.some((u) => u.mover!.goal !== null || u.mover!.pathPending); t++) {
      w.step();
      expect(w.lastTickExpanded).toBeLessThanOrEqual(SIM.pathBudget);
    }
    expect(Math.hypot(a.x - 20.5, a.y - 40.5)).toBeLessThan(0.2);
    expect([b.x, b.y]).toEqual([bx, by]);
    expect(b.mover!.waypoints).toEqual([]);
    expect(b.mover!.goal).toBeNull();
    for (const u of rest) {
      expect(u.mover!.goal).toBeNull();
      expect(Math.hypot(u.x - 120.5, u.y - 5.5)).toBeLessThan(3);
    }
  });

  it('a unit waiting on a pending path stays still', () => {
    const m = new TileMap(128, 128);
    for (let y = 0; y < 127; y++) m.set(64, y, Terrain.Deep);
    const w = worldOn(m);
    const ids: number[] = [];
    for (let i = 0; i < 10; i++) ids.push(w.spawnUnit('rome_militia', 0, 10.5, 5.5 + i * 12).id);
    w.issue({ kind: 'move', ids, x: 120, y: 5 });
    w.step();
    const waiting = ids.map((id) => w.entities.get(id)!).filter((e) => e.mover!.pathPending);
    expect(waiting.length).toBeGreaterThan(0);
    for (const e of waiting) expect([e.x, e.y]).toEqual([e.prevX, e.prevY]);
  });

  it('stop clears waypoints and the unit stays put', () => {
    const w = worldOn(new TileMap(64, 64));
    const e = w.spawnUnit('rome_militia', 0, 5.5, 5.5);
    w.issue({ kind: 'move', ids: [e.id], x: 40, y: 40 });
    for (let t = 0; t < 10; t++) w.step();
    expect(e.mover!.waypoints.length).toBeGreaterThan(0);
    w.issue({ kind: 'stop', ids: [e.id] });
    w.step();
    expect(e.mover!.waypoints).toEqual([]);
    expect(e.mover!.goal).toBeNull();
    expect(e.mover!.pathPending).toBe(false);
    const { x, y } = e;
    for (let t = 0; t < 10; t++) w.step();
    expect([e.x, e.y]).toEqual([x, y]);
  });

  it('a queued move is processed after the current goal', () => {
    const w = worldOn(new TileMap(64, 64));
    const e = w.spawnUnit('rome_scout', 0, 5.5, 5.5);
    w.issue({ kind: 'move', ids: [e.id], x: 15, y: 5 });
    w.issue({ kind: 'move', ids: [e.id], x: 15, y: 15, queued: true });
    let sawFirst = false;
    for (let t = 0; t < 200; t++) {
      w.step();
      if (Math.hypot(e.x - 15.5, e.y - 5.5) < 0.2) sawFirst = true;
    }
    expect(sawFirst).toBe(true);
    expect(Math.hypot(e.x - 15.5, e.y - 15.5)).toBeLessThan(0.2);
    expect(e.mover!.goal).toBeNull();
  });

  it('queued orders form a FIFO: a group queued to A then B visits A, then ends at B', () => {
    const w = worldOn(new TileMap(64, 64));
    const units: Entity[] = [];
    for (let i = 0; i < 9; i++) units.push(w.spawnUnit('rome_militia', 0, 5.5 + (i % 3), 5.5 + Math.floor(i / 3)));
    const ids = units.map((u) => u.id);
    w.issue({ kind: 'move', ids, x: 20, y: 6 });
    w.issue({ kind: 'move', ids, x: 20, y: 40, queued: true });
    w.issue({ kind: 'move', ids, x: 45, y: 40, queued: true });
    const sawA = new Set<number>();
    const idle = () => units.every((u) => !u.mover!.pathPending && u.mover!.goal === null);
    let t = 0;
    for (; t < 3000 && (t === 0 || !idle()); t++) {
      w.step();
      for (const u of units) if (Math.hypot(u.x - 20.5, u.y - 40.5) < 3) sawA.add(u.id);
    }
    expect(idle()).toBe(true);
    expect(sawA.size).toBe(units.length);
    for (const u of units) expect(Math.hypot(u.x - 45.5, u.y - 40.5)).toBeLessThan(3);
  });

  it('a 27-unit queued order arrives in formation: each unit reaches its own slot, none stacked', () => {
    const w = worldOn(new TileMap(64, 64));
    const units: Entity[] = [];
    for (let i = 0; i < 27; i++) units.push(w.spawnUnit('rome_militia', 0, 5.5 + (i % 9), 5.5 + Math.floor(i / 9)));
    const ids = units.map((u) => u.id);
    w.issue({ kind: 'move', ids, x: 15, y: 20 });
    w.issue({ kind: 'move', ids, x: 40, y: 40, queued: true });
    const goal = new Map<number, { x: number; y: number }>();
    const reached = new Map<number, string>();
    const idle = () => units.every((u) => !u.mover!.pathPending && u.mover!.goal === null);
    let t = 0;
    for (; t < 2000 && (t === 0 || !idle()); t++) {
      w.step();
      for (const u of units) {
        const g = u.mover!.goal;
        if (g) goal.set(u.id, g);
        else if (!u.mover!.pathPending && goal.has(u.id) && !reached.has(u.id)) {
          const last = goal.get(u.id)!;
          // arrived at a slot of the queued order (separation may already have nudged it)
          if (Math.hypot(u.x - last.x, u.y - last.y) <= 0.4 && Math.hypot(last.x - 40.5, last.y - 40.5) < 5) {
            reached.set(u.id, `${last.x},${last.y}`);
          }
        }
      }
    }
    expect(idle()).toBe(true);
    expect(reached.size).toBe(units.length);
    expect(new Set(reached.values()).size).toBe(units.length);
    let minDist = Infinity;
    for (let i = 0; i < units.length; i++)
      for (let j = i + 1; j < units.length; j++) minDist = Math.min(minDist, Math.hypot(units[i].x - units[j].x, units[i].y - units[j].y));
    expect(minDist).toBeGreaterThan(0.45);
  });

  it('a queued order for an idle unit starts at once', () => {
    const w = worldOn(new TileMap(32, 32));
    const e = w.spawnUnit('rome_militia', 0, 5.5, 5.5);
    w.issue({ kind: 'move', ids: [e.id], x: 10, y: 5, queued: true });
    w.step();
    expect(e.mover!.goal).toEqual({ x: 10.5, y: 5.5 });
  });

  it('remove() drops a unit with a pending path request: no throw, gone from entities and hash', () => {
    const m = new TileMap(128, 128);
    for (let y = 0; y < 127; y++) m.set(64, y, Terrain.Deep);
    const w = worldOn(m);
    const group: Entity[] = [];
    for (let i = 0; i < 6; i++) group.push(w.spawnUnit('rome_militia', 0, 10.5 + i, 5.5));
    const solo = w.spawnUnit('rome_scout', 0, 10.5, 60.5);
    w.issue({ kind: 'move', ids: group.map((u) => u.id), x: 120, y: 5 });
    w.issue({ kind: 'move', ids: [solo.id], x: 120, y: 60 });
    w.step();
    expect(group[0].mover!.pathPending).toBe(true);
    expect(solo.mover!.pathPending).toBe(true);
    const gone = group[0];
    w.remove(gone.id);
    w.remove(solo.id);
    w.remove(9999); // unknown ids are ignored
    expect(w.entities.has(gone.id)).toBe(false);
    expect(w.entities.has(solo.id)).toBe(false);
    for (let t = 0; t < 2000 && (t === 0 || w.pathQueueLength > 0); t++) w.step();
    expect(w.pathQueueLength).toBe(0);
    for (const u of group.slice(1)) expect(u.mover!.pathPending).toBe(false);
    // removed units no longer move or contribute to the hash
    const h = w.hash();
    const { x, y } = gone;
    gone.x += 5;
    solo.y += 5;
    expect(w.hash()).toBe(h);
    gone.x = x;
    w.step();
    expect([gone.x, gone.y]).toEqual([x, y]);
  });

  it('prevX/prevY hold the position at the start of the tick', () => {
    const w = worldOn(new TileMap(32, 32));
    const e = w.spawnUnit('rome_militia', 0, 5.5, 5.5);
    w.issue({ kind: 'move', ids: [e.id], x: 20, y: 5 });
    w.step();
    const before = e.x;
    w.step();
    expect(e.prevX).toBe(before);
    expect(e.x).toBeGreaterThan(before);
    expect(w.tick).toBe(2);
  });
});

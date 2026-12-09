import { describe, it, expect } from 'vitest';
import { TileMap } from '../../src/sim/map/tilemap';
import { worldOn } from '../sim/helpers';
import { ControlGroups, Selection, boxSelect, pickAt, sameTypeInRect } from '../../src/input/selection';

function setup() {
  const w = worldOn(new TileMap(32, 32));
  const a = w.spawnUnit('rome_militia', 0, 5.5, 5.5);
  const b = w.spawnUnit('rome_militia', 0, 8.5, 6.5);
  const c = w.spawnUnit('rome_archer', 0, 7.5, 9.5);
  const enemy = w.spawnUnit('rome_militia', 1, 6.5, 6.5);
  return { w, a, b, c, enemy };
}

describe('boxSelect', () => {
  it('is independent of corner order', () => {
    const { w } = setup();
    expect(boxSelect(w, 4, 4, 10, 10, 0).sort()).toEqual(boxSelect(w, 10, 10, 4, 4, 0).sort());
    expect(boxSelect(w, 10, 4, 4, 10, 0).sort()).toEqual(boxSelect(w, 4, 10, 10, 4, 0).sort());
  });
  it('ignores enemy units', () => {
    const { w, a, b, c, enemy } = setup();
    const ids = boxSelect(w, 4, 4, 10, 10, 0);
    expect(ids.sort()).toEqual([a.id, b.id, c.id].sort());
    expect(ids).not.toContain(enemy.id);
  });
  it('clamps a box that overshoots the map', () => {
    const { w, a, b, c } = setup();
    expect(boxSelect(w, -50, -50, 500, 500, 0).sort()).toEqual([a.id, b.id, c.id].sort());
  });
});

describe('pickAt / sameTypeInRect', () => {
  it('returns null on empty ground and the closest unit under the point', () => {
    const { w, a, enemy } = setup();
    expect(pickAt(w, 20, 20, null)).toBeNull();
    expect(pickAt(w, 5.6, 5.5, null)?.id).toBe(a.id);
    expect(pickAt(w, 6.5, 6.5, 0)).toBeNull();
    expect(pickAt(w, 6.5, 6.5, null)?.id).toBe(enemy.id);
  });
  it('selects only own units of the type inside the rect', () => {
    const { w, a, b } = setup();
    expect(sameTypeInRect(w, 'rome_militia', 0, { x0: 0, y0: 0, x1: 32, y1: 32 }).sort()).toEqual([a.id, b.id].sort());
    expect(sameTypeInRect(w, 'rome_militia', 0, { x0: 0, y0: 0, x1: 7, y1: 7 })).toEqual([a.id]);
  });
});

describe('Selection', () => {
  it('toggle adds then removes', () => {
    const s = new Selection();
    s.toggle(3);
    expect([...s.ids]).toEqual([3]);
    s.toggle(3);
    expect(s.ids.size).toBe(0);
  });
  it('set replaces, add merges, and the wrapped set is shared', () => {
    const shared = new Set<number>();
    const s = new Selection(shared);
    s.set([1, 2]);
    s.add([2, 3]);
    expect([...shared].sort()).toEqual([1, 2, 3]);
    s.set([9]);
    expect([...shared]).toEqual([9]);
  });
  it('prune drops dead ids', () => {
    const { w, a, b } = setup();
    const s = new Selection();
    s.set([a.id, b.id]);
    w.entities.delete(a.id);
    s.prune(w);
    expect([...s.ids]).toEqual([b.id]);
  });
});

describe('ControlGroups', () => {
  it('recall omits units removed from the world', () => {
    const { w, a, b } = setup();
    const g = new ControlGroups(w);
    g.assign(1, [a.id, b.id]);
    w.entities.delete(a.id);
    expect(g.recall(1)).toEqual([b.id]);
  });
  it('assign with an empty list clears the group, and unassigned groups recall empty', () => {
    const { w, a } = setup();
    const g = new ControlGroups(w);
    g.assign(3, [a.id]);
    g.assign(3, []);
    expect(g.recall(3)).toEqual([]);
    expect(g.recall(4)).toEqual([]);
  });
  it('copies the assigned ids', () => {
    const { w, a, b } = setup();
    const g = new ControlGroups(w);
    const ids = [a.id];
    g.assign(2, ids);
    ids.push(b.id);
    expect(g.recall(2)).toEqual([a.id]);
  });
});

import { describe, expect, it } from 'vitest';
import { World } from '../../src/sim/world';
import { UNITS } from '../../src/data';
import { applySpeedKey, groupSelection, isPlainKeypress, unitTile } from '../../src/ui/hud';

const start = { speed: 1, resume: 1 };

describe('applySpeedKey', () => {
  it('steps up through 1, 1.5, 2 and clamps', () => {
    let s = applySpeedKey(start, '+');
    expect(s.speed).toBe(1.5);
    s = applySpeedKey(s, '=');
    expect(s.speed).toBe(2);
    expect(applySpeedKey(s, '+').speed).toBe(2);
  });

  it('steps down and clamps at 1', () => {
    expect(applySpeedKey({ speed: 2, resume: 2 }, '-').speed).toBe(1.5);
    expect(applySpeedKey(start, '-').speed).toBe(1);
  });

  it('P pauses and restores the previous speed', () => {
    const paused = applySpeedKey({ speed: 1.5, resume: 1.5 }, 'p');
    expect(paused.speed).toBe(0);
    expect(applySpeedKey(paused, 'P').speed).toBe(1.5);
  });

  it('changing speed while paused stays paused but updates the resume speed', () => {
    const paused = applySpeedKey(start, 'p');
    const up = applySpeedKey(paused, '+');
    expect(up.speed).toBe(0);
    expect(applySpeedKey(up, 'p').speed).toBe(1.5);
  });

  it('ignores other keys', () => {
    expect(applySpeedKey(start, 'a')).toBe(start);
  });
});

describe('groupSelection', () => {
  it('groups by type, largest first, and skips missing ids', () => {
    const w = new World(1);
    const x = w.starts[0].x + 0.5;
    const y = w.starts[0].y + 0.5;
    const a = [w.spawnUnit('rome_spear', 0, x, y), w.spawnUnit('rome_spear', 0, x, y), w.spawnUnit('rome_spear', 0, x, y)];
    const b = w.spawnUnit('rome_archer', 0, x, y);
    const groups = groupSelection(w, [b.id, ...a.map((e) => e.id), 99999]);
    expect(groups).toEqual([
      { type: 'rome_spear', count: 3 },
      { type: 'rome_archer', count: 1 },
    ]);
  });
});

describe('isPlainKeypress', () => {
  const ev = { ctrlKey: false, metaKey: false, repeat: false };
  it('accepts a plain key press', () => {
    expect(isPlainKeypress(ev)).toBe(true);
  });
  it('rejects Ctrl/Cmd chords (browser zoom, print) and auto-repeat', () => {
    expect(isPlainKeypress({ ...ev, ctrlKey: true })).toBe(false);
    expect(isPlainKeypress({ ...ev, metaKey: true })).toBe(false);
    expect(isPlainKeypress({ ...ev, repeat: true })).toBe(false);
  });
});

describe('unitTile', () => {
  it('uses the unit display name as tooltip, not the icon id', () => {
    const html = unitTile(UNITS.rome_worker);
    expect(html).toContain(`title="${UNITS.rome_worker.name}"`);
    expect(html).not.toContain(`title="${UNITS.rome_worker.icon}"`);
  });
});

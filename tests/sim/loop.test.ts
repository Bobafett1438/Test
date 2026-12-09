import { describe, it, expect } from 'vitest';
import { FixedStepper } from '../../src/sim/loop';

function run(s: FixedStepper, ms: number): { calls: number; alpha: number } {
  let calls = 0;
  const alpha = s.advance(ms, () => calls++);
  return { calls, alpha };
}

describe('FixedStepper', () => {
  it('steps once per stepMs', () => {
    expect(run(new FixedStepper(50, 5), 50).calls).toBe(1);
  });

  it('caps steps per frame and drops the backlog', () => {
    const s = new FixedStepper(50, 5);
    expect(run(s, 1000).calls).toBe(5);
    expect(run(s, 0).calls).toBe(0);
  });

  it('returns the interpolation alpha', () => {
    expect(run(new FixedStepper(50, 5), 25).alpha).toBeCloseTo(0.5);
  });

  it('does not step when paused', () => {
    const s = new FixedStepper(50, 5);
    s.speed = 0;
    expect(run(s, 500).calls).toBe(0);
  });

  it('steps twice as often at speed 2', () => {
    const s = new FixedStepper(50, 5);
    s.speed = 2;
    expect(run(s, 50).calls).toBe(2);
  });

  it('accumulates remainders across frames', () => {
    const s = new FixedStepper(50, 5);
    expect(run(s, 30).calls).toBe(0);
    const r = run(s, 30);
    expect(r.calls).toBe(1);
    expect(r.alpha).toBeCloseTo(0.2);
  });
});

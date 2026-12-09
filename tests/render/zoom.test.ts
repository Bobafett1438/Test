import { describe, it, expect } from 'vitest';
import { ZOOM_STEP, wheelZoomFactor } from '../../src/render/zoom';

describe('wheelZoomFactor', () => {
  it('one mouse-wheel notch (deltaY 100) is one zoom step; up zooms in', () => {
    expect(wheelZoomFactor(-100)).toBeCloseTo(ZOOM_STEP, 9);
    expect(wheelZoomFactor(100)).toBeCloseTo(1 / ZOOM_STEP, 9);
  });

  it('small trackpad deltas zoom proportionally less', () => {
    const f = wheelZoomFactor(-4);
    expect(f).toBeGreaterThan(1);
    expect(f).toBeLessThan(1.01);
    expect(wheelZoomFactor(0)).toBe(1);
  });

  it('a whole trackpad flick (many small events) stays well below 0.5x -> 2x', () => {
    let z = 1;
    for (let i = 0; i < 40; i++) z *= wheelZoomFactor(-3);
    expect(z).toBeLessThan(1.25);
  });

  it('a huge single event is clamped to one step', () => {
    expect(wheelZoomFactor(-5000)).toBeCloseTo(ZOOM_STEP, 9);
    expect(wheelZoomFactor(5000)).toBeCloseTo(1 / ZOOM_STEP, 9);
  });

  it('line-mode deltas (deltaMode 1, e.g. Firefox) are scaled to pixels', () => {
    expect(wheelZoomFactor(-3, 1)).toBeCloseTo(ZOOM_STEP, 9);
  });
});

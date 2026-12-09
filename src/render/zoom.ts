/** Zoom factor for one mouse-wheel notch (deltaY 100 px). */
export const ZOOM_STEP = 1.15;
/** Pixels per line for wheel events reported in lines (deltaMode 1, e.g. Firefox). */
const LINE_PX = 100 / 3;
/** Pixels per page for wheel events reported in pages (deltaMode 2). */
const PAGE_PX = 800;
const PER_PX = Math.log(ZOOM_STEP) / 100;

/**
 * Zoom factor for one wheel event, proportional to its size: exp(-deltaY * k), so a trackpad's
 * stream of small deltas zooms smoothly instead of a full step per event. Clamped to one step
 * per event either way. Negative deltaY (wheel up / pinch out) zooms in.
 */
export function wheelZoomFactor(deltaY: number, deltaMode = 0): number {
  const px = deltaY * (deltaMode === 1 ? LINE_PX : deltaMode === 2 ? PAGE_PX : 1);
  const f = Math.exp(-px * PER_PX);
  return Math.min(ZOOM_STEP, Math.max(1 / ZOOM_STEP, f));
}

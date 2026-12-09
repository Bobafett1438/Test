import { expect, test } from '@playwright/test';
import type { Page } from '@playwright/test';

/** True when WebGL is backed by a software rasterizer (no GPU), where 60 fps is not attainable. */
async function isSoftwareGl(page: Page): Promise<boolean> {
  return page.evaluate(() => {
    const gl = document.createElement('canvas').getContext('webgl');
    if (!gl) return true;
    const ext = gl.getExtension('WEBGL_debug_renderer_info');
    const renderer = ext ? String(gl.getParameter(ext.UNMASKED_RENDERER_WEBGL)) : '';
    return /SwiftShader|llvmpipe|Software/i.test(renderer);
  });
}

async function openGame(page: Page, url: string): Promise<string[]> {
  const errors: string[] = [];
  page.on('console', (m) => {
    if (m.type() === 'error') errors.push(m.text());
  });
  page.on('pageerror', (e) => errors.push(String(e)));
  await page.goto(url);
  await expect(page.locator('#hud')).toBeVisible();
  await expect(page.locator('#game canvas')).toBeVisible();
  return errors;
}

test('boots with HUD and canvas, no console errors', async ({ page }) => {
  const errors = await openGame(page, '/');
  await page.waitForTimeout(1000);
  expect(errors).toEqual([]);
  await expect(page.locator('#hud .res')).toHaveCount(5);
});

test('stress scene stays smooth and error-free', async ({ page }) => {
  const errors = await openGame(page, '/?stress=1');
  await page.waitForTimeout(3000);
  const fps = await page.evaluate(() => (window as unknown as { __fps: number }).__fps);
  const software = await isSoftwareGl(page);
  const floor = software ? 25 : 50;
  console.log(`fps=${fps.toFixed(1)} softwareGL=${software} floor=${floor}`);
  expect(fps).toBeGreaterThanOrEqual(floor);
  expect(errors).toEqual([]);
});

test('selection panel and speed hotkeys', async ({ page }) => {
  await openGame(page, '/');
  await expect(page.locator('#hud .speed')).toContainText('1×');
  await page.keyboard.press('+');
  await expect(page.locator('#hud .speed')).toContainText('1.5×');
  await page.keyboard.press('-');
  await page.keyboard.press('-');
  await expect(page.locator('#hud .speed')).toContainText('1×');
  await page.keyboard.press('p');
  await expect(page.locator('#hud .speed')).toContainText('Paused');
  await page.keyboard.press('p');
  await expect(page.locator('#hud .speed')).toContainText('1×');

  // box-select the starting units; the map is not blocked by the overlay
  const vp = page.viewportSize()!;
  await page.mouse.move(vp.width * 0.2, vp.height * 0.15);
  await page.mouse.down();
  await page.mouse.move(vp.width * 0.8, vp.height * 0.8, { steps: 8 });
  await page.mouse.up();
  await expect(page.locator('#hud .sel-count')).toContainText(/\d+/);
  await expect(page.locator('#hud .tile').first()).toBeVisible();
});

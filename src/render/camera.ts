import Phaser from 'phaser';
import { SIM } from '../data';
import { wheelZoomFactor } from './zoom';

export const MIN_ZOOM = 0.5;
export const MAX_ZOOM = 2;
/** Pan speed in screen px per second (independent of zoom). */
const PAN_SPEED = 900;
const EDGE_PX = 8;

export type SelectionCenter = () => { x: number; y: number } | null;

/** Camera controls: arrows/WASD pan, edge scroll (F9 toggles), middle-drag pan, wheel zoom to cursor, Space to center. */
export class CameraController {
  /** Task 7 replaces this; returns the center (tile units) of the current selection, or null. */
  getSelectionCenter: SelectionCenter = () => null;
  edgeScroll = true;

  private readonly cam: Phaser.Cameras.Scene2D.Camera;
  private readonly keys: Record<'up' | 'down' | 'left' | 'right' | 'w' | 'a' | 's' | 'd' | 'space' | 'f9', Phaser.Input.Keyboard.Key>;
  /** False until the mouse has actually been over the canvas (activePointer starts at 0,0). */
  private pointerInside = false;

  constructor(private readonly scene: Phaser.Scene) {
    this.cam = scene.cameras.main;
    const world = SIM.mapSize * SIM.tileSize;
    this.cam.setBounds(0, 0, world, world);
    this.cam.setZoom(1);

    const kb = scene.input.keyboard;
    if (!kb) throw new Error('keyboard input unavailable');
    const K = Phaser.Input.Keyboard.KeyCodes;
    this.keys = {
      up: kb.addKey(K.UP),
      down: kb.addKey(K.DOWN),
      left: kb.addKey(K.LEFT),
      right: kb.addKey(K.RIGHT),
      w: kb.addKey(K.W),
      a: kb.addKey(K.A),
      s: kb.addKey(K.S),
      d: kb.addKey(K.D),
      space: kb.addKey(K.SPACE),
      f9: kb.addKey(K.F9),
    };
    // Space and F9 have browser defaults (page scroll, devtools-ish); keep them for the game
    kb.addCapture([K.SPACE, K.UP, K.DOWN, K.LEFT, K.RIGHT, K.F9]);

    this.keys.space.on('down', () => {
      const c = this.getSelectionCenter();
      if (c) this.centerOn(c.x, c.y);
    });
    this.keys.f9.on('down', () => {
      this.edgeScroll = !this.edgeScroll;
    });

    scene.input.on('wheel', (p: Phaser.Input.Pointer, _o: unknown, _dx: number, dy: number) => {
      const mode = p.event instanceof WheelEvent ? p.event.deltaMode : 0;
      this.zoomAt(p.x, p.y, wheelZoomFactor(dy, mode));
    });
    scene.input.on('pointermove', (p: Phaser.Input.Pointer) => {
      this.pointerInside = true;
      if (!p.middleButtonDown()) return;
      this.cam.scrollX -= (p.x - p.prevPosition.x) / this.cam.zoom;
      this.cam.scrollY -= (p.y - p.prevPosition.y) / this.cam.zoom;
    });
    scene.input.on('gameout', () => (this.pointerInside = false));
    scene.input.on('gameover', () => (this.pointerInside = true));
  }

  /** Centers the view on a point given in tile units (entity-center convention, as `Entity.x/y`). */
  centerOn(tileX: number, tileY: number): void {
    this.cam.centerOn(tileX * SIM.tileSize, tileY * SIM.tileSize);
  }

  /** Zooms by `factor` keeping the world point under screen (sx, sy) fixed. */
  zoomAt(sx: number, sy: number, factor: number): void {
    const cam = this.cam;
    const z0 = cam.zoom;
    const z1 = Phaser.Math.Clamp(z0 * factor, MIN_ZOOM, MAX_ZOOM);
    if (z1 === z0) return;
    // camera zooms about its center: world = scroll + w/2 + (screen - w/2) / zoom
    const hw = cam.width / 2;
    const hh = cam.height / 2;
    const wx = cam.scrollX + hw + (sx - hw) / z0;
    const wy = cam.scrollY + hh + (sy - hh) / z0;
    cam.setZoom(z1);
    cam.setScroll(wx - hw - (sx - hw) / z1, wy - hh - (sy - hh) / z1);
  }

  update(deltaMs: number): void {
    const k = this.keys;
    let dx = 0;
    let dy = 0;
    if (k.left.isDown || k.a.isDown) dx -= 1;
    if (k.right.isDown || k.d.isDown) dx += 1;
    if (k.up.isDown || k.w.isDown) dy -= 1;
    if (k.down.isDown || k.s.isDown) dy += 1;

    const p = this.scene.input.activePointer;
    if (this.edgeScroll && this.pointerInside) {
      if (p.x <= EDGE_PX) dx -= 1;
      else if (p.x >= this.cam.width - EDGE_PX) dx += 1;
      if (p.y <= EDGE_PX) dy -= 1;
      else if (p.y >= this.cam.height - EDGE_PX) dy += 1;
    }
    if (dx === 0 && dy === 0) return;
    const len = Math.hypot(dx, dy);
    const step = (PAN_SPEED * deltaMs) / 1000 / this.cam.zoom;
    this.cam.scrollX += (dx / len) * step;
    this.cam.scrollY += (dy / len) * step;
  }
}

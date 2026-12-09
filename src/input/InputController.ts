import Phaser from 'phaser';
import { SIM } from '../data';
import type { GameScene } from '../render/GameScene';
import { ControlGroups, Selection, boxSelect, pickAt, sameTypeInRect } from './selection';
import type { GroupNumber } from './selection';

/** The local player's owner id. */
const PLAYER = 0;
/** A left-drag longer than this (screen px) is a box, not a click. */
const DRAG_PX = 6;
const DOUBLE_CLICK_MS = 300;
const DOUBLE_TAP_MS = 300;
const MARKER_MS = 400;
/** Extra pick radius (tiles) so small units are easy to click. */
const PICK_PAD = 0.2;

interface Marker {
  x: number;
  y: number;
  t0: number;
}

/** Left button: select / box / double-click same type. Right button: move orders. Digits: control groups. */
export class InputController {
  readonly selection: Selection;
  readonly groups: ControlGroups;

  private readonly gfx: Phaser.GameObjects.Graphics;
  private readonly markers: Marker[] = [];
  private down: { sx: number; sy: number; wx: number; wy: number } | null = null;
  private dragging = false;
  private lastClick: { time: number; type: string } | null = null;
  private lastTap: { n: number; time: number } | null = null;

  constructor(private readonly scene: GameScene) {
    this.selection = new Selection(scene.selected);
    this.groups = new ControlGroups(scene.world);
    this.gfx = scene.add.graphics().setDepth(1e6);

    scene.input.mouse?.disableContextMenu();
    scene.input.on('pointerdown', (p: Phaser.Input.Pointer) => this.onDown(p));
    scene.input.on('pointermove', (p: Phaser.Input.Pointer) => this.onMove(p));
    scene.input.on('pointerup', (p: Phaser.Input.Pointer) => this.onUp(p));
    scene.input.on('pointerupoutside', (p: Phaser.Input.Pointer) => this.onUp(p));
    scene.input.keyboard?.on('keydown', (ev: KeyboardEvent) => this.onKey(ev));
  }

  /** Per frame: drop dead ids, redraw the drag box and move markers. */
  update(): void {
    this.selection.prune(this.scene.world);
    const g = this.gfx;
    g.clear();
    const zoom = this.scene.cameras.main.zoom;
    if (this.down && this.dragging) {
      const p = this.scene.input.activePointer;
      const w = this.scene.cameras.main.getWorldPoint(p.x, p.y);
      const x = Math.min(this.down.wx, w.x);
      const y = Math.min(this.down.wy, w.y);
      const bw = Math.abs(w.x - this.down.wx);
      const bh = Math.abs(w.y - this.down.wy);
      g.fillStyle(0xffffff, 0.12).fillRect(x, y, bw, bh);
      g.lineStyle(1 / zoom, 0xe8f0ff, 1).strokeRect(x, y, bw, bh);
    }
    const now = this.scene.time.now;
    while (this.markers.length && now - this.markers[0].t0 >= MARKER_MS) this.markers.shift();
    for (const m of this.markers) {
      const k = (now - m.t0) / MARKER_MS;
      const r = 6 + 6 * k;
      g.lineStyle(2 / zoom, 0xffffff, 1 - k).strokeCircle(m.x, m.y, r);
      g.lineStyle(2 / zoom, 0x66ff88, (1 - k) * 0.9).strokeCircle(m.x, m.y, r * 0.5);
    }
  }

  private worldPoint(p: Phaser.Input.Pointer): { x: number; y: number } {
    return this.scene.cameras.main.getWorldPoint(p.x, p.y);
  }

  private onDown(p: Phaser.Input.Pointer): void {
    if (p.rightButtonDown()) {
      this.orderMove(p);
    } else if (p.leftButtonDown()) {
      const w = this.worldPoint(p);
      this.down = { sx: p.x, sy: p.y, wx: w.x, wy: w.y };
      this.dragging = false;
    }
  }

  private onMove(p: Phaser.Input.Pointer): void {
    if (this.down && !this.dragging && p.leftButtonDown() && Math.hypot(p.x - this.down.sx, p.y - this.down.sy) > DRAG_PX) this.dragging = true;
  }

  private onUp(p: Phaser.Input.Pointer): void {
    if (!this.down || !p.leftButtonReleased()) return;
    const start = this.down;
    const wasDrag = this.dragging;
    this.down = null;
    this.dragging = false;
    const shift = p.event.shiftKey;
    const ts = SIM.tileSize;
    const w = this.worldPoint(p);
    if (wasDrag) {
      const ids = boxSelect(this.scene.world, start.wx / ts, start.wy / ts, w.x / ts, w.y / ts, PLAYER);
      if (shift) this.selection.add(ids);
      else this.selection.set(ids);
      this.lastClick = null;
      return;
    }
    this.click(w.x / ts, w.y / ts, shift, this.scene.time.now);
  }

  private click(tx: number, ty: number, shift: boolean, now: number): void {
    const world = this.scene.world;
    const hit = pickAt(world, tx, ty, null, PICK_PAD);
    if (!hit) {
      if (!shift) this.selection.set([]);
      this.lastClick = null;
      return;
    }
    if (hit.owner !== PLAYER) {
      // enemies can be inspected alone, never combined with own units
      this.selection.set([hit.id]);
      this.lastClick = null;
      return;
    }
    const dbl = this.lastClick !== null && this.lastClick.type === hit.type && now - this.lastClick.time <= DOUBLE_CLICK_MS;
    if (dbl) {
      const v = this.scene.cameras.main.worldView;
      const ids = sameTypeInRect(world, hit.type, PLAYER, { x0: v.x / SIM.tileSize, y0: v.y / SIM.tileSize, x1: v.right / SIM.tileSize, y1: v.bottom / SIM.tileSize });
      if (shift) this.selection.add(ids);
      else this.selection.set(ids);
      this.lastClick = null;
      return;
    }
    if (shift) {
      // never mix an inspected enemy into an own-unit selection
      const first = this.selection.ids.values().next().value;
      if (first !== undefined && world.entities.get(first)?.owner !== PLAYER) this.selection.set([hit.id]);
      else this.selection.toggle(hit.id);
    } else this.selection.set([hit.id]);
    this.lastClick = { time: now, type: hit.type };
  }

  private orderMove(p: Phaser.Input.Pointer): void {
    const world = this.scene.world;
    const ids: number[] = [];
    for (const id of this.selection.ids) if (world.entities.get(id)?.owner === PLAYER) ids.push(id);
    if (!ids.length) return;
    const w = this.worldPoint(p);
    world.issue({ kind: 'move', ids, x: w.x / SIM.tileSize, y: w.y / SIM.tileSize, queued: p.event.shiftKey });
    this.markers.push({ x: w.x, y: w.y, t0: this.scene.time.now });
  }

  private onKey(ev: KeyboardEvent): void {
    const m = /^Digit([1-9])$/.exec(ev.code);
    if (!m) return;
    const n = Number(m[1]) as GroupNumber;
    if (ev.ctrlKey || ev.metaKey) {
      ev.preventDefault();
      if (ev.repeat) return;
      const own = [...this.selection.ids].filter((id) => this.scene.world.entities.get(id)?.owner === PLAYER);
      this.groups.assign(n, own);
      return;
    }
    if (ev.repeat) return;
    const ids = this.groups.recall(n);
    if (!ids.length) return;
    this.selection.set(ids);
    const t = ev.timeStamp;
    if (this.lastTap && this.lastTap.n === n && t - this.lastTap.time <= DOUBLE_TAP_MS) {
      const c = this.scene.selectionCenter();
      if (c) this.scene.cameraCtl.centerOn(c.x, c.y);
      this.lastTap = null;
    } else this.lastTap = { n, time: t };
  }
}

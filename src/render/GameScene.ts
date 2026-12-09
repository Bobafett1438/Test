import Phaser from 'phaser';
import { FACTIONS, SIM, UNITS } from '../data';
import { World } from '../sim/world';
import { FixedStepper } from '../sim/loop';
import { generateIcons, iconKey } from './icons';
import { renderTerrain } from './terrain';
import { staleIds } from './sprites';
import { CameraController } from './camera';
import { InputController } from '../input/InputController';
import { Hud, applySpeedKey, isPlainKeypress } from '../ui/hud';

const FACTION_IDS = Object.keys(FACTIONS);
const SEED = 1;
/** Sprite diameter relative to the unit's collision diameter (the disc reads better slightly larger). */
const SPRITE_SCALE = 1.6;

export class GameScene extends Phaser.Scene {
  world!: World;
  /** Selected entity ids; owned and mutated by `controls.selection`. */
  selected = new Set<number>();
  stepper = new FixedStepper(1000 / SIM.tickRate, SIM.maxTicksPerFrame);
  cameraCtl!: CameraController;
  controls!: InputController;

  private sprites = new Map<number, Phaser.GameObjects.Image>();
  private rings!: Phaser.GameObjects.Graphics;
  private hud: Hud | null = null;
  private resumeSpeed = 1;

  constructor() {
    super('game');
  }

  create(): void {
    this.world = new World(SEED);
    generateIcons(this);
    renderTerrain(this, this.world.map);
    this.rings = this.add.graphics().setDepth(1e6 - 1);

    this.spawnTestScene(new URLSearchParams(window.location.search).has('stress'));

    this.cameraCtl = new CameraController(this);
    const start = this.world.starts[0];
    this.cameraCtl.centerOn(start.x + 0.5, start.y + 0.5);
    this.cameraCtl.getSelectionCenter = () => this.selectionCenter();
    this.controls = new InputController(this);

    const hudRoot = document.getElementById('hud');
    if (hudRoot) this.hud = new Hud(hudRoot);
    this.input.keyboard?.on('keydown', (ev: KeyboardEvent) => {
      if (!isPlainKeypress(ev)) return;
      const next = applySpeedKey({ speed: this.stepper.speed, resume: this.resumeSpeed }, ev.key);
      this.stepper.speed = next.speed;
      this.resumeSpeed = next.resume;
    });
  }

  update(_time: number, delta: number): void {
    const alpha = this.stepper.advance(delta, () => this.world.step());
    this.cameraCtl.update(delta);
    this.controls.update();
    this.syncSprites(alpha);
    this.drawRings(alpha);
    const fps = this.game.loop.actualFps;
    (window as unknown as { __fps: number }).__fps = fps;
    this.hud?.update(this.world, this.controls.selection, fps, this.stepper.speed);
  }

  selectionCenter(): { x: number; y: number } | null {
    let sx = 0;
    let sy = 0;
    let n = 0;
    for (const id of this.selected) {
      const e = this.world.entities.get(id);
      if (!e) continue;
      sx += e.x;
      sy += e.y;
      n++;
    }
    return n ? { x: sx / n, y: sy / n } : null;
  }

  private syncSprites(alpha: number): void {
    const ts = SIM.tileSize;
    for (const e of this.world.entities.values()) {
      let s = this.sprites.get(e.id);
      if (!s) {
        const def = UNITS[e.type];
        s = this.add.image(0, 0, iconKey(def.icon, FACTION_IDS[e.owner] ?? FACTION_IDS[0]));
        s.setDisplaySize(e.radius * 2 * ts * SPRITE_SCALE, e.radius * 2 * ts * SPRITE_SCALE);
        this.sprites.set(e.id, s);
      }
      const x = (e.prevX + (e.x - e.prevX) * alpha) * ts;
      const y = (e.prevY + (e.y - e.prevY) * alpha) * ts;
      s.setPosition(x, y).setDepth(y);
    }
    for (const id of staleIds(this.sprites.keys(), this.world.entities)) {
      this.sprites.get(id)?.destroy();
      this.sprites.delete(id);
    }
  }

  private drawRings(alpha: number): void {
    const g = this.rings;
    g.clear();
    const ts = SIM.tileSize;
    for (const id of this.selected) {
      const e = this.world.entities.get(id);
      if (!e) continue;
      const x = (e.prevX + (e.x - e.prevX) * alpha) * ts;
      const y = (e.prevY + (e.y - e.prevY) * alpha) * ts;
      const r = e.radius * ts * SPRITE_SCALE + 2;
      g.lineStyle(4, 0x000000, 0.55).strokeCircle(x, y, r);
      g.lineStyle(2, 0xffffff, 1).strokeCircle(x, y, r);
    }
  }

  /** Free land tiles nearest `near`, closest first, scanned in rings. */
  private freeTiles(near: { x: number; y: number }, count: number, skip = 0): { x: number; y: number }[] {
    const map = this.world.map;
    const cand: { x: number; y: number; d: number }[] = [];
    const R = 24;
    for (let dy = -R; dy <= R; dy++) {
      for (let dx = -R; dx <= R; dx++) {
        const x = near.x + dx;
        const y = near.y + dy;
        if (map.passable('land', x, y)) cand.push({ x, y, d: dx * dx + dy * dy });
      }
    }
    cand.sort((a, b) => a.d - b.d || a.y - b.y || a.x - b.x);
    return cand.slice(skip, skip + count);
  }

  private spawnTestScene(stress: boolean): void {
    const start = this.world.starts[0];
    const roster: [string, number][] = [
      ['rome_worker', 6],
      ['rome_militia', 6],
      ['rome_spear', 6],
      ['rome_archer', 6],
      ['rome_scout', 3],
    ];
    const total = roster.reduce((n, [, c]) => n + c, 0);
    // nearest free tiles to the start (skipping the start tile itself), one unit per tile, types in contiguous bands
    const tiles = this.freeTiles(start, total + (stress ? 200 : 0), 1);
    let i = 0;
    for (const [type, count] of roster) {
      for (let k = 0; k < count; k++, i++) this.world.spawnUnit(type, 0, tiles[i].x + 0.5, tiles[i].y + 0.5);
    }
    if (stress) {
      const ids: number[] = [];
      for (let k = 0; k < 200; k++, i++) ids.push(this.world.spawnUnit('rome_militia', 0, tiles[i].x + 0.5, tiles[i].y + 0.5).id);
      this.world.issue({ kind: 'move', ids, x: start.x + 20, y: start.y + 12 });
    }
  }
}

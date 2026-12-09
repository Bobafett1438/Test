import Phaser from 'phaser';
import { SIM } from '../data';
import { Terrain } from '../sim/map/tilemap';
import type { TileMap } from '../sim/map/tilemap';

/** Deterministic per-tile hash in [0,1); `salt` decorrelates independent uses. */
function hash(x: number, y: number, salt = 0): number {
  let h = Math.imul(x + 0x9e3779b1, 0x85ebca6b) ^ Math.imul(y + 0x7f4a7c15, 0xc2b2ae35) ^ Math.imul(salt + 1, 0x27d4eb2f);
  h ^= h >>> 15;
  h = Math.imul(h, 0x2c1b3c6d);
  h ^= h >>> 12;
  h = Math.imul(h, 0x297a2d39);
  h ^= h >>> 15;
  return (h >>> 0) / 4294967296;
}

/** Scales an 0xRRGGBB color by `f` per channel. */
function shade(color: number, f: number): number {
  const r = Math.min(255, Math.round(((color >> 16) & 0xff) * f));
  const g = Math.min(255, Math.round(((color >> 8) & 0xff) * f));
  const b = Math.min(255, Math.round((color & 0xff) * f));
  return (r << 16) | (g << 8) | b;
}

const GRASS = 0x6a9150;
const FOREST = 0x2e5934;
const SHALLOW = 0x86c0da;
const DEEP = 0x2f6a98;

function rock(g: Phaser.GameObjects.Graphics, cx: number, cy: number, r: number, base: number, light: number): void {
  g.fillStyle(0x000000, 0.22);
  g.fillEllipse(cx + 1, cy + r * 0.7, r * 2.2, r * 0.9);
  g.fillStyle(base, 1);
  g.fillPoints(
    [
      { x: cx - r, y: cy + r * 0.5 },
      { x: cx - r * 0.7, y: cy - r * 0.5 },
      { x: cx - r * 0.1, y: cy - r },
      { x: cx + r * 0.7, y: cy - r * 0.6 },
      { x: cx + r, y: cy + r * 0.5 },
      { x: cx + r * 0.2, y: cy + r * 0.8 },
    ] as Phaser.Types.Math.Vector2Like[],
    true,
  );
  g.fillStyle(light, 1);
  g.fillTriangle(cx - r * 0.7, cy - r * 0.5, cx - r * 0.1, cy - r, cx + r * 0.1, cy - r * 0.1);
}

function drawTile(g: Phaser.GameObjects.Graphics, t: Terrain, tx: number, ty: number): void {
  const ts = SIM.tileSize;
  const px = tx * ts;
  const py = ty * ts;
  const v = hash(tx, ty);
  const grass = shade(GRASS, 0.96 + v * 0.08);
  switch (t) {
    case Terrain.Grass:
    case Terrain.Gold:
    case Terrain.Stone: {
      g.fillStyle(grass, 1);
      g.fillRect(px, py, ts, ts);
      // a couple of tufts per tile
      g.fillStyle(shade(GRASS, 0.8), 0.55);
      for (let i = 0; i < 2; i++) {
        if (hash(tx, ty, 10 + i) < 0.55) g.fillRect(px + 3 + hash(tx, ty, 20 + i) * (ts - 8), py + 3 + hash(tx, ty, 30 + i) * (ts - 8), 2, 3);
      }
      if (t === Terrain.Gold) {
        rock(g, px + 11, py + 20, 7, 0xd9a72a, 0xffe27a);
        rock(g, px + 21, py + 13, 6, 0xc99620, 0xffd95a);
        rock(g, px + 22, py + 23, 4.5, 0xe4b53a, 0xfff0a0);
      } else if (t === Terrain.Stone) {
        rock(g, px + 11, py + 19, 7, 0x80858c, 0xb9bec5);
        rock(g, px + 21, py + 13, 6, 0x6f747b, 0xaab0b7);
        rock(g, px + 21, py + 23, 4.5, 0x8d9299, 0xc6cbd1);
      }
      break;
    }
    case Terrain.Forest: {
      g.fillStyle(shade(FOREST, 0.9 + v * 0.2), 1);
      g.fillRect(px, py, ts, ts);
      for (let i = 0; i < 4; i++) {
        const cx = px + 5 + hash(tx, ty, 40 + i) * (ts - 10);
        const cy = py + 5 + hash(tx, ty, 50 + i) * (ts - 10);
        const r = 5 + hash(tx, ty, 60 + i) * 2.5;
        g.fillStyle(0x000000, 0.25);
        g.fillCircle(cx + 1.5, cy + 2, r);
        g.fillStyle(shade(0x2f7a3a, 0.8 + hash(tx, ty, 70 + i) * 0.35), 1);
        g.fillCircle(cx, cy, r);
        g.fillStyle(0xffffff, 0.08);
        g.fillCircle(cx - r * 0.3, cy - r * 0.3, r * 0.5);
      }
      break;
    }
    case Terrain.Shallow:
    case Terrain.Deep: {
      g.fillStyle(shade(t === Terrain.Shallow ? SHALLOW : DEEP, 0.95 + v * 0.1), 1);
      g.fillRect(px, py, ts, ts);
      if (hash(tx, ty, 80) < 0.5) {
        g.lineStyle(1.5, 0xffffff, t === Terrain.Shallow ? 0.28 : 0.14);
        const wx = px + 4 + hash(tx, ty, 81) * 12;
        const wy = py + 6 + hash(tx, ty, 82) * 18;
        g.lineBetween(wx, wy, wx + 8, wy);
        g.lineBetween(wx + 4, wy + 4, wx + 11, wy + 4);
      }
      break;
    }
  }
}

/** Draws the whole map once into a RenderTexture at the origin. */
export function renderTerrain(scene: Phaser.Scene, map: TileMap): Phaser.GameObjects.RenderTexture {
  const ts = SIM.tileSize;
  const rt = scene.add.renderTexture(0, 0, map.w * ts, map.h * ts).setOrigin(0, 0).setDepth(-1);
  const g = scene.make.graphics({ x: 0, y: 0 }, false);
  const ROWS = 8;
  for (let y0 = 0; y0 < map.h; y0 += ROWS) {
    g.clear();
    for (let y = y0; y < Math.min(map.h, y0 + ROWS); y++) {
      for (let x = 0; x < map.w; x++) drawTile(g, map.terrainAt(x, y), x, y);
    }
    rt.draw(g);
  }
  g.destroy();
  return rt;
}

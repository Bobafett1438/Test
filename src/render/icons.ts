import Phaser from 'phaser';
import { FACTIONS, UNITS } from '../data';

/** Texture size in px; sprites are scaled down from this. */
export const ICON_SIZE = 64;

export const iconKey = (icon: string, faction: string): string => `icon:${icon}:${faction}`;

const WHITE = 0xffffff;
const OUTLINE = 0x15110d;

type Glyph = (g: Phaser.GameObjects.Graphics, c: number) => void;

/** White glyphs drawn on a 64x64 canvas, centered on (32, 32), fitting inside a ~36px box. */
const GLYPHS: Record<string, Glyph> = {
  // hammer: diagonal handle and a block head
  hammer(g, c) {
    g.lineStyle(5, WHITE, 1);
    g.lineBetween(c - 10, c + 12, c + 8, c - 6);
    g.fillStyle(WHITE, 1);
    g.fillRect(c - 2, c - 16, 18, 10);
  },
  // helmet: dome with a cheek guard and a crest
  helmet(g, c) {
    g.fillStyle(WHITE, 1);
    g.beginPath();
    g.arc(c, c + 2, 14, Math.PI, 0, false);
    g.lineTo(c + 14, c + 14);
    g.lineTo(c + 6, c + 14);
    g.lineTo(c + 6, c + 6);
    g.lineTo(c - 6, c + 6);
    g.lineTo(c - 6, c + 14);
    g.lineTo(c - 14, c + 14);
    g.closePath();
    g.fillPath();
    g.fillRect(c - 2, c - 18, 4, 7);
  },
  // spear: long shaft with a leaf head
  spear(g, c) {
    g.lineStyle(4, WHITE, 1);
    g.lineBetween(c - 13, c + 15, c + 8, c - 8);
    g.fillStyle(WHITE, 1);
    g.fillTriangle(c + 4, c - 16, c + 17, c - 3, c + 7, c - 7);
    g.fillTriangle(c + 4, c - 16, c + 17, c - 3, c + 14, c - 13);
  },
  // bow: arc with a string and an arrow
  bow(g, c) {
    g.lineStyle(4, WHITE, 1);
    g.beginPath();
    g.arc(c - 6, c, 17, -Math.PI / 2.4, Math.PI / 2.4, false);
    g.strokePath();
    g.lineStyle(2, WHITE, 1);
    const sx = c - 6 + 17 * Math.cos(Math.PI / 2.4);
    const sy = 17 * Math.sin(Math.PI / 2.4);
    g.lineBetween(sx, c - sy, sx, c + sy);
    g.lineStyle(3, WHITE, 1);
    g.lineBetween(c - 8, c, c + 16, c);
    g.fillStyle(WHITE, 1);
    g.fillTriangle(c + 19, c, c + 11, c - 5, c + 11, c + 5);
  },
  // horse: rearing head-and-neck silhouette
  horse(g, c) {
    g.fillStyle(WHITE, 1);
    g.fillPoints(
      [
        { x: c - 12, y: c + 15 },
        { x: c - 8, y: c - 2 },
        { x: c - 3, y: c - 14 },
        { x: c + 3, y: c - 17 },
        { x: c + 4, y: c - 11 },
        { x: c + 16, y: c - 4 },
        { x: c + 16, y: c + 2 },
        { x: c + 7, y: c },
        { x: c + 4, y: c + 6 },
        { x: c + 6, y: c + 15 },
      ] as Phaser.Types.Math.Vector2Like[],
      true,
    );
    g.fillStyle(OUTLINE, 1);
    g.fillCircle(c + 3, c - 10, 1.6);
  },
};

/** Creates one texture per (icon, faction): faction-colored disc, dark outline, white glyph. */
export function generateIcons(scene: Phaser.Scene): void {
  const icons = new Set(Object.values(UNITS).map((u) => u.icon));
  const c = ICON_SIZE / 2;
  for (const [fid, faction] of Object.entries(FACTIONS)) {
    const color = Phaser.Display.Color.HexStringToColor(faction.color).color;
    for (const icon of icons) {
      const key = iconKey(icon, fid);
      if (scene.textures.exists(key)) continue;
      const g = scene.make.graphics({ x: 0, y: 0 }, false);
      g.fillStyle(OUTLINE, 1);
      g.fillCircle(c, c, c - 1);
      g.fillStyle(color, 1);
      g.fillCircle(c, c, c - 5);
      // soft highlight on the upper-left for a little volume
      g.fillStyle(WHITE, 0.14);
      g.fillCircle(c - 8, c - 9, 13);
      GLYPHS[icon]?.(g, c);
      g.generateTexture(key, ICON_SIZE, ICON_SIZE);
      g.destroy();
    }
  }
}

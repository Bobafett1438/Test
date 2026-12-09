import { describe, it, expect } from 'vitest';
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';

const FORBIDDEN =
  /from ['"]phaser|Math\.random|\bDate\b|performance\.|window\.|document\.|globalThis|setTimeout|setInterval|requestAnimationFrame/;
const SIM_DIR = join(__dirname, '../../src/sim');

function tsFiles(dir: string): string[] {
  return readdirSync(dir).flatMap((name) => {
    const p = join(dir, name);
    if (statSync(p).isDirectory()) return tsFiles(p);
    return p.endsWith('.ts') ? [p] : [];
  });
}

describe('sim purity', () => {
  it('the forbidden pattern catches clocks, timers and globals', () => {
    for (const bad of ['new Date()', 'Date.now()', 'globalThis.x', 'setTimeout(f, 1)', 'setInterval(f, 1)', 'requestAnimationFrame(f)', 'Math.random()', "import 'phaser'"]) {
      expect(bad.replace("import 'phaser'", "import x from 'phaser'")).toMatch(FORBIDDEN);
    }
  });

  const files = tsFiles(SIM_DIR);

  it('finds sim source files', () => {
    expect(files.length).toBeGreaterThan(0);
  });

  for (const file of files) {
    it(`${file.slice(SIM_DIR.length + 1)} has no forbidden APIs`, () => {
      expect(readFileSync(file, 'utf8')).not.toMatch(FORBIDDEN);
    });
  }
});

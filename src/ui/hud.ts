import { UNITS } from '../data';
import type { UnitDef } from '../data';
import type { Selection } from '../input/selection';
import type { World } from '../sim/world';

export const SPEEDS = [1, 1.5, 2] as const;

export interface SpeedState {
  /** Current time scale; 0 is paused. */
  speed: number;
  /** Speed to restore when unpausing. */
  resume: number;
}

/** Applies a hotkey (`KeyboardEvent.key`) to the speed state: P toggles pause, +/= and - step through SPEEDS. */
export function applySpeedKey(s: SpeedState, key: string): SpeedState {
  const k = key.toLowerCase();
  if (k === 'p') return s.speed === 0 ? { speed: s.resume, resume: s.resume } : { speed: 0, resume: s.speed };
  const dir = k === '+' || k === '=' ? 1 : k === '-' ? -1 : 0;
  if (!dir) return s;
  const cur = s.speed === 0 ? s.resume : s.speed;
  const i = Math.min(Math.max(SPEEDS.indexOf(cur as (typeof SPEEDS)[number]) + dir, 0), SPEEDS.length - 1);
  // stepping while paused changes the resume speed but stays paused
  return s.speed === 0 ? { speed: 0, resume: SPEEDS[i] } : { speed: SPEEDS[i], resume: SPEEDS[i] };
}

/** Game hotkeys only react to plain presses: not Ctrl/Cmd chords (browser zoom, print) and not auto-repeat. */
export function isPlainKeypress(ev: Pick<KeyboardEvent, 'ctrlKey' | 'metaKey' | 'repeat'>): boolean {
  return !ev.ctrlKey && !ev.metaKey && !ev.repeat;
}

export interface SelectionGroup {
  type: string;
  count: number;
}

/** Selected units grouped by type, largest group first (ties by type id), skipping ids that no longer exist. */
export function groupSelection(world: World, ids: Iterable<number>): SelectionGroup[] {
  const counts = new Map<string, number>();
  for (const id of ids) {
    const e = world.entities.get(id);
    if (e) counts.set(e.type, (counts.get(e.type) ?? 0) + 1);
  }
  return [...counts]
    .map(([type, count]) => ({ type, count }))
    .sort((a, b) => b.count - a.count || a.type.localeCompare(b.type));
}

const ROLE_NAMES: Record<string, string> = {
  worker: 'Worker',
  sword: 'Swordsman',
  spear: 'Spearman',
  archer: 'Archer',
  cavalry: 'Cavalry',
};

const svg = (body: string, view = 24): string =>
  `<svg viewBox="0 0 ${view} ${view}" aria-hidden="true" focusable="false">${body}</svg>`;

/** Resource glyphs (24x24, drawn with currentColor). */
const RESOURCE_GLYPHS: Record<string, string> = {
  food: svg('<path d="M12 21V9" stroke="currentColor" stroke-width="1.6" fill="none"/><path d="M12 9c-3 0-4-2.4-4-4.5 3 0 4 2 4 4.5zm0 0c3 0 4-2.4 4-4.5-3 0-4 2-4 4.5zm0 5c-3 0-4-2.4-4-4.5 3 0 4 2 4 4.5zm0 0c3 0 4-2.4 4-4.5-3 0-4 2-4 4.5zM12 4c-1.4-1-1.4-2.4 0-3 1.4.6 1.4 2 0 3z" fill="currentColor"/>'),
  wood: svg('<rect x="3" y="7" width="18" height="11" rx="5.5" fill="currentColor"/><ellipse cx="18" cy="12.5" rx="3.4" ry="5.5" fill="#1d1a16"/><ellipse cx="18" cy="12.5" rx="1.6" ry="2.6" fill="none" stroke="currentColor" stroke-width="1"/>'),
  gold: svg('<circle cx="12" cy="12" r="9" fill="currentColor"/><circle cx="12" cy="12" r="6.2" fill="none" stroke="#1d1a16" stroke-width="1.2"/><path d="M12 7.5v9M9.5 10.2c0-1.8 5-1.8 5 0s-5 1.6-5 3.6 5 1.8 5 0" stroke="#1d1a16" stroke-width="1.3" fill="none"/>'),
  stone: svg('<path d="M3 17l3-9h9l6 4v5z" fill="currentColor"/><path d="M6 8l3 9M15 8l-1 9" stroke="#1d1a16" stroke-width="1.1" fill="none"/>'),
  favor: svg('<path d="M12 22c-4.5-1-6.5-4.4-6.5-7.6 0-3 2.3-4.6 3.4-7.4C10 4.8 11.4 3 12 2c.6 1 2 2.8 3.1 5 1.1 2.8 3.4 4.4 3.4 7.4 0 3.2-2 6.6-6.5 7.6z" fill="currentColor"/><path d="M12 20c-2-.6-3-2.2-3-3.8 0-1.6 1.2-2.4 1.8-3.8.5.8 1.2 1.4 1.8 2.4.6-1 1.4-1.8 1.4 1.2 0 .2-1.8 2.6-2 4z" fill="#1d1a16" opacity=".55"/>'),
};

/** Unit glyphs on the same 64x64 grid as the in-game icon textures (render/icons.ts). */
const UNIT_GLYPHS: Record<string, string> = {
  hammer: '<path d="M22 44L40 26" stroke="#fff" stroke-width="5"/><rect x="30" y="16" width="18" height="10" fill="#fff"/>',
  helmet: '<path d="M18 34A14 14 0 0 1 46 34V46H38V38H26V46H18Z" fill="#fff"/><rect x="30" y="14" width="4" height="7" fill="#fff"/>',
  spear: '<path d="M19 47L40 24" stroke="#fff" stroke-width="4"/><path d="M36 16L49 29L39 25ZM36 16L49 29L46 19Z" fill="#fff"/>',
  bow: '<path d="M30.4 15.6A17 17 0 0 1 30.4 48.4" stroke="#fff" stroke-width="4" fill="none"/><path d="M30.4 15.6V48.4" stroke="#fff" stroke-width="2"/><path d="M24 32H48" stroke="#fff" stroke-width="3"/><path d="M51 32L43 27V37Z" fill="#fff"/>',
  horse: '<path d="M20 47L24 30L29 18L35 15L36 21L48 28V34L39 32L36 38L38 47Z" fill="#fff"/><circle cx="35" cy="22" r="1.6" fill="#15110d"/>',
};

const RESOURCES = [
  { id: 'food', label: 'Food' },
  { id: 'wood', label: 'Wood' },
  { id: 'gold', label: 'Gold' },
  { id: 'stone', label: 'Stone' },
  { id: 'favor', label: 'Favor' },
] as const;

const esc = (s: string): string => s.replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]!);

/** A unit portrait tile; its tooltip is the unit's display name. */
export function unitTile(def: UnitDef, count?: number): string {
  const icon = def.icon;
  const badge = count && count > 1 ? `<b class="tile-n">${count}</b>` : '';
  return `<span class="tile" title="${esc(def.name)}"><svg viewBox="0 0 64 64" aria-hidden="true"><circle cx="32" cy="32" r="30" fill="#15110d"/><circle cx="32" cy="32" r="26.5" fill="#b3202a"/><circle cx="24" cy="23" r="13" fill="#fff" opacity=".14"/>${UNIT_GLYPHS[icon] ?? ''}</svg>${badge}</span>`;
}

export class Hud {
  private readonly fpsEl: HTMLElement;
  private readonly speedEl: HTMLElement;
  private readonly selEl: HTMLElement;
  private selSig = '';
  private speedSig = '';
  private fpsShown = 0;
  private fpsAt = -Infinity;

  constructor(private readonly root: HTMLElement) {
    root.innerHTML = `
      <header class="panel bar" aria-label="Resources">
        ${RESOURCES.map((r) => `<div class="res res-${r.id}" title="${r.label}">${RESOURCE_GLYPHS[r.id]}<span class="res-label">${r.label}</span><span class="res-val">—</span></div>`).join('')}
      </header>
      <div class="panel dev" title="Frames per second"><span class="fps">-- fps</span></div>
      <div class="panel speed" role="status" aria-live="polite"></div>
      <section class="panel sel" aria-label="Selection"></section>`;
    this.fpsEl = root.querySelector('.fps')!;
    this.speedEl = root.querySelector('.speed')!;
    this.selEl = root.querySelector('.sel')!;
  }

  update(world: World, sel: Selection, fps: number, speed = 1): void {
    const now = performance.now();
    if (now - this.fpsAt > 250) {
      this.fpsAt = now;
      const f = Math.round(fps);
      if (f !== this.fpsShown) this.fpsEl.textContent = `${f} fps`;
      this.fpsShown = f;
    }

    const sSig = String(speed);
    if (sSig !== this.speedSig) {
      this.speedSig = sSig;
      this.speedEl.classList.toggle('paused', speed === 0);
      this.speedEl.innerHTML = speed === 0 ? '<span class="pause-mark" aria-hidden="true"></span>Paused' : `${speed}×`;
    }

    const groups = groupSelection(world, sel.ids);
    const sig = groups.map((g) => `${g.type}:${g.count}`).join('|');
    if (sig === this.selSig) return;
    this.selSig = sig;
    this.renderSelection(groups);
  }

  private renderSelection(groups: SelectionGroup[]): void {
    const total = groups.reduce((n, g) => n + g.count, 0);
    this.selEl.classList.toggle('empty', total === 0);
    if (total === 0) {
      this.selEl.innerHTML = '<p class="hint">Drag to select units. Right-click to give a move order.</p>';
      return;
    }
    const banner = `<div class="banner" aria-label="${total} selected"><span class="sel-count">${total}</span></div>`;
    if (total === 1) {
      const def = UNITS[groups[0].type];
      this.selEl.innerHTML = `${banner}<div class="single">${unitTile(def)}<div class="who"><h2>${esc(def.name)}</h2><p>${esc(ROLE_NAMES[def.role] ?? def.role)}</p></div></div>`;
      return;
    }
    const tiles = groups
      .map((g) => {
        const def = UNITS[g.type];
        return `<div class="group" title="${esc(def.name)}">${unitTile(def, g.count)}<span class="group-name">${esc(def.name)}</span></div>`;
      })
      .join('');
    this.selEl.innerHTML = `${banner}<div class="groups">${tiles}</div>`;
  }
}

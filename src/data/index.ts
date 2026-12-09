import simJson from './sim.json';
import unitsJson from './units.json';
import factionsJson from './factions.json';

export type MoveClass = 'land' | 'water';
export type UnitRole =
  | 'worker' | 'sword' | 'spear' | 'archer' | 'skirmisher'
  | 'cavalry' | 'siege' | 'hero' | 'myth' | 'ship';

export interface UnitDef {
  id: string;
  name: string;
  role: UnitRole;
  /** tiles per second */
  speed: number;
  /** tiles */
  radius: number;
  sight: number;
  moveClass: MoveClass;
  icon: string;
}

export interface SimConfig {
  tickRate: 20;
  maxTicksPerFrame: 5;
  pathBudget: 4000;
  mapSize: 128;
  tileSize: 32;
  separationStrength: number;
  shallowWaterSpeed: number;
}

export const SIM: SimConfig = simJson as SimConfig;
export const UNITS: Record<string, UnitDef> = unitsJson as Record<string, UnitDef>;
export const FACTIONS: Record<string, { name: string; color: string }> = factionsJson;

const ROLES: readonly string[] = [
  'worker', 'sword', 'spear', 'archer', 'skirmisher', 'cavalry', 'siege', 'hero', 'myth', 'ship',
];
const MOVE_CLASSES: readonly string[] = ['land', 'water'];

/** Returns a list of validation errors; empty when the data is valid. */
export function validateData(): string[] {
  const errors: string[] = [];
  const isNum = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v);

  if (SIM.tickRate !== 20) errors.push('sim.tickRate must be 20');
  if (SIM.maxTicksPerFrame !== 5) errors.push('sim.maxTicksPerFrame must be 5');
  if (!(isNum(SIM.pathBudget) && SIM.pathBudget > 0)) errors.push('sim.pathBudget must be > 0');
  if (SIM.mapSize !== 128) errors.push('sim.mapSize must be 128');
  if (SIM.tileSize !== 32) errors.push('sim.tileSize must be 32');
  for (const k of ['separationStrength', 'shallowWaterSpeed'] as const) {
    const v = SIM[k];
    if (!(isNum(v) && v > 0 && v <= 1)) errors.push(`sim.${k} must be in (0,1]`);
  }

  for (const [key, u] of Object.entries(UNITS)) {
    if (u.id !== key) errors.push(`unit ${key}: id "${u.id}" does not match key`);
    if (!u.name) errors.push(`unit ${key}: missing name`);
    if (!u.icon) errors.push(`unit ${key}: missing icon`);
    if (!ROLES.includes(u.role)) errors.push(`unit ${key}: unknown role "${u.role}"`);
    if (!MOVE_CLASSES.includes(u.moveClass)) errors.push(`unit ${key}: unknown moveClass "${u.moveClass}"`);
    if (!(isNum(u.speed) && u.speed > 0)) errors.push(`unit ${key}: speed must be > 0`);
    if (!(isNum(u.radius) && u.radius > 0 && u.radius <= 1)) errors.push(`unit ${key}: radius must be in (0,1]`);
    if (!(isNum(u.sight) && u.sight > 0)) errors.push(`unit ${key}: sight must be > 0`);
  }

  for (const [key, f] of Object.entries(FACTIONS)) {
    if (!f.name) errors.push(`faction ${key}: missing name`);
    if (!/^#[0-9a-f]{6}$/i.test(f.color)) errors.push(`faction ${key}: invalid color "${f.color}"`);
  }
  return errors;
}

import { describe, it, expect } from 'vitest';
import { SIM, UNITS, FACTIONS, validateData } from '../../src/data';

const ROLES = ['worker', 'sword', 'spear', 'archer', 'skirmisher', 'cavalry', 'siege', 'hero', 'myth', 'ship'];

describe('data', () => {
  it('validateData returns no errors', () => {
    expect(validateData()).toEqual([]);
  });

  it('every unit is well formed', () => {
    for (const [key, u] of Object.entries(UNITS)) {
      expect(u.id).toBe(key);
      expect(u.speed).toBeGreaterThan(0);
      expect(u.radius).toBeGreaterThan(0);
      expect(u.radius).toBeLessThanOrEqual(1);
      expect(ROLES).toContain(u.role);
      expect(['land', 'water']).toContain(u.moveClass);
    }
  });

  it('has the M1 Roman units with specified speeds', () => {
    const speeds: Record<string, number> = {
      rome_worker: 1.6, rome_militia: 1.4, rome_spear: 1.4, rome_archer: 1.5, rome_scout: 3.0,
    };
    for (const [id, s] of Object.entries(speeds)) expect(UNITS[id].speed).toBe(s);
    expect(UNITS.rome_scout.role).toBe('cavalry');
  });

  it('sim config values', () => {
    expect(SIM.tickRate).toBe(20);
    expect(SIM.maxTicksPerFrame).toBe(5);
    expect(SIM.pathBudget).toBe(4000);
    expect(SIM.mapSize).toBe(128);
    expect(SIM.tileSize).toBe(32);
  });

  it('separationStrength and shallowWaterSpeed are in (0,1]', () => {
    for (const v of [SIM.separationStrength, SIM.shallowWaterSpeed]) {
      expect(v).toBeGreaterThan(0);
      expect(v).toBeLessThanOrEqual(1);
    }
  });

  it('factions have exactly the five colors', () => {
    expect(Object.fromEntries(Object.entries(FACTIONS).map(([k, f]) => [k, f.color]))).toEqual({
      rome: '#b3202a', greeks: '#2f5fb3', gauls: '#2f8f3a', britons: '#6b3fa0', northafrica: '#d1a12a',
    });
    expect(FACTIONS.northafrica.name).toBe('North Africa');
  });
});

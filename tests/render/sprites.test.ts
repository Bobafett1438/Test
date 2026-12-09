import { describe, it, expect } from 'vitest';
import { staleIds } from '../../src/render/sprites';

describe('staleIds', () => {
  it('finds nothing when sets match', () => {
    expect(staleIds([1, 2], new Map([[1, 0], [2, 0]]))).toEqual([]);
  });
  it('finds a removed id when another was added (equal sizes)', () => {
    const entities = new Map([[1, 0], [3, 0]]);
    expect(staleIds([1, 2], entities)).toEqual([2]);
  });
  it('finds all when the world is empty', () => {
    expect(staleIds([4, 5], new Map())).toEqual([4, 5]);
  });
});

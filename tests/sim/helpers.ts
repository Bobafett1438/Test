import { TileMap } from '../../src/sim/map/tilemap';
import { World } from '../../src/sim/world';

/** World on a hand-built map (the seed still drives the world RNG). */
export function worldOn(map: TileMap, seed = 1): World {
  return new World(seed, { map, starts: [{ x: 1, y: 1 }] });
}

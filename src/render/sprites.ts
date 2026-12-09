/** Ids that have a sprite but no longer exist in the world. */
export function staleIds(spriteIds: Iterable<number>, entities: ReadonlyMap<number, unknown>): number[] {
  const out: number[] = [];
  for (const id of spriteIds) if (!entities.has(id)) out.push(id);
  return out;
}

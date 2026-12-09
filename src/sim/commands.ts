/** Player orders. `x`/`y` are tile coordinates (floats are floored). */
export type Command =
  | { kind: 'move'; ids: number[]; x: number; y: number; queued?: boolean }
  | { kind: 'stop'; ids: number[] };

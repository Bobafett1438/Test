/** Fixed-timestep accumulator. Pure: the caller supplies elapsed real time. */
export class FixedStepper {
  /** Time scale: 0 = paused, 1, 1.5, 2. */
  speed = 1;
  private acc = 0;

  constructor(
    private readonly stepMs: number,
    private readonly maxSteps: number,
  ) {}

  /** Runs due steps (at most `maxSteps`, dropping any backlog) and returns the interpolation alpha in [0,1). */
  advance(realMs: number, step: () => void): number {
    this.acc += realMs * this.speed;
    let n = 0;
    while (this.acc >= this.stepMs && n < this.maxSteps) {
      this.acc -= this.stepMs;
      step();
      n++;
    }
    if (this.acc >= this.stepMs) this.acc = 0;
    return this.acc / this.stepMs;
  }
}

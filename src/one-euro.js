// Less than this and more than that is no time between two pictures.
const SHORTEST = 1 / 240;
const LONGEST = 0.15;

// Follows a shaky value: calm while it is still, and quick when it moves.
// https://gery.casiez.net/1euro/
export class OneEuroFilter {
  /**
   * @param {number} minCutoff how much of a still value gets through, in Hz
   * @param {number} beta how much quicker it gets with the speed of the value
   * @param {number} dCutoff the same for the speed itself
   */
  constructor(minCutoff = 1.5, beta = 0.1, dCutoff = 1.0) {
    this.minCutoff = minCutoff;
    this.beta = beta;
    this.dCutoff = dCutoff;
    this.reset();
  }
  reset() {
    this.x = null;
    this.dx = 0;
    this.t = null;
  }
  alpha(cutoff, dt) {
    const tau = 1 / (2 * Math.PI * cutoff);
    return 1 / (1 + tau / dt);
  }
  /**
   * @param {number} v
   * @param {number} tSec when the value was seen
   * @param {number} pace how many times as quick as usual, which lets more of the shake through
   * @returns {number}
   */
  filter(v, tSec, pace = 1) {
    if (this.x === null) {
      this.x = v;
      this.dx = 0;
      this.t = tSec;
      return v;
    }
    const dt = Math.max(SHORTEST, Math.min(LONGEST, tSec - this.t));
    this.t = tSec;
    const ad = this.alpha(this.dCutoff, dt);
    const rawDx = (v - this.x) / dt;
    this.dx = ad * rawDx + (1 - ad) * this.dx;
    const a = this.alpha(pace * (this.minCutoff + this.beta * Math.abs(this.dx)), dt);
    this.x = a * v + (1 - a) * this.x;
    return this.x;
  }
}

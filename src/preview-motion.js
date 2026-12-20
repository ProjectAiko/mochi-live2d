import { Dynamics, clamp } from './motion.js';

const FPS = 60;

function mixCurves(a, b, t, gain) {
  const curves = {};
  for (const key of Object.keys(a)) {
    curves[key] = key === 'lift'
      ? mixCurves(a.lift, b.lift, t, gain)
      : a[key].map((v, i) => (v + (b[key][i] - v) * t) * gain);
  }
  return curves;
}

// Cache only the current clip. The longest clip has 1441 samples.
// Scrubbing backwards reads the same samples as playback, without rewinding
// the live camera/idle springs or integrating from zero on every pointer event.
export class PreviewMotion {
  reset() {
    this.clip = null;
    this.frames = [];
  }

  at(clip, groups, seconds, wind) {
    if (this.clip !== clip || this.groups !== groups || this.wind !== wind) {
      this.wind = wind;
      this.clip = clip;
      this.groups = groups;
      this.solver = new Dynamics();
      this.solver.last = clip.sample(0);
      this.frames = [this.solver.positions()];
    }
    const time = clamp(seconds, 0, clip.duration);
    if (time === clip.duration) return this.frames[0];
    const frame = time * FPS;
    const lo = Math.floor(frame);
    const hi = Math.ceil(frame);
    while (this.frames.length <= hi) {
      const pose = clip.sample(this.frames.length / FPS);
      this.frames.push(this.solver.step(pose, groups, 1 / FPS, true, wind));
    }
    // All inspection clips end in the starting pose. Ease the remaining
    // spring displacement to rest at the join, including the autonomous tail.
    const end = clamp((clip.duration - time) / 0.45, 0, 1);
    if (lo === hi && end === 1) return this.frames[lo];
    return mixCurves(this.frames[lo], this.frames[hi], frame - lo, end * end * (3 - 2 * end));
  }
}

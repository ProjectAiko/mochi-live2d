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
//
// Inspection clips end in their starting pose. A clip marked `open` can end in
// any pose, so its cache holds a second pass that starts with the springs of
// the first. Springs settle well within one pass, so every later pass repeats
// the second.
export class PreviewMotion {
  reset() {
    this.clip = null;
    this.frames = [];
  }

  at(clip, groups, seconds, wind, looped = false) {
    if (this.clip !== clip || this.groups !== groups || this.wind !== wind) {
      this.wind = wind;
      this.clip = clip;
      this.groups = groups;
      this.solver = new Dynamics();
      this.solver.last = clip.sample(0);
      this.frames = [this.solver.positions()];
    }
    const time = clamp(seconds, 0, clip.duration);
    if (!clip.open && time === clip.duration) return this.frames[0];
    const passFrames = clip.duration * FPS;
    const frame = time * FPS + (clip.open && looped ? passFrames : 0);
    const lo = Math.floor(frame);
    const hi = Math.ceil(frame);
    while (this.frames.length <= hi) {
      const next = this.frames.length;
      // The tail's own sway and the wind restart together with the clip.
      if (next === passFrames + 1) this.solver.clock = 0;
      const pose = clip.sample((next > passFrames ? next - passFrames : next) / FPS);
      this.frames.push(this.solver.step(pose, groups, 1 / FPS, true, wind));
    }
    // Ease the remaining spring displacement of an inspection clip to rest at
    // the join, including the autonomous tail.
    const end = clip.open ? 1 : clamp((clip.duration - time) / 0.45, 0, 1);
    if (lo === hi && end === 1) return this.frames[lo];
    return mixCurves(this.frames[lo], this.frames[hi], frame - lo, end * end * (3 - 2 * end));
  }
}

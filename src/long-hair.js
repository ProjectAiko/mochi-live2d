import { clamp } from './motion.js';
import { bend, smooth, liftOf } from './head-shape.js';
import { crownReveal } from './skull.js';

// Share of the yaw-driven vertical tilt kept for the rear and chest locks.
const REAR_TILT = 0.18;
// Downward travel (bind px) of the upper rear sheet at 30 degrees up.
const REAR_NOD_DROP = 14;

// Work in head space. Beyond the shoulders, cancel part of the head roll
// around the nape so that a hanging lock can still point down under gravity.
export function longHair(p, rig, turn, motion, cap) {
  const yaw = clamp(p.yaw / 30, -1, 1);
  const pitch = clamp(p.pitch / 30, -1, 1);
  const q = yaw * rig.depth * rig.rear;
  const cx = turn.crown[0] * rig.depth,
    cy = turn.crown[1];
  function hang(x, y, weight) {
    const a = -p.roll * (Math.PI / 180) * weight;
    const sin = Math.sin(a),
      cos = Math.cos(a);
    const dx = x - 874,
      dy = y - 454;
    return [874 + cx + dx * cos - dy * sin, 454 + cy + dy * cos + dx * sin];
  }
  function back(x, y) {
    const t = clamp((y - 285) / 815, 0, 1);
    const shoulder = smooth((y - 265) / 380);
    const free = smooth((y - 540) / 540);
    const side = clamp((x - 867) / (175 + 230 * shoulder), -1, 1);
    // Share the same surface through the visible part. Behind the ears
    // the locks wrap around the nape, then swing free below the shoulders.
    const [u, v] = y < 410 ? cap.scalp(x, y) : [0, 0];
    const center = Math.exp(-((Math.max(0, Math.abs(x - 867) - 18) / 105) ** 2));
    const root = center * (1 - smooth((y - 232) / 195));
    const wrap = smooth((y - 232) / 290);
    // Match 9-axis reference: rear hair shifts smoothly behind the head so the
    // back-of-head side fans out cleanly while the face-facing side tucks in.
    const offset = 24 * wrap + 14 * shoulder - 8 * free;
    const slide = -q * offset * (1 - 0.10 * side * side);
    const farSide = Math.max(0, side * Math.sign(yaw));
    const nearSide = Math.max(0, -side * Math.sign(yaw));
    const volume = Math.abs(q) * (6 * nearSide - 5 * farSide) * shoulder;
    const taper = -q * yaw * side * (1.8 * wrap + 6.5 * shoulder) + volume;
    const swing = bend(motion.back, t) * (1 + side * 0.13);
    const bob = bend(liftOf(motion, 'back'), t);
    // A turn tilts the sheet only slightly; hanging hair keeps falling
    // straight down instead of flaring out like a cape on the near side.
    // The upper sheet lies behind the skull: looking up drops it behind
    // the fringe and side locks, looking down lifts it to show the crown.
    // The drop fades out by the shoulders, where the hair hangs freely,
    // and along a narrow band at the parting, which shares vertices with
    // the fringe and sets the slope of the part line.
    const part =
      Math.exp(-((Math.max(0, Math.abs(x - 867) - 16) / 65) ** 2)) *
      (1 - smooth((y - 232) / 175));
    const behind = (1 - smooth((y - 300) / 320)) * (1 - part);
    const lift =
      REAR_TILT * q * side * (8 * wrap + 10 * shoulder - 6 * free) +
      pitch * (8 * wrap + 4 * shoulder + REAR_NOD_DROP * behind);
    return hang(
      x + u * root + slide + taper + swing,
      y + v * root + lift + bob - crownReveal(p, y),
      0.78 * smooth((y - 360) / 515),
    );
  }
  // These two locks lie over the shoulders. Keep their roots under the
  // short side hair, and foreshorten the one turning away from the viewer.
  function front(d, x, y) {
    const t = smooth((y - 475) / 310);
    const join = 1 - smooth((y - 485) / 185);
    const far = Math.max(0, d * yaw);
    const side = d < 0 ? 'R' : 'L';
    const anchor = 874 + d * (91 + t * 28);
    const curve = motion['side' + side];
    const strand = bend(curve, (y - 275) / 545);
    const bob = bend(liftOf(motion, 'side' + side), (y - 275) / 545);
    const wrap =
      q * (5 - 12 * t) - (x - anchor) * far * far * 0.08 * rig.rear * rig.depth;
    const dx = -d * q * yaw * (3.5 + 2 * t);
    const pitchFollow = turn.fringe[1] * 0.72;
    const [u, v] = hang(
      x + wrap + dx + strand,
      y + pitchFollow + t * (d * q * 5 * REAR_TILT) + bob,
      t * 0.83,
    );
    if (!join) return [u, v];
    const [a, b] = cap['side' + side](x, y);
    const tuck = 4 * yaw * yaw * rig.depth + 1.5 * pitch * pitch;
    return [u + (a - u) * join, v + (b - tuck - v) * join];
  }
  // Roll the crown texture around its shared scalp grid. No displacement
  // at the shoulders. Do not disturb the common parting vertices.
  const cover = smooth(pitch) * (rig.crownCover ?? 1);
  const backUV =
    cover > 0
      ? ([x, y]) => {
          const dx = x - 867;
          const falloff = 1 - smooth((y - 223) / 155);
          const crown = 1 - smooth((Math.abs(dx) - 36) / 66);
          // Follow the painted V between the bangs, leaving the ink at the rim.
          const drop = 21.5 + 4 * Math.exp(-((dx / 10) ** 2));
          return [x, y - drop * cover * falloff * crown];
        }
      : undefined;
  return {
    backUV,
    back,
    midR: (x, y) => front(-1, x, y),
    midL: (x, y) => front(1, x, y),
  };
}

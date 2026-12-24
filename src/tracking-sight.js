import { clamp, mix } from './motion.js';

// Elbows and wrists come into the picture and leave it again. Everything else
// that is needed stays there, and may keep a calm score.
const JOINTS = [13, 14, 15, 16];
// The model lets a picture change its scores by this share of the difference. That
// is how MediaPipe 0.10.14 does it, so another version needs another look.
const SMOOTHED = 0.1;
// Here it is this share, because a single picture may still be wrong. A slow computer
// needs as many of them as a fast one, or it would raise an arm that hangs down more
// often. A quick hand is lost from one picture to the next, though, and the model then
// puts it somewhere else. So nobody may take its word for longer.
const SHARE = 0.7;

/**
 * Tells how sure the model is about the arms at this moment. Its own scores are
 * smoothed for so long that a raised hand would count half a second late.
 *
 * @returns {<Points extends { visibility?: number }[] | null | undefined>(points: Points) => Points}
 */
export function createSight() {
  let given = null,
    shown = null;
  return function see(points) {
    if (!points?.length) {
      given = shown = null;
      return points;
    }
    const scores = JOINTS.map((id) => points[id]?.visibility ?? 1),
      before = given,
      exact = before
        ? scores.map((score, i) => clamp((score - before[i] * (1 - SMOOTHED)) / SMOOTHED, 0, 1))
        : scores;
    given = scores;
    shown = shown ? exact.map((score, i) => mix(shown[i], score, SHARE)) : exact;
    return points.map((point, id) => {
      const i = JOINTS.indexOf(id);
      return i < 0 ? point : { ...point, visibility: shown[i] };
    });
  };
}

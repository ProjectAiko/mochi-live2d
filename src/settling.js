import { picked } from './keyframes.js';
import { neutral, smooth } from './motion.js';

// Seconds for a change to settle, unless it takes its time.
const SETTLE = 0.28;
// This picks one of two drawings and has no values in between.
const SWITCHED = 'happyEye';
const EASED = Object.keys(neutral).filter((key) => key !== SWITCHED && !picked.includes(key));

/** Leads from the pose on screen to the next one, whenever that is suddenly another. */
export function createSettling() {
  let last = null,
    gap = null,
    length = SETTLE,
    passed = Infinity,
    isCut = false;
  return {
    get isActive() {
      return isCut || passed < length;
    },
    /** The next pose may be far away from the last one. */
    cut(seconds = SETTLE) {
      isCut = true;
      length = seconds;
    },
    /**
     * @param {number} dt the seconds that have passed
     * @param {object} target the pose without the time that a change takes. It is returned itself while nothing settles
     */
    step(dt, target) {
      if (isCut && last) {
        gap = Object.fromEntries(EASED.map((key) => [key, last[key] - target[key]]));
        passed = 0;
      }
      isCut = false;
      let pose = target;
      if (passed < length) {
        passed += dt;
        const left = 1 - smooth(passed / length);
        pose = { ...target, ...Object.fromEntries(EASED.map((key) => [key, target[key] + gap[key] * left])) };
        // The eyes are still opening. Changing the drawing now would show.
        if (left > 0) pose[SWITCHED] = Math.max(target[SWITCHED], last[SWITCHED]);
        // An arm is quickest halfway, so nobody sees that its hand is another one.
        if (left > 0.5) for (const key of picked) pose[key] = last[key];
      }
      return (last = pose);
    },
  };
}

import { clamp, smooth } from './motion.js';

// Movements that go with a line. Each one tells how far it moves what so many seconds after it has begun.

/** The movements that a text can ask for. */
export const MOVES = ['nod', 'shake', 'tilt', 'bow', 'hop'];

// Down and up again, without a jerk at either end.
const dip = (t, from, length) => 0.5 - 0.5 * Math.cos(Math.PI * 2 * clamp((t - from) / length, 0, 1));
// Leaves the ground all at once, like everything that is thrown.
const leap = (t, from, length) => Math.max(0, (4 * (t - from) * (from + length - t)) / length ** 2);
// Rises at the beginning, stays, and has gone again at `to`.
const hold = (t, to, rise, fall = rise) => smooth(t / rise) * smooth((to - t) / fall);

// A tilted head waits for the end of the line. Without one it would look stuck, and after a word as if it had twitched.
const TILTS = { least: 0.9, most: 2.6, rise: 0.35, fall: 0.45 };
const tiltUntil = (ends) => clamp(ends, TILTS.least, TILTS.most) + TILTS.fall;

const GESTURES = {
  // The first nod is the deepest one, as with people.
  nod: {
    length: 0.92,
    at: (t) => ({ pitch: -17 * dip(t, 0, 0.48) - 9 * dip(t, 0.46, 0.44), brow: 0.15 * hold(t, 0.92, 0.2) }),
  },
  shake: {
    length: 1.25,
    at(t, { side }) {
      const swing = smooth(t / 0.12) * (1 - smooth((t - 0.25) / 1));
      return {
        yaw: 14 * side * swing * Math.sin((Math.PI * 2 * t) / 0.52),
        pitch: -2 * swing,
        brow: -0.2 * hold(t, 1.25, 0.2),
      };
    },
  },
  tilt: {
    length: (ends) => tiltUntil(ends),
    at(t, { side, ends }) {
      const tilted = hold(t, tiltUntil(ends), TILTS.rise, TILTS.fall),
        aside = side * tilted;
      return { roll: 7 * aside, yaw: -3 * aside, pitch: 2 * tilted, gaze: 0.25 * aside, gazeY: 0.3 * tilted, brow: 0.3 * tilted };
    },
  },
  bow: {
    length: 1.2,
    at(t) {
      const bent = hold(t, 1.2, 0.4, 0.5);
      return { pitch: -26 * bent, bodyY: -0.22 * bent, bodyZ: 0.08 * bent, blink: hold(t - 0.05, 1, 0.2, 0.25) };
    },
  },
  // Bends the knees first.
  hop: {
    length: 0.8,
    at: (t) => ({
      bodyY: 0.34 * leap(t, 0.12, 0.32) + 0.18 * leap(t, 0.48, 0.24) - 0.08 * dip(t, 0, 0.16),
      pitch: 4 * hold(t, 0.8, 0.2),
    }),
  },
  startle: {
    length: 0.75,
    at(t) {
      const start = smooth(t / 0.14) * (1 - smooth((t - 0.2) / 0.55));
      return { pitch: 6 * start, bodyY: 0.09 * start, shrugR: 0.7 * start, shrugL: 0.7 * start };
    },
  },
  // The shoulders shake with laughter.
  giggle: {
    length: 1.4,
    at(t) {
      const shake = hold(t, 1.4, 0.15, 0.5) * (0.5 - 0.5 * Math.cos(Math.PI * 2 * 4.4 * t));
      return { shrugR: 0.5 * shake, shrugL: 0.5 * shake, bodyY: 0.025 * shake, pitch: -2 * shake };
    },
  },
};

/**
 * @param {string} name
 * @param {number} t the seconds since it has begun
 * @param {{ side?: 1 | -1, ends?: number }} line where it begins, and when the line ends that it belongs to
 * @returns {object} how far it moves each control
 */
export function gestureAt(name, t, { side = 1, ends = Infinity }) {
  return isOver(name, t, ends) ? {} : GESTURES[name].at(t, { side, ends });
}

/** Whether a movement has come to its end. One that nobody knows has none. */
export function isOver(name, t, ends = Infinity) {
  const length = Object.hasOwn(GESTURES, name) ? GESTURES[name].length : 0;
  return t >= (typeof length === 'function' ? length(ends) : length);
}

// Eyes and shoulders may be moved by the pose as well. They cannot do more than close and rise.
const LARGER = ['blink', 'shrugR', 'shrugL'];

/** Lays a movement over a pose. */
export function withGesture(pose, offsets) {
  const moved = { ...pose };
  for (const [key, offset] of Object.entries(offsets))
    moved[key] = LARGER.includes(key) ? Math.max(pose[key], offset) : pose[key] + offset;
  return moved;
}

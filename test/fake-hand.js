import { SIGNS } from '../src/hands.js';

// One hand in front of the camera, the way the hand model of MediaPipe has it: 21 points from the wrist to the tip of the
// little finger, in the picture and in space. Lengths are by the palm, and `across` goes to the side of the thumb.
const KNUCKLES = [{ across: 0.32, up: 0.95 }, { across: 0.08, up: 1 }, { across: -0.14, up: 0.93 }, { across: -0.34, up: 0.82 }];
const LENGTHS = [0.85, 0.95, 0.88, 0.7];
// Which fingers are stretched. The last one is the thumb.
const STRETCHED = {
  palm: [1, 1, 1, 1, 1], fist: [0, 0, 0, 0, 0], point: [1, 0, 0, 0, 0], peace: [1, 1, 0, 0, 0], thumb: [0, 0, 0, 0, 1],
  three: [1, 1, 1, 0, 0], four: [1, 1, 1, 1, 0], foxSign: [1, 0, 0, 1, 0], ok: [0, 1, 1, 1, 0],
};
// The index finger and the thumb of an OK sign make a ring.
const RING = {
  3: { across: 0.62, up: 0.72, out: 0.2 }, 4: { across: 0.68, up: 1, out: 0.35 },
  6: { across: 0.42, up: 1.3, out: 0.2 }, 7: { across: 0.55, up: 1.32, out: 0.38 }, 8: { across: 0.66, up: 1.1, out: 0.4 },
};
const [ALONG, CURLED] = [[0.45, 0.75, 1], [[0.3, 0.4], [-0.05, 0.45], [-0.15, 0.15]]];
const RADIANS = Math.PI / 180;

/**
 * @param {{
 *   at?: { x: number, y: number }, side?: 'Left' | 'Right', sign?: string, isBack?: boolean, direction?: number,
 *   size?: number, aspect?: number, name?: string, score?: number, label?: string,
 * }} hand `side` is that of the person, and the left one is on the right of the picture. `direction` is 0 for fingers that point
 *   down, 90 for away from the body and 180 for up. `name` and `score` are what the model says about it, which usually is nothing.
 */
export function handSeen({
  at = { x: 0.5, y: 0.5 }, side = 'Left', sign = 'palm', isBack = false, direction = 180, size = 0.09, aspect = 0.75,
  name = 'None', score = 0.9, label = side,
} = {}) {
  const stretched = STRETCHED[sign] ?? STRETCHED[SIGNS[0]],
    points = [{ across: 0, up: 0, out: 0 }];
  // The thumb of a fist lies over the fingers.
  points.push({ across: 0.2, up: 0.2, out: 0 }, { across: 0.4, up: 0.45, out: 0 });
  points.push(...(stretched[4]
    ? [{ across: 0.7, up: 0.65, out: 0 }, { across: 0.98, up: 0.85, out: 0 }]
    : [{ across: 0.35, up: 0.72, out: 0.2 }, { across: 0.05, up: 0.75, out: 0.3 }]));
  KNUCKLES.forEach(({ across, up }, i) => {
    points.push({ across, up, out: 0 });
    for (const n of [0, 1, 2]) {
      const [rise, out] = stretched[i] ? [ALONG[n], 0] : CURLED[n];
      points.push({ across, up: up + rise * LENGTHS[i], out });
    }
  });
  if (sign === 'ok') for (const [id, point] of Object.entries(RING)) points[id] = point;
  const [s, c] = [Math.sin(direction * RADIANS), Math.cos(direction * RADIANS)],
    away = side === 'Left' ? 1 : -1,
    turn = isBack ? -1 : 1;
  const world = points.map(({ across, up, out }) => ({
    x: (up * s + across * turn * c) * away * size, y: (up * c - across * turn * s) * size, z: -out * turn * size,
  }));
  return {
    points: world.map(({ x, y, z }) => ({ x: at.x + x, y: at.y + y / aspect, z })), world, name, score, side: label,
  };
}

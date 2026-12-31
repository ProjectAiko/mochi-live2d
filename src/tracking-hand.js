import { SIGNS } from './hands.js';
import { ramp } from './motion.js';

// Landmarks of the hand model: the wrist, the thumb, and the knuckle, the middle joint and the tip of each finger.
const WRIST = 0;
const THUMB = { root: 1, joint: 2, end: 3, tip: 4 };
const FINGERS = [[5, 6, 8], [9, 10, 12], [13, 14, 16], [17, 18, 20]];
const [[INDEX, INDEX_JOINT, INDEX_TIP], [MIDDLE], , [LITTLE]] = FINGERS;
const POINTS = 21;
const DEGREES = 180 / Math.PI;

// What the model calls the signs. It says nothing about most hands that are not held out for it, but it is
// right when it does.
const NAMED = { Open_Palm: 'palm', Closed_Fist: 'fist', Pointing_Up: 'point', Victory: 'peace', Thumb_Up: 'thumb' };
const SURE = 0.5;
// It takes some signs that it does not know for one that looks like them.
const FINER = { palm: ['ok', 'three', 'four'], peace: ['three'] };
// The cosines between which a finger goes from bent to straight, at its middle joint and at its knuckle, and
// how far its tip gets from the wrist then, by the length of the palm.
const STRAIGHT = { joint: [0.1, 0.8], knuckle: [0, 0.75], reach: [1.25, 1.55] };
const [CURLED, STRETCHED] = [0.4, 0.5];
// A ring finger that is held down for a peace sign often stays half open. It is this much shorter then.
const SHORTER = 0.82;
// The index finger of an OK sign is bent, so its tip is closer to the wrist than that of the middle finger. The tip of the thumb
// is next to it, by the length of the palm. A finger that is bent far enough needs no thumb, which the model often misses.
const RING = { shorter: 0.85, apart: 0.42 };
// A thumb lies across the palm if its tip is this far on the way from the knuckle of the index to that of the little finger.
const FOLDED = 0.15;
// A thumb that is up stands off the fist by so much of the palm, and its tip is that far above the knuckle.
const THUMB_OFF = { away: [0.45, 0.75], along: [0.5, 0.85], above: 0.35 };
// A hand that points to the camera has no direction in the picture. This is how much of its length shows.
const FLAT = [0.3, 0.6];

const minus = (a, b) => a.map((value, i) => value - b[i]);
const dot = (a, b) => a.reduce((sum, value, i) => sum + value * b[i], 0);
const lengthOf = (a) => Math.hypot(...a);
const cosine = (a, b) => dot(a, b) / Math.max(1e-9, lengthOf(a) * lengthOf(b));

/** How far each finger is stretched, from 0 to 1, and how far its tip is from the wrist. */
function fingersOf(world) {
  const from = (a, b) => minus(world[b], world[a]);
  return FINGERS.map(([knuckle, joint, tip]) => {
    const reach = lengthOf(from(WRIST, tip)) / Math.max(1e-9, lengthOf(from(WRIST, knuckle)));
    return {
      reach,
      open: Math.min(
        ramp(cosine(from(knuckle, joint), from(joint, tip)), ...STRAIGHT.joint),
        ramp(cosine(from(WRIST, knuckle), from(knuckle, tip)), ...STRAIGHT.knuckle),
        ramp(reach, ...STRAIGHT.reach),
      ),
    };
  });
}

function isThumbUp(world, points) {
  const away = (a, b) => lengthOf(minus(world[a], world[b])),
    palm = lengthOf(minus(points[MIDDLE], points[WRIST])),
    height = (id) => -points[id][1],
    off = ramp(away(THUMB.tip, INDEX) / Math.max(1e-9, away(MIDDLE, WRIST)), ...THUMB_OFF.away),
    along = cosine(minus(world[THUMB.joint], world[THUMB.root]), minus(world[THUMB.tip], world[THUMB.joint]));
  return off * ramp(along, ...THUMB_OFF.along) > STRETCHED &&
    height(THUMB.tip) - height(INDEX) > THUMB_OFF.above * palm &&
    height(THUMB.tip) > Math.max(...[INDEX_TIP, INDEX_JOINT, THUMB.end].map(height));
}

/** Whether the thumb and the index finger make a ring. */
function isRing(world, index, middle) {
  const [tip, thumb, palm, wrist] = [INDEX_TIP, THUMB.tip, MIDDLE, WRIST].map((id) => world[id]),
    isTouched = lengthOf(minus(thumb, tip)) < RING.apart * lengthOf(minus(palm, wrist));
  return index.reach < RING.shorter * middle.reach && (isTouched || index.open < STRETCHED);
}
/** Whether the thumb lies across the palm. Beside an open hand, its tip is outside of the knuckles. */
function isThumbFolded(world) {
  const across = minus(world[LITTLE], world[INDEX]);
  return dot(minus(world[THUMB.tip], world[INDEX]), across) > FOLDED * dot(across, across);
}

function signByFingers(world, points) {
  const [index, middle, ring, little] = fingersOf(world),
    isUp = ({ open }) => open > STRETCHED;
  if (Math.max(index.open, middle.open, ring.open) < CURLED) return isThumbUp(world, points) ? 'thumb' : 'fist';
  if (isUp(middle) && isUp(ring) && isRing(world, index, middle)) return 'ok';
  if (!isUp(index)) return null;
  if (!isUp(middle)) return isUp(ring) ? null : isUp(little) ? 'foxSign' : 'point';
  if (!isUp(ring) || ring.reach < SHORTER * middle.reach) return 'peace';
  if (little.open < CURLED) return 'three';
  return isThumbFolded(world) ? 'four' : 'palm';
}

// The word of the model counts, unless the fingers say that it is a sign like that.
const nameOf = (named, own) => (named && !FINER[named]?.includes(own) ? named : own);

/**
 * What one hand in a picture does.
 *
 * @typedef {{
 *   points: { x: number, y: number }[], world: { x: number, y: number, z: number }[], name?: string, score?: number,
 * }} Hand its 21 landmarks in the picture and in space, and the sign that the model sees
 * @param {Hand} hand
 * @param {1 | -1} out the direction away from the body in the picture: 1 for the left hand of the person
 * @param {number} aspect the height of the picture by its width
 * @returns {{ sign: number, palm: number, direction: number, flat: number } | null} `sign` is its number in
 *   SIGNS, or 0 if it is none of them. `palm` is above 0 if the palm looks to the camera and below 0 for the
 *   back. `direction` is where the hand points in degrees: 0 is down, 90 away from the body and 180 up, and
 *   `flat` from 0 to 1 tells how much that counts.
 */
export function measureHand({ points: given, world: placed, name, score = 0 }, out, aspect) {
  if (given?.length !== POINTS || placed?.length !== POINTS) return null;
  const points = given.map(({ x, y }) => [x * out, y * aspect]),
    world = placed.map(({ x, y, z }) => [x, y, z]),
    [index, middle, little] = [INDEX, MIDDLE, LITTLE].map((id) => minus(points[id], points[WRIST])),
    sign = nameOf(score > SURE ? NAMED[name] : null, signByFingers(world, points)),
    along = minus(world[MIDDLE], world[WRIST]);
  return {
    sign: SIGNS.indexOf(sign) + 1,
    // With the palm to the camera, the thumb is on the side of the body while the fingers point up.
    palm: (index[0] * little[1] - index[1] * little[0]) / Math.max(1e-9, lengthOf(index) * lengthOf(little)),
    direction: Math.atan2(middle[0], middle[1]) * DEGREES,
    flat: ramp(Math.hypot(along[0], along[1]) / Math.max(1e-9, lengthOf(along)), ...FLAT),
  };
}

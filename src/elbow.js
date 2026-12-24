import { ascending, followArm, quantile, towards } from './arm-line.js';
import { clamp, mix, ramp } from './motion.js';
import { rad } from './skeleton.js';

// As in Live2D, an arm that bends is cut in two at the elbow, so that both parts of the sleeve keep their shape. They turn about
// the same place in the middle of the sleeve, with the forearm in front. On the inner side of the bend, one slides over the
// other, which looks like a crease. On the outer side, a small part of the skin opens like a fan and takes the outline around
// the elbow.

// The elbow of an arm that is painted straight is this far down.
const DOWN_THE_ARM = 0.405;
// The sleeve is measured so far above and below the elbow. This and the next one are shares of the way from the shoulder to the
// elbow. A sleeve may be much wider than the arm in it, and its last places on both sides may be dirt.
const AROUND = 0.095;
const WIDEST = 0.25;
const EDGE = 0.05;
// The hand may hold something up, for example a staff. Next to the upper arm it would break, as only the rest of it turns with
// the forearm. A piece belongs to it if the way there leads through the hand, so it is so many times longer than the straight
// one, and longer than so many upper arms. Dirt has only a few places. More than so many square pixels of it are too much.
const DETOUR = 1.6;
const BEYOND = 1.19;
const DIRT = 3;
const HELD = 600;
// The fan is between these directions in degrees: 0 points from the elbow to the outer side of the bend, and 90 down the arm.
// For the next few degrees, both pieces show the skin, which has turned as far as the forearm there. Near the elbow, that would
// be too narrow for a mesh, so it is at least so many pixels wide.
const FAN = [-30, 30];
const LAP = 9;
const LEAST_LAP = 4;
// On the inner side, the forearm goes on for so many pixels above the elbow and fades out there. This is less if the sleeve is
// narrow, as is the way from the elbow to its side on which that begins.
const FADE = 30;
const NARROW = [0.45, 0.36];
// The skin right at the elbow belongs to both pieces, or it would tear where all directions meet. These are pixels.
const HUB = [4, 2];
// Whatever is inside of a sleeve may only be where the forearm covers it, or it would shine through the soft edge.
const COVERED = [0.97, 1];

const smooth = (t) => t * t * (3 - 2 * t);

/** The direction from the elbow in which the two pieces of an arm that bends in one way stop to show the same skin. */
export function edgeOfShared({ down: [dx, dy] }, way) {
  const [below, out] = [Math.sin((FAN[1] + LAP) * rad), way * Math.cos((FAN[1] + LAP) * rad)];
  return [below * dx + out * dy, below * dy - out * dx];
}

// The direction halfway between two others.
function halfway([x, y], [u, v]) {
  const way = towards([0, 0], [x + u, y + v]);
  return way.some(Boolean) ? way : [0, 1];
}

// Something that the hand holds is next to the upper arm if it is above the end of the fan.
function isHeldUp({ pieces, step, upperArm, down, aside }) {
  const isAbove = (place) => down(place) < Math.abs(aside(place)) * Math.tan(FAN[1] * rad) + step,
    held = pieces.filter(({ members, way, detour, at }) =>
      members.length > DIRT && detour > DETOUR && way > BEYOND * upperArm && isAbove(at));
  return held.reduce((sum, { members }) => sum + members.length * step ** 2, 0) > HELD;
}

/**
 * Finds the elbow in the picture of an arm.
 * @param {[number, number][]} places where the arm can be seen, every so many pixels
 * @param {number} step
 * @param {[number, number]} joint its shoulder
 * @param {[number, number] | null} [chosen] where somebody wants the elbow to be
 * @returns where the elbow is `at`, which direction leads `down` the arm there, `half` of the width of the sleeve, and the place
 *   of the `hand`. An arm that `isWhole` has to turn in one piece, as it would break if it bent, or cannot bend any further.
 */
export function findElbow(places, step, joint, chosen = null) {
  if (!places.length) return { at: chosen ?? joint, down: [0, 1], half: 0, hand: joint, isWhole: !chosen };
  const { length, hand, corner, isFolded, arm, pieces } = followArm(places, step, joint),
    straight = towards(joint, hand).map((share, n) => joint[n] + share * DOWN_THE_ARM * length),
    [ex, ey] = chosen ?? straight.map((value, n) => mix(value, corner.at[n], corner.sure)),
    upperArm = Math.hypot(ex - joint[0], ey - joint[1]),
    [dx, dy] = halfway(towards(joint, [ex, ey]), towards([ex, ey], hand));
  // Seen from the elbow: how far down the arm a place is, and how far to one side.
  const down = ([x, y]) => (x - ex) * dx + (y - ey) * dy,
    aside = ([x, y]) => (x - ex) * dy - (y - ey) * dx,
    around = ascending(arm.filter((place) => Math.abs(down(place)) < AROUND * upperArm).map(aside)),
    middle = quantile(around, 0.5) ?? 0,
    [first, last] = [EDGE, 1 - EDGE].map((share) =>
      clamp(quantile(around, share) ?? 0, middle - WIDEST * upperArm, middle + WIDEST * upperArm)),
    across = (first + last) / 2;
  return {
    at: chosen ?? [ex + dy * across, ey - dx * across],
    down: [dx, dy],
    half: (last - first) / 2,
    hand,
    isWhole: !chosen && (isFolded || isHeldUp({ pieces, step, upperArm, down, aside })),
  };
}

/**
 * Cuts an arm in two at its elbow.
 * @param {{ at: [number, number], down: [number, number], half: number }} elbow
 * @param {number} way in which the forearm turns: 1 is clockwise, and -1 the other one
 * @returns how much of a place the two pieces show with `upperAt` and `foreAt`, and what is inside of the sleeve with `insideAt`.
 *   `shareAt` tells how much of the turn a place takes part in as a part of the upper arm. All of them go from 0 to 1.
 */
export function cutAt({ at: [ex, ey], down: [dx, dy], half }, way) {
  const [fade, soft] = NARROW.map((share) => clamp(share * half, 1, FADE));
  const seen = (x, y) => {
    const below = (x - ex) * dx + (y - ey) * dy,
      out = way * ((x - ex) * dy - (y - ey) * dx),
      away = Math.hypot(below, out);
    // the direction in which the upper arm ends
    const end = FAN[1] + clamp(LEAST_LAP / Math.max(1, away) / rad, LAP, 90 - FAN[1]);
    return { below, out, away, degrees: Math.atan2(below, out) / rad, end };
  };
  // Most places are so far down the arm that nobody has to look any closer.
  const whole = Math.tan((FAN[1] + LAP - 1) * rad);
  const foreAt = (x, y) => {
    if ((x - ex) * dx + (y - ey) * dy > whole * Math.max(0, way * ((x - ex) * dy - (y - ey) * dx))) return 1;
    const { below, out, away, degrees } = seen(x, y),
      hub = ramp(away, ...HUB);
    if (out > 0) return Math.max(hub, smooth(ramp(degrees, FAN[1], FAN[1] + LAP - 2)));
    return below >= 0 ? 1 : Math.max(hub, smooth(ramp(below, -fade, 0)) * smooth(ramp(-out, 0, soft)));
  };
  return {
    upperAt(x, y) {
      const { below, out, degrees, end } = seen(x, y);
      return out > 0 ? ramp(degrees, end, end - 2) : ramp(below, 2, 1);
    },
    foreAt,
    insideAt: (x, y) => ramp(foreAt(x, y), ...COVERED),
    shareAt(x, y) {
      const { degrees, end } = seen(x, y);
      // There is nothing to see beyond the lap, but a cell that is cut off there may have a corner anywhere.
      return smooth(degrees > end + 3 ? ramp(degrees, 180, end + 3) : ramp(degrees, ...FAN));
    },
  };
}

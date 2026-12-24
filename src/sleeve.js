import { towards } from './arm-line.js';
import { lines, spanOf, withInk } from './ink-mesh.js';
import { grid } from './mesh.js';
import { clamp, ramp } from './motion.js';
import { point, rad } from './skeleton.js';

// A wide sleeve hangs on the arm in it. Its wide side is always the lower one, so it slides around the forearm when that turns
// over. Below a raised forearm, it hangs down towards the elbow and slips back a little. While the arm moves, it swings.
//
// Every place of a sleeve is seen from its forearm: how far down it is from the elbow, and how far to the inner side. All lengths
// are shares of the way from the elbow to the wrist, unless they say something else.

// The sleeve is measured on so many lines across the forearm, which are between these two.
const LINES = 60;
const MEASURED = [-0.1, 0.9];
// The elbow holds the cloth next to it. From there to the opening, the cloth slides further and further along a straight line, as
// a curve would bend whatever is printed on it. Only over this length does the line start softly, so that there is no kink.
const FREED = 0.13;
// From here on, the opening may cut off one of its sides, so it is taken to go on as it did for so many lines before.
const OPENING = 0.67;
const BEFORE = 20;
// Each line takes part in the ones next to it, or an uneven outline would show up on the other side.
const EVEN = 4;
// Whatever is wider than this many times the arm in it can slip. It does so in full at the second value.
const WIDE = [1.5, 3];

// Directions of a forearm in degrees: 0 is down, 90 outwards and 180 up. Its inner side becomes the lower one between the first
// two, and the outer one between the others.
const INNER_BELOW = [-38, 38];
const OUTER_BELOW = [195, 245];
// A picture may show the wide side on top. The less of it is below there, the less it slides, or it would do so all at once.
const BELOW = 0.4;
// A forearm above the horizontal turns the cloth below it down by this many degrees for each one of its own, but not any further.
const LEVEL = 90;
const DROOP = 0.6;
const MOST_DROOP = 52;
// How much shorter a sleeve gets on an arm that points up, and the directions between which it slips.
const SLIP = 0.42;
const SLIPPING = [105, 165];
const LOOSE_END = 0.37;
// The cloth hangs from the sides of the arm, which are this share of its half away from the middle. It bends over this length.
const RIM = 0.85;
const BENT = 0.27;
// The sleeve is held by the elbow, and hangs freely down here.
const HELD = [-0.13, 0.9];
// The share of a swing that the cloth takes part in, and how many degrees of it there can be.
const SWING = 0.6;
const MOST_SWING = 40;
// Less than this makes no difference that anybody could see, and a sleeve that does not move is much quicker to draw.
const LEAST_SWING = 0.3;
const LEAST_TURN = 0.01;
// The size of the cells of its mesh in pixels.
const STEP = 15;

const smooth = (t) => t * t * (3 - 2 * t);
// How far something goes that starts softly.
const softly = (off, soft) => (off <= 0 ? 0 : off < soft ? off ** 2 / (2 * soft) : off - soft / 2);
// Leaves out what is too small, without a step.
const beyond = (value, least) => Math.sign(value) * Math.max(0, Math.abs(value) - least);

/**
 * How places of the stage are seen from a forearm at rest.
 * @param {[number, number]} elbow
 * @param {[number, number]} wrist
 * @param {number} side in which its arm is raised, -1 or 1
 */
export function createFrame(elbow, wrist, side) {
  const [ex, ey] = elbow,
    [ux, uy] = towards(elbow, wrist),
    [nx, ny] = [-side * uy, side * ux];
  return {
    length: Math.hypot(wrist[0] - ex, wrist[1] - ey),
    seen: ([x, y]) => [(x - ex) * ux + (y - ey) * uy, (x - ex) * nx + (y - ey) * ny],
    placeAt: (down, inwards) => [ex + down * ux + inwards * nx, ey + down * uy + inwards * ny],
  };
}

// How far the sleeve reaches to one side of the forearm.
function reachOf(isSolid, down, way, most) {
  let reach = 0;
  while (reach < most && isSolid(down, way * (reach + 1))) reach++;
  return reach;
}

const evened = (values) => values.map((_, i) => {
  let [sum, all] = [0, 0];
  for (let k = -EVEN; k <= EVEN; k++) {
    if (values[i + k] === undefined) continue;
    const share = EVEN + 1 - Math.abs(k);
    sum += values[i + k] * share;
    all += share;
  }
  return sum / all;
});

/**
 * Measures a sleeve in its picture.
 * @param {(down: number, inwards: number) => boolean} isSolid whether there is some cloth at a place
 * @param {number} length of the forearm in pixels
 * @param {(inner: number) => number} heldOn how far down the elbow holds the cloth on the inner side, 1, or on the outer one, -1
 * @returns `leanAt` tells by how many pixels the wide side is wider than the other one, which is less than 0 if that is the outer
 *   side. `reach` is how far it goes in all.
 */
export function measureSleeve(isSolid, length, heldOn) {
  const place = (i) => MEASURED[0] + (i / LINES) * (MEASURED[1] - MEASURED[0]),
    both = Array.from({ length: LINES + 1 }, (_, i) =>
      [1, -1].map((way) => reachOf(isSolid, place(i) * length, way, 0.9 * length))),
    own = both.map(([inner, outer]) => inner - outer),
    end = own.findIndex((_, i) => place(i) > OPENING) - 1,
    side = own.slice(0, end + 1).reduce((sum, value) => sum + value, 0) < 0 ? -1 : 1,
    // The other side may be wider here and there.
    known = own.map((value) => side * Math.max(0, side * value)),
    // Seen from a forearm that points down, only the narrow side of a sleeve is on the outer side of a bend.
    held = heldOn(-side),
    slope = (known[end] - known[end - BEFORE]) / BEFORE,
    leans = evened(known.map((value, i) => (i > end ? known[end] + slope * (i - end) : value))),
    widest = Math.max(...leans.map(Math.abs)),
    soft = FREED * length,
    freed = Math.max(1, softly(MEASURED[1] * length - held, soft));
  return {
    side,
    reach: Math.max(...both.slice(end - BEFORE, end + 1).map(([inner, outer]) => Math.max(inner, outer))),
    leanAt(down) {
      const at = clamp(((down / length - MEASURED[0]) / (MEASURED[1] - MEASURED[0])) * LINES, 0, LINES - 1e-9),
        i = Math.floor(at),
        lean = leans[i] + (leans[i + 1] - leans[i]) * (at - i);
      return Math.sign(lean) * Math.min(Math.abs(lean), (widest * softly(down - held, soft)) / freed);
    },
  };
}

// How much the wide side of a sleeve is below its forearm.
function belowAt(side, up) {
  const inner = smooth(ramp(up, ...INNER_BELOW)) * (1 - smooth(ramp(up, ...OUTER_BELOW)));
  return side > 0 ? inner : 1 - inner;
}

/**
 * How a sleeve hangs on a forearm that points in a direction.
 * @param {{ up: number, painted: number, swing: number }} forearm where it points and how it is painted, in degrees, and by how
 *   many of them the cloth is ahead of it
 * @param {{ side: number, reach: number, half: number, isLined: boolean }} sleeve `half` is the one of the arm in it. If that has
 *   no picture, a sleeve that slips would show a gap.
 * @param {number} amount from 0 to 1
 * @returns nothing if it looks like its picture
 */
export function hangOf({ up, painted, swing }, { side, reach, half, isLined }, amount = 1) {
  const before = belowAt(side, painted),
    turn = Math.max(0, before - belowAt(side, up)) / Math.max(before, BELOW),
    droop = Math.min(MOST_DROOP, DROOP * Math.max(0, Math.abs(up) - LEVEL)),
    slip = isLined ? SLIP * smooth(ramp(up, ...SLIPPING)) * ramp(reach / Math.max(1, half), ...WIDE) : 0,
    hang = {
      turn: amount * (beyond(turn, LEAST_TURN) / (1 - LEAST_TURN)),
      droop: amount * droop,
      slip: amount * slip,
      swing: amount * beyond(clamp(swing, -MOST_SWING, MOST_SWING), LEAST_SWING),
    };
  return Object.values(hang).some(Boolean) ? hang : null;
}

// What has to be known about a place of the cloth: where it is, how much wider the wide side is there, and how freely it hangs.
const clothAt = (down, inwards, length, leanAt) =>
  ({ down, inwards, lean: leanAt(down), free: smooth(ramp(down / length, ...HELD)) });

/**
 * Prepares a picture of the sleeve.
 * @param {ReturnType<import('./arm-picture.js').readPicture>} picture
 * @param {number[]} placed where the settings of its layer put it
 * @param {ReturnType<typeof createFrame>} frame
 * @param {(down: number) => number} leanAt
 * @returns nothing if the picture is empty
 */
export function layOutSleeve({ left, top, ink }, placed, { length, seen }, leanAt) {
  const [first, last] = [ink.findIndex(Boolean), ink.findLastIndex(Boolean)];
  if (first < 0) return null;
  const [from, to] = spanOf(ink),
    ys = lines(top + Math.max(1, first - 1), top + last + 2, STEP),
    mesh = withInk(grid({ xs: lines(left + from, left + to, STEP), ys }), ink, [left, top]),
    cloth = mesh.uv.map((place) => clothAt(...seen(point(placed, ...place)), length, leanAt));
  return { mesh, cloth };
}

// Tells where the forearm and the way in which its sleeve hangs put a place of the cloth.
function putCloth({ turn, droop, slip, swing }, { length, placeAt }, half, bone) {
  const rim = RIM * half;
  return ({ down, inwards, lean, free }) => {
    const slid = inwards - turn * lean,
      way = slid < 0 ? -1 : 1,
      off = Math.abs(slid) - rim,
      loose = softly(off, BENT * length) * free,
      angle = (droop - way * SWING * swing) * rad,
      hung = down - Math.sin(angle) * loose,
      aside = off - (1 - Math.cos(angle)) * loose + rim;
    return point(bone, ...placeAt(hung * (1 - slip * smooth(ramp(hung / length, 0, LOOSE_END))), way * aside));
  };
}

/**
 * Moves the mesh of a sleeve with its forearm.
 * @param {NonNullable<ReturnType<typeof layOutSleeve>>} sleeve
 * @param {{ turn: number, droop: number, slip: number, swing: number }} hang
 * @param {ReturnType<typeof createFrame>} frame
 * @param {number} half of the arm in the sleeve
 * @param {number[]} bone of the forearm
 */
export const hangSleeve = ({ mesh, cloth }, hang, frame, half, bone) =>
  ({ ...mesh, vertices: cloth.map(putCloth(hang, frame, half, bone)) });

/** A line of four places from the elbow down the wide side of a sleeve, which shows how it hangs. */
export function lineOf({ frame, side, reach, half, leanAt }, hang, bone) {
  const put = putCloth(hang ?? { turn: 0, droop: 0, slip: 0, swing: 0 }, frame, half, bone);
  return [0, 0.3, 0.6, 0.9].map((share) => put(clothAt(share * frame.length, share * side * reach, frame.length, leanAt)));
}

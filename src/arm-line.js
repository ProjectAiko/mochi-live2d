import { ramp } from './motion.js';
import { createMap } from './ways.js';

// Follows the picture of an arm from the shoulder to the hand, as many arms are painted with a bent elbow.

// The arm is looked at in pieces, which are so long. Whatever hangs together there is one of them.
const PIECE = 24;
// A piece that is thinner than this, or than half of a usual one, is no part of the arm, but something in the hand or dirt.
const THIN = 24;
// The arm ends where nothing else of it follows for so many pixels, but not before this share of its picture, as the upper arm
// may be hidden. It is never longer than so many pixels, as the hand may hold something wide.
const GAP = 84;
const ARM = 1 / 3;
const LONGEST = 709;
// The hand is at the end of the arm.
const HAND = 0.88;
// The corner of an elbow is between these shares of the way to the hand, and no further from the shoulder than so many pixels.
const CORNER = [0.25, 0.75];
const FURTHEST = 410;
// How far a corner has to be off the straight line, by the width of the arm. A sleeve that hangs down is off by less.
const OFF = [0.5, 0.9];
// The skin is round there, so the pieces next to the corner are off by nearly as much.
const NEARLY = 0.9;
// An arm may also be furthest off where the search for a corner begins or ends. That is no elbow, but a shoulder next to its
// joint, or a hand that holds a sword. So a corner has to be further inside, by these shares of the way.
const INSIDE = [0.05, 0.1];
// How much longer the way along an arm is than the straight one, once its hand is in front of the chest. A few places at the end
// do not count.
const FOLDED = 1.25;
const MOST = 0.98;

export const quantile = (sorted, share) => sorted[Math.floor(share * (sorted.length - 1))];
export const ascending = (values) => Float64Array.from(values).sort();
const sumOf = (values) => values.reduce((sum, value) => sum + value, 0);
const meanOf = (places) => [0, 1].map((n) => sumOf(places.map((place) => place[n])) / places.length);

/** The direction from one place to another. */
export function towards([x, y], [u, v]) {
  const away = Math.max(1e-6, Math.hypot(u - x, v - y));
  return [(u - x) / away, (v - y) / away];
}

// How long the way to the end of the arm is.
function lengthOf(arm, ways) {
  let last = 0,
    passed = 0;
  for (const { way, members } of arm) {
    if (way - last > GAP && passed > ARM * ways.length) break;
    last = way;
    passed += members.length;
  }
  // The very end may be too short for a piece of its own. All of the arm may be far away from the shoulder, if its layer has been
  // moved there.
  const inside = ways.filter((way) => way < last + PIECE);
  return Math.max(arm[0].way, Math.min(LONGEST, inside.reduce((most, way) => Math.max(most, way), 0)));
}

// Where a painted arm bends, and how sure that is. Nothing between the shoulder and the hand is further off their line.
function cornerOf(arm, length, [jx, jy], hand) {
  const [from, to] = [CORNER[0] * length, Math.min(CORNER[1] * length, FURTHEST)],
    [dx, dy] = towards([jx, jy], hand),
    pieces = arm.filter(({ way, at: [x, y] }) => way > from && way < to && (x - jx) * dx + (y - jy) * dy > 0),
    offs = pieces.map(({ at: [x, y] }) => Math.abs((y - jy) * dx - (x - jx) * dy)),
    most = Math.max(0, ...offs),
    weights = pieces.map(({ members }, n) => members.length * Math.max(0, offs[n] - NEARLY * most)),
    all = sumOf(weights);
  if (!all) return { at: [jx, jy], sure: 0 };
  const weighted = (valueOf) => sumOf(pieces.map((piece, n) => weights[n] * valueOf(piece))) / all,
    width = Math.max(THIN, weighted((piece) => piece.width)),
    way = weighted((piece) => piece.way);
  return {
    at: [weighted(({ at }) => at[0]), weighted(({ at }) => at[1])],
    sure: ramp(most / width, ...OFF) * ramp(Math.min(way - from, to - way) / length, ...INSIDE),
  };
}

/**
 * @param {[number, number][]} places where an arm can be seen in its picture, every so many pixels
 * @param {number} step
 * @param {[number, number]} joint its shoulder
 * @returns `length` is the way to the `hand`. `corner` tells where the arm is painted bent, and how `sure` that is from 0 to 1.
 *   An arm that `isFolded` has its hand back at the shoulder. `arm` has all places of it, and `pieces` also those of whatever the
 *   hand holds: where they are, how long the way to them is, and how much longer that is than the straight one.
 */
export function followArm(places, step, joint) {
  const map = createMap(places, step),
    ways = map.waysFrom(joint),
    detourOf = (way, [x, y]) => way / Math.max(step, Math.hypot(x - joint[0], y - joint[1]));
  const pieces = map.piecesOf(ways.map((way) => Math.floor(way / PIECE))).map((members) => {
    const at = meanOf(members.map((i) => places[i])),
      way = sumOf(members.map((i) => ways[i])) / members.length;
    return { members, at, way, detour: detourOf(way, at), width: (members.length * step ** 2) / PIECE };
  });
  const usual = sumOf(pieces.map(({ members, width }) => members.length * width)) / places.length,
    thick = pieces.filter(({ width }) => width >= Math.min(THIN, usual / 2)).sort((a, b) => a.way - b.way),
    length = lengthOf(thick, ways),
    arm = thick.flatMap(({ members }) => members).filter((i) => ways[i] <= length);
  // What is further down the arm than a share of it. There may be nothing if all of the picture is tiny.
  const beyond = (share) => {
    const far = arm.filter((i) => ways[i] >= share * length);
    return far.length ? far : arm;
  };
  const hand = meanOf(beyond(HAND).map((i) => places[i])),
    detours = beyond(1 / 2).map((i) => detourOf(ways[i], places[i]));
  return {
    length,
    hand,
    corner: cornerOf(thick, length, joint, hand),
    isFolded: quantile(ascending(detours), MOST) > FOLDED,
    arm: arm.map((i) => places[i]),
    pieces,
  };
}

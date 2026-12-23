import { mix, ramp } from './motion.js';

// Landmarks of the pose model. Left and right are those of the person, whose
// left is on the right of a picture that is not mirrored.
const SIDES = {
  Left: { shoulder: 11, elbow: 13, wrist: 15, out: 1 },
  Right: { shoulder: 12, elbow: 14, wrist: 16, out: -1 },
};
const NOSE = 0,
  EARS = [7, 8],
  // The nose, the eyes, the ears and the corners of the mouth.
  HEAD = [0, 2, 5, 7, 8, 9, 10],
  SHOULDERS = [11, 12],
  HIPS = [23, 24],
  POINTS = 33;
const DEGREES = 180 / Math.PI;
// The width of the shoulders tells how large somebody is in the picture. Seen
// from the side they cover each other, but they are this share of the torso.
const SHOULDERS_BY_TORSO = 0.7;
// Nobody is this small. It keeps a division from failing.
const TINY = 1e-4;
// Joints that are less certain than this are not there.
const LEAST = 0.5;
// In between, a joint counts more and more.
const SURE = [0.3, 0.6];
const SURE_HIPS = [0.5, 0.8];
// An arm that points to the camera is too short to have a direction. Most of
// those belong to somebody whose elbows hang down at about this angle.
const HANGING = 12;
// How much closer to the shoulders the ears come when a nod lowers the nose.
const NOD = 0.6;

const smooth = (x) => x * x * (3 - 2 * x);
const distance = (a, b) => Math.hypot(a.x - b.x, a.y - b.y);
const between = ([a, b]) => ({ x: (a.x + b.x) / 2, y: (a.y + b.y) / 2, score: Math.min(a.score, b.score) });
// An arm that goes beyond upright counts on instead of starting from the other end.
const upwards = (angle) => (angle < -120 ? angle + 360 : angle);
const angleOf = ([out, down]) => upwards(Math.atan2(out, down) * DEGREES);

// How far an arm is raised to the side: 0 hangs down, 90 is level and 180 points
// up. The character has stiff arms, so a hand that is higher than its elbow
// raises all of it. One that is lower or in front of the body changes nothing.
function armOf(shoulder, elbow, wrist, out, unit) {
  const elbowSeen = ramp(elbow.score, ...SURE),
    handSeen = ramp(wrist.score, ...SURE);
  if (!elbowSeen && !handSeen) return { lift: null, hand: 0 };
  const from = ({ x, y }) => [((x - shoulder.x) * out) / unit, (y - shoulder.y) / unit],
    [e, w] = [elbow, wrist].map(from),
    upperArm = Math.hypot(...e),
    upper = mix(HANGING, angleOf(e), elbowSeen * ramp(upperArm, 0.15, 0.4)),
    reach = upperArm + Math.hypot(w[0] - e[0], w[1] - e[1]),
    share = handSeen * smooth(ramp(w[0], -0.05, 0.3)) * ramp(reach, 0.4, 0.8);
  return {
    lift: upper + Math.max(0, angleOf(w) - upper) * share,
    // Whether the hand is up next to the head, where a wave goes back and forth.
    hand: handSeen * ramp(w[1], 0.6, 0.3) * ramp(w[0], 0.8, 0.4),
  };
}

/**
 * What a body does, in numbers that do not depend on how far away it is. What
 * cannot be seen is null. Angles are in degrees, and a lean is positive to the
 * right of the person, which is the right of a mirror.
 *
 * @param {{x: number, y: number, visibility?: number}[] | null | undefined} points
 *   what the pose model found in the picture
 * @param {number} aspect the height of the picture by its width
 * @returns {{
 *   size: number, headX: number, headY: number,
 *   tilt: number, axis: number, hips: number,
 *   liftLeft: number | null, liftRight: number | null,
 *   handLeft: number, handRight: number,
 *   neckLeft: number | null, neckRight: number | null,
 * } | null} `size` is the width of the shoulders and `head` the middle of the head,
 *   both by the width of the picture. `tilt` is the lean by the shoulders, `axis`
 *   the one by the hips, and `hips` tells how sure those are. Null without a body.
 */
export function measureBody(points, aspect = 0.75) {
  if (points?.length !== POINTS) return null;
  const at = (id) => ({ x: points[id].x, y: points[id].y * aspect, score: points[id].visibility ?? 1 });
  const [left, right] = SHOULDERS.map(at),
    top = between([left, right]),
    bottom = between(HIPS.map(at)),
    unit = Math.max(distance(left, right), distance(top, bottom) * SHOULDERS_BY_TORSO);
  if (top.score < LEAST || unit < TINY) return null;

  // Seen from the side the line of the shoulders has no direction.
  const across = left.x - right.x,
    tilt = Math.atan2(right.y - left.y, Math.max(TINY, across)) * DEGREES * ramp(across / unit, 0.3, 0.6),
    axis = Math.atan2(bottom.x - top.x, bottom.y - top.y) * DEGREES,
    hips = ramp(bottom.score, ...SURE_HIPS);

  const down = mix(tilt, axis, hips) / DEGREES,
    along = (a, b) => ((b.x - a.x) * Math.sin(down) + (b.y - a.y) * Math.cos(down)) / unit,
    [ears, nose] = [between(EARS.map(at)), at(NOSE)],
    isHeadSeen = Math.min(ears.score, nose.score) >= LEAST,
    neckTo = (shoulder) => (isHeadSeen ? along(ears, shoulder) + NOD * along(ears, nose) : null);
  const head = HEAD.map(at),
    middle = (key) => head.reduce((sum, joint) => sum + joint[key], 0) / head.length;
  const body = {
    size: unit, headX: middle('x'), headY: middle('y'),
    tilt, axis, hips, neckLeft: neckTo(left), neckRight: neckTo(right),
  };
  for (const [side, { shoulder, elbow, wrist, out }] of Object.entries(SIDES)) {
    const { lift, hand } = armOf(at(shoulder), at(elbow), at(wrist), out, unit);
    body['lift' + side] = lift;
    body['hand' + side] = hand;
  }
  return body;
}

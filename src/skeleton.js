import { blendTurn, localFace } from './turns.js';
import { crownReveal, EAR_REVEAL } from './skull.js';
// Matrices map model-space bind coordinates to the current pose.
// A local rotation is expressed around its joint in the bind pose.
export const rad = Math.PI / 180;
export const ARMS = ['armR', 'armL'];
// The joints that the settings of a layer can place in its picture.
export const JOINTS = { armR: 'elbow', armL: 'elbow', handR: 'wrist', handL: 'wrist' };
export const rigControls = [
  ['depth', '顔の立体感', 0, 1.25, 1],
  ['rear', '後髪の視差', 0, 1.25, 1],
  ['shade', '顔の陰影', 0, 1.5, 1],
  ['follow', '首の追従', 0, 1, 0.65],
  ['armR', '右腕角度', -6, 6, 0],
  ['armL', '左腕角度', -6, 6, 0],
  ['earR', '右耳角度', -14, 14, 0],
  ['earL', '左耳角度', -14, 14, 0],
  ['jawLift', '顎の変形', 0, 1, 0.75],
  ['jawShadow', '顎下の陰影', 0, 1, 0.85],
  ['jawFade', '輪郭のぼかし', 0, 1, 0.68],
  ['crownCover', '後髪カバー', 0, 1, 1],
  ['sleeve', '袖の垂れ', 0, 1, 1],
];
export const defaults = Object.fromEntries(
  rigControls.map(([key, , , , v]) => [key, v]),
);
export function readRig(input) {
  const result = {};
  for (const [key, , min, max] of rigControls) {
    const added = ['rear','shade','jawLift','jawShadow','jawFade','crownCover','sleeve'].includes(key);
    // Older saves used one slider for all three effects.
    if ((key === 'jawShadow' || key === 'jawFade') && input?.[key] === undefined) {
      result[key] = defaults[key] * (input?.jawLift ?? 1);
      continue;
    }
    const value =
      added && input?.[key] === undefined ? defaults[key] : input?.[key];
    if (!Number.isFinite(value) || value < min || value > max)
      throw Error('error.rig');
    result[key] = value;
  }
  return result;
}
const identity = [1, 0, 0, 1, 0, 0];
export function point([a, b, c, d, e, f], x, y) {
  return [a * x + c * y + e, b * x + d * y + f];
}
/** Where a place was before a matrix has moved it. */
export function pointBefore([a, b, c, d, e, f], x, y) {
  const size = a * d - b * c;
  return [(d * (x - e) - c * (y - f)) / size, (a * (y - f) - b * (x - e)) / size];
}
/** The matrix that leads from places before one matrix to the ones before another. */
export function between(from, to) {
  const [[e, f], [a, b], [c, d]] = [[0, 0], [1, 0], [0, 1]].map((place) => pointBefore(to, ...point(from, ...place)));
  return [a - e, b - f, c - e, d - f, e, f];
}
/** One matrix that does what the second one does, and then the first one. */
export function compose([a, b, c, d, e, f], [u, v, w, z, x, y]) {
  return [
    a * u + c * v,
    b * u + d * v,
    a * w + c * z,
    b * w + d * z,
    a * x + c * y + e,
    b * x + d * y + f,
  ];
}
function local([x, y], [angle = 0, dx = 0, dy = 0, sx = 1, sy = 1] = []) {
  const cos = Math.cos(angle),
    sin = Math.sin(angle),
    a = cos * sx,
    b = sin * sx,
    c = -sin * sy,
    d = cos * sy;
  return [a, b, c, d, x + dx - a * x - c * y, y + dy - b * x - d * y];
}
/** A bone after it has turned about a place of the picture. */
export const turnedAbout = (bone, place, degrees) => compose(bone, local(place, [degrees * rad]));
/** A bone on which everything has become narrower on both sides of a line, which leads through a place in some direction. */
export const narrowedAlong = (bone, [x, y], [dx, dy], share) => {
  const [a, b, d] = [share + (1 - share) * dx * dx, (1 - share) * dx * dy, share + (1 - share) * dy * dy];
  return compose(bone, [a, b, b, d, x - a * x - b * y, y - b * x - d * y]);
};
// The settings of a layer move its picture before any bone does.
export function layerMatrix({ x, y, width, height }, patch) {
  const scale = patch?.scale ?? 1;
  return local(
    [x + width * (patch?.pivotX ?? 0.5), y + height * (patch?.pivotY ?? 0.5)],
    [(patch?.rotation ?? 0) * rad, patch?.x || 0, patch?.y || 0, scale, scale],
  );
}
export function solveBones(skeleton, channels) {
  const matrices = {};
  for (const { id, parent, start } of skeleton) {
    const parentMatrix = parent ? matrices[parent] : identity;
    if (!parentMatrix || matrices[id]) throw Error('Invalid bone order or name ' + id);
    matrices[id] = compose(parentMatrix, local(start, channels[id]));
  }
  return matrices;
}
// Shared attachment for the top of the skull. Ear pivots and the roots of
// the front and rear hair inherit this shift before secondary motion; the
// hair takes the full crown reveal, the ear pivots EAR_REVEAL of it.
export function crownOffset(p, rig = defaults) {
  const [x, y] = blendTurn(p.yaw, p.pitch).crown;
  return [x * rig.depth, y - EAR_REVEAL * crownReveal(p, 0)];
}
// Yaw leans both ears together. Nod flexes them away from each other.
export function earMotion(motion, side, joint) {
  const spread = motion.earSpread?.[joint] ?? 0;
  return motion.ears[joint] + (side === 'R' ? -spread : spread);
}
// How many pixels a full shrug lifts a shoulder.
const SHRUG = 28;
export function poseBones(doc, p, motion, rig = defaults) {
  const yaw = Math.sin(p.yaw * rad),
    pitch = Math.sin(p.pitch * rad),
    roll = p.roll * rad,
    lean = (p.lean ?? 0) * rad;
  const spineAngle = 0.03 * yaw,
    neckAngle = roll * 0.24 * rig.follow;
  // A head may be larger or smaller than the body it is on. Then it also moves by more or less.
  const { headUnit = 1 } = doc, [crownX, crownY] = crownOffset(p, rig).map((shift) => shift * headUnit);
  const key = blendTurn(p.yaw, p.pitch);
  const channels = {
    waist: [lean],
    chest: [spineAngle, 0, -17 * p.breath],
    neck: [neckAngle, yaw * 4 * rig.follow, 0],
    // People keep their head level when they lean.
    head: [roll - spineAngle - neckAngle - lean, 4 * yaw * headUnit, 14 * pitch * headUnit],
  };

  for (const side of ['L', 'R']) {
    const d = side === 'R' ? -1 : 1;
    channels['arm' + side] = [
      rig['arm' + side] * rad -
        d * (p.breath * 0.024 + motion.skirt[3] * 0.0005 + (p['arm' + side] ?? 0) * rad) -
        spineAngle * 0.7,
      0,
      0,
      1 - yaw * yaw * 0.14,
      1,
    ];
    // A turn carries both tips in the same direction. The spring can bend
    // the tips, but cannot pull either pivot off the crown.
    // Keep the ear pivots on the skull. The nearer ear opens slightly
    // while perspective shortens the one behind the parting.
    const far = Math.max(0, 2 * d * yaw) ** 2 * rig.depth;
    const near = Math.max(0, -2 * d * yaw) ** 2 * rig.depth;
    channels['ear' + side] = [
      rig['ear' + side] * rad +
        key.earTilt * rig.depth +
        d * key.spread +
        0.05 * Math.tanh(earMotion(motion, side, 2) / 6) +
        (d < 0 ? -p.wink * 0.105 : 0),
      crownX,
      crownY,
      1 - 0.16 * far + 0.03 * near,
      1 - 0.083 * far + 0.034 * near - Math.max(0, key.spread) * 0.6,
    ];
  }
  const matrices = solveBones(doc.skeleton, channels);
  // The arm art completes the torso outline. Move each shoulder joint with
  // the same skin deformation while preserving its own rotation and scale.
  for (const id of ARMS) {
    const [x, y] = doc.pivots[id];
    const arm = matrices[id];
    const [u, v] = point(arm, x, y);
    const [tx, ty] = skinTorso(matrices, x, y, p, rig, key);
    arm[4] += tx - u;
    arm[5] += ty - v;
  }
  return matrices;
}
const smooth = (t) => (t <= 0 ? 0 : t >= 1 ? 1 : t * t * (3 - 2 * t));
export function weights(y) {
  const top = smooth((568 - y) / 66),
    shoulders = smooth((925 - y) / 228);
  return [1 - shoulders, shoulders - top, top];
}
// How far a shrug lifts a place on the torso: most on the shoulders, and nothing
// below the armpits or on the neck.
function shrugAt(x, y, p) {
  const share = (x < 875 ? p.shrugR : p.shrugL) ?? 0;
  if (!share) return 0;
  return share * SHRUG * smooth((Math.abs(x - 875) - 49.5) / 93.5) * smooth((700 - y) / 110);
}
// Looking down tucks the chin in front of the neck, so the neck follows
// only part of a downward chin shift.
const NECK_TUCK = 0.4;
export function skinTorso(
  matrices,
  x,
  y,
  p,
  rig = defaults,
  key = blendTurn(p.yaw, p.pitch),
  motion = null,
) {
  const [waist, chest, neck] = weights(y);
  const a = point(matrices.waist, x, y);
  const turn = p.yaw / 30;
  const shoulder = smooth((835 - y) / 235);
  const bustY = smooth((y - 602) / 72) * (1 - smooth((y - 742) / 56));
  const bustX = Math.exp(-(((x - 875) / 130) ** 2));
  const bustW = motion?.bust ? bustY * bustX : 0;
  const bustDx = bustW
    ? bustW * (0.28 * motion.bust[2] + 0.45 * motion.bust[3])
    : 0;
  const bustDy = bustW
    ? bustW *
      (0.35 * (motion?.lift?.bust?.[2] ?? 0) +
        0.55 * (motion?.lift?.bust?.[3] ?? 0) -
        4.5 * p.breath)
    : 0;
  const b = point(
    matrices.chest,
    875 +
      (x - 875) *
        (1 + 0.012 * p.breath + 0.028 * p.breath * bustW - 0.04 * turn * turn * shoulder) -
      CHEST_TURN * turn * Math.abs(x - 875) * shoulder +
      key.shoulder *
        shoulder *
        (1 - 0.6 * Math.min(1, Math.abs(x - 875) / 165)) +
      bustDx,
    y + (x - 875) * turn * 0.018 * shoulder + bustDy - shrugAt(x, y, p),
  );
  // Blend the nape into the collar over the whole neck, keeping its
  // upper sides parallel under the jaw instead of tapering to a point.
  const taper = smooth((544 - y) / 65);
  const n = point(
    matrices.neck,
    x -
      (x - 875) * 0.046 * taper +
      key.chin[0] * (0.66 * rig.follow + 0.20 * taper * rig.depth),
    y - 12 * smooth((512 - y) / 31) + 0.76 * key.chin[1] * (key.chin[1] > 0 ? NECK_TUCK : 1),
  );
  return [
    waist * a[0] + chest * b[0] + neck * n[0],
    waist * a[1] + chest * b[1] + neck * n[1],
  ];
}
export function projectFace(matrices, x, y, p, rig = defaults) {
  return point(matrices.head, ...localFace(x, y, p, rig.depth));
}
// Horizontal eye compression at sin(yaw)^2 = 1 (scaled by depth).
const EYE_FAR_SQUEEZE = 0.78;
const EYE_NEAR_SQUEEZE = 0.22;
// Slight torso turn: the far shoulder narrows, the near one widens.
const CHEST_TURN = 0.03;
export function featureFrame(anchor, p, rig = defaults, eye = false) {
  const [x, y] = anchor;
  const [u, v] = localFace(x, y, p, rig.depth);
  const yaw = Math.sin(p.yaw * rad) * rig.depth;
  const side = Math.sign(x - 874) * yaw;
  const far = Math.max(0, side),
    near = Math.max(0, -side);
  // The far eye foreshortens strongly; the near eye only slightly.
  const width = eye
    ? 1 -
      (EYE_FAR_SQUEEZE * far * far + EYE_NEAR_SQUEEZE * near * near) /
        Math.max(1, rig.depth)
    : 1 - 0.12 * yaw * yaw;
  return [width, 0, 0, 1, u - width * x, v - y];
}

import { grid } from './mesh.js';
import { clamp, mix, ramp } from './motion.js';
import { point, rad } from './skeleton.js';

// The torso was cut off along the arms, so an arm that only turned would tear away from it. As in Live2D, the skin around the
// joint is glued to the torso on one side and to the sleeve on the other, and bends in between.

// Directions from the joint in degrees: 0 points to the neck, 90 down, 180 away from the body and 270 up. Below the arm, skin
// passes from the torso to the arm between the first two. Over the shoulder it passes back between the last two, up to the strap.
const UNDER_ARM = [-20, 45];
const OVER_SHOULDER = [124, 304];
// The muscle of a raised arm swells by this many pixels. Without it, the outline would have a sharp bend.
const SWELL = 6;
// So many pixels below the joint, the arm begins to move in one piece, and does so completely.
const SLEEVE = [28, 70];
// Further away from the joint than this, the direction alone decides how much a place moves, or a wide sleeve would fold over.
const FAR = 115;
// Closer to the joint than this, the skin turns half as far as the arm, or it would tear where all directions meet.
const CLOSE = 16;
// Skin that is glued to the torso is held at most this many pixels above the joint, as the torso moves with the neck further up.
const COLLAR = 40;
// The skin around the joint of an arm that hangs down is closer to it than this. If anything further away stays behind when the
// arm turns, it is the hand of an arm that waves, for example, or that is stretched out. The shoulder lets go of such an arm.
const SHOULDER = [120, 160];
// A small share of the places of an arm may be anywhere, as there is often some dirt around a part that was cut out of a picture.
const DIRT = 0.01;
// The two pieces of an arm overlap by so many rows, or their edges would show when the picture is made smaller or larger.
const OVERLAP = 12;
// The size of the cells of a mesh, and how many of them it may have along a side. Those of stiff rows may be higher, but long
// slivers would take much longer to draw without a graphics card.
const STEP = 5;
const STIFF_STEP = 15;
const MOST_CELLS = 48;

// Goes from 0 to 1 at an even pace, with a soft start and a soft end.
const SOFT = 0.35;
function glide(t) {
  if (t > 1 - SOFT) return 1 - glide(1 - t);
  return t < SOFT ? (t * t) / (2 * SOFT * (1 - SOFT)) : (t - SOFT / 2) / (1 - SOFT);
}

// How a place on the stage follows an arm: the share of the turn that it takes part in, and the share by which its distance from
// the joint grows when the arm is raised. side is the direction in which that happens, -1 or 1.
function bendAt([jx, jy], side, [x, y]) {
  const inwards = (jx - x) * side,
    down = y - jy,
    away = Math.max(1, Math.hypot(inwards, down)),
    near = Math.min(1, away / CLOSE),
    angle = Math.atan2(down, inwards) / rad,
    way = angle < OVER_SHOULDER[1] - 360 ? angle + 360 : angle,
    over = ramp(way, ...OVER_SHOULDER),
    skin = 1 - glide(ramp(down / Math.max(1, away / FAR), ...SLEEVE)),
    held = over > 0 ? glide(over) : 1 - glide(ramp(way, ...UNDER_ARM));
  return {
    share: mix(0.5, 1 - held * skin, near),
    swell: (SWELL * near * skin * Math.sin(Math.PI * over) ** 2) / away,
  };
}

// How every place of a picture follows the arm once the settings of its layer have put it somewhere. Any part of the picture may
// be at the joint there.
const createBend = (placed, joint, side) => (x, y) => {
  const place = point(placed, x, y);
  return { place, ...bendAt(joint, side, place) };
};

/**
 * How much a shoulder holds on to an arm, from 0 to 1. It lets go of one that has anything far away that would stay behind when
 * the arm turns, apart from dirt. A place counts in full if it misses a quarter of the turn or more, and less if it misses less.
 * If nothing at all would stay behind, no part of the arm is at the shoulder.
 * @param {ReturnType<import('./arm-picture.js').readPicture>} picture
 * @param {number[]} placed where the settings of its layer put that picture
 */
export function holdOf({ left, top, ink, samples }, placed, joint, side) {
  const bendOf = createBend(placed, joint, side),
    staysBehind = (row, v) => !!row && row.some((u) => bendOf(left + u, top + v).share < 1);
  if (!ink.some(staysBehind)) return 0;
  const reaches = Float64Array.from(samples, (sample) => {
    const { place: [x, y], share } = bendOf(...sample);
    return Math.hypot(x - joint[0], y - joint[1]) * Math.min(1, 4 * (1 - share));
  });
  return 1 - ramp(reaches.sort().at(-1 - Math.floor(DIRT * reaches.length)) ?? Infinity, ...SHOULDER);
}

function lines(from, to, step = STEP) {
  const count = clamp(Math.ceil((to - from) / step), 1, MOST_CELLS);
  return Array.from({ length: count + 1 }, (_, i) => from + (i * (to - from)) / count);
}

// Cuts an arm in two pieces, which both have the rows of the overlap. The bending one lies on top and fades out there, before the
// last row, which painters leave out. The other one is as strong as it takes for both to look like the picture, even if they can
// be seen through.
function cut({ width, height, data }, seam, opacity) {
  const end = Math.min(seam + OVERLAP, height),
    upper = data.slice(0, end * width * 4),
    lower = data.slice(seam * width * 4, end * width * 4);
  for (let i = 3; i < lower.length; i += 4) {
    const row = Math.floor(i / 4 / width) + 0.5,
      kept = Math.max(0, 1 - (row / (OVERLAP - 1)) ** 2),
      covered = (kept * opacity * lower[i]) / 255;
    upper[upper.length - lower.length + i] *= kept;
    if (covered < 1) lower[i] *= (1 - kept) / (1 - covered);
  }
  return { upper: { width, height: end, data: upper }, lower: { width, height: end - seam, data: lower } };
}

// How the corners of a mesh follow the arm. holdAt tells how much the shoulder holds on to a row, and shareAt how much of the
// turn of the forearm a place takes part in.
function skinOf({ uv }, bendOf, [jx, jy], side, holdAt, shareAt = () => 0) {
  return uv.map(([u, v]) => {
    const { place, share, swell } = bendOf(u, v),
      [x, y] = place,
      held = holdAt(v),
      // the nearest place of the torso that holds on to the arm
      glued = [side < 0 ? Math.max(x, jx) : Math.min(x, jx), Math.max(y, jy - COLLAR)];
    return { place, glued, share: 1 - (1 - share) * held, swell: swell * held, fore: shareAt(u, v) };
  });
}

const spanOf = (ink) => {
  const columns = ink.flatMap((row) => row ?? []);
  return [Math.min(...columns) - 1, Math.max(...columns) + 1];
};

/**
 * Prepares an arm that is straight. The skin around its shoulder bends, and all rows below the seam move in one piece.
 * @returns nothing if there is no such skin
 */
export function layOutArm({ left, top, source, ink }, held, placed, joint, side, opacity) {
  const bendOf = createBend(placed, joint, side),
    isStiff = (v) => (ink[v] ?? []).every((u) => bendOf(left + u, top + v).share === 1);
  let seam = held ? ink.length : 0;
  while (seam > 0 && isStiff(seam - 1)) seam--;
  if (!seam) return null;
  const { upper, lower } = cut(source, seam, opacity),
    [from, to] = spanOf(ink.slice(0, upper.height)),
    mesh = grid({ xs: lines(left + from, left + to), ys: [...lines(top + 1, top + seam), top + upper.height] }),
    // Where the stiff part lies below the seam, the empty corners of its cells have to be stiff as well.
    end = ink.slice(seam).some(Boolean) ? top + seam : Infinity;
  return { seam, upper, lower, mesh, skin: skinOf(mesh, bendOf, joint, side, (v) => (v < end ? held : 0)) };
}

// The rows of a mesh between two others. They are close to each other wherever the arm bends.
function rowsBetween(first, last, isStiff) {
  const rows = [first];
  for (let from = first, to; from < last; from = to) {
    to = from + 1;
    while (to < last && isStiff(to) === isStiff(from)) to++;
    rows.push(...lines(from, to, isStiff(from) ? STIFF_STEP : STEP).slice(1));
  }
  return rows;
}

// The part of a mesh that has something to show. An arm stands off, so there is much space around it.
function withInk({ uv, triangles }, ink, [left, top]) {
  const isInked = (corners) => {
    const [us, vs] = [0, 1].map((n) => corners.map((i) => uv[i][n])),
      // A soft edge reaches a little further than its pixels.
      [from, to] = [Math.min(...us) - left - 1, Math.max(...us) - left + 1];
    return ink
      .slice(Math.max(0, Math.floor(Math.min(...vs) - top) - 1), Math.ceil(Math.max(...vs) - top) + 1)
      .some((row) => row && row[0] < to && row[1] > from);
  };
  const inked = triangles.filter(isInked),
    used = [...new Set(inked.flat())].sort((a, b) => a - b),
    place = new Map(used.map((i, n) => [i, n]));
  return { uv: used.map((i) => uv[i]), triangles: inked.map((corners) => corners.map((i) => place.get(i))) };
}

/**
 * Prepares the upper arm of an arm that bends, from the shoulder to the skin that opens at the elbow. In between, it is stiff.
 * @param {(x: number, y: number) => number} shareAt how much of the turn of the forearm a place takes part in
 * @returns nothing if there is no upper arm in the picture
 */
export function layOutUpperArm({ left, top, ink }, held, placed, joint, side, shareAt) {
  const last = ink.findLastIndex(Boolean) + 1;
  if (!last) return null;
  const bendOf = createBend(placed, joint, side),
    stiff = ink.map((row, v) => !!row && row.every((u) => bendOf(left + u, top + v).share === 1 && !shareAt(left + u, top + v))),
    [from, to] = spanOf(ink),
    ys = rowsBetween(1, last + 1, (v) => !!stiff[v]).map((v) => top + v),
    mesh = withInk(grid({ xs: lines(left + from, left + to), ys }), ink, [left, top]);
  return { mesh, skin: skinOf(mesh, bendOf, joint, side, () => held, shareAt) };
}

/** How an arm is turned against the chest. */
export function turnOf(arm, chest, side) {
  const lean = Math.atan2(chest[1], chest[0]),
    turn = Math.atan2(arm[1], arm[0]) - lean;
  // The arms get a little narrower when the body turns.
  return { lean, turn, width: Math.hypot(arm[0], arm[1]), raised: Math.max(0, Math.sin(-side * turn)) };
}

// Where a place goes when it turns about another one.
function turnAbout([cx, cy], [x, y], degrees) {
  const cos = Math.cos(degrees * rad),
    sin = Math.sin(degrees * rad);
  return [cx + cos * (x - cx) - sin * (y - cy), cy + sin * (x - cx) + cos * (y - cy)];
}

/**
 * Moves the mesh of an arm with its bone and with the torso.
 * @param {{ at: [number, number], degrees: number }} [elbow] where on the stage its forearm turns, and how far
 */
export function bendSkin({ mesh, skin }, joint, arm, { lean, turn, width, raised }, onTorso, elbow) {
  const [u, v] = point(arm, ...joint);
  // Where a place would be if all of the arm took part in the turn as much as it does.
  const turned = ([x, y], share, grown = 1) => {
    const cos = Math.cos(lean + share * turn),
      sin = Math.sin(lean + share * turn),
      across = (x - joint[0]) * grown * (1 + share * (width - 1)),
      down = (y - joint[1]) * grown;
    return [u + cos * across - sin * down, v + sin * across + cos * down];
  };
  const vertices = skin.map(({ place: rest, glued, share, swell, fore }) => {
    const place = fore ? turnAbout(elbow.at, rest, fore * elbow.degrees) : rest;
    if (share === 1) return point(arm, ...place);
    const own = turned(place, share, 1 + swell * raised),
      still = turned(glued, 0),
      torso = onTorso(...glued);
    // Whatever is not part of the arm goes to where the torso really is.
    return [0, 1].map((n) => own[n] + (1 - share) * (torso[n] - still[n]));
  });
  return { ...mesh, vertices };
}

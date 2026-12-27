// Finds the joints of a character in its pictures. What moves the character was measured on the template, so everything here is
// told by comparing the two.

// Pictures have an empty edge of so many pixels.
const EDGE = 4;
// Every so many pixels of a picture are looked at, and those count that are at least this dense.
const STEP = 4;
const SOLID = 128;

/** Where the template has what the joints of a character are compared with. */
export const TEMPLATE = {
  middle: 874, eyes: 418, eyesApart: 123, faceWidth: 242, chin: 523, crown: 206,
  shoulders: [870, 602], shouldersApart: 288, waist: 930,
};
// How far below the top of an eye its lids meet, and where a picture of the lashes shows its middle.
const LIDS = 0.62;
const LASHES = 0.7;
// How far below the mouth the chin can be, in distances between the eyes and the mouth. A longer face has its neck on the same
// layer.
const LONGEST_CHIN = 1.3;
const USUAL_CHIN = 0.67;
// The upper half of a face is between so many times flatter and taller than it is wide, compared with the template.
const CROWN = [0.7, 1.5];
// The skin of a shoulder is the part of an arm that is within `reach` of the place closest to the neck. On the template, the
// middle of the first look at it is so far from the one on the other side, and the joint lies `out` from the second one.
const SHOULDER = { first: 40, apart: 242, reach: 70, out: 14 };
// The joint of an ear of an animal, as shares of its picture seen from the middle of the head. One below this row is human.
const EAR = [0.4, 0.74];
const HUMAN_EAR = 330;
// The shoulders are between so many times narrower and wider than the head tells, and a body is at least so long.
const BUILDS = [0.25, 3];
const SHORTEST = 120;
// Nothing that fits on the stage has its joints further away from it, or a head or a body of another size than this.
const [NEAREST, FURTHEST] = [-2400, 4800];
const HEADS = [0.05, 8];
const BODIES = [0.03, 10];
// A character that was drawn over the template is so close to it, in pixels and in size. One whose layers have the names of the
// template is likely to be such a character.
const CLOSE = { place: 15, size: 0.06 };
const NAMED = { place: 45, size: 0.18 };

const middleOf = ({ x, y, width, height }, down = 0.5) => [x + width / 2, y + height * down];
const between = (value, [least, most]) => Math.min(most, Math.max(least, value));

function eyesOf(parts) {
  const eyeOf = (side) => {
    const white = parts.get('white' + side) ?? parts.get('iris' + side),
      lashes = parts.get('upper' + side) ?? parts.get('shut' + side);
    if (white) return { at: middleOf(white), lids: white.y + white.height * LIDS };
    return lashes && { at: middleOf(lashes, LASHES), lids: lashes.y + lashes.height };
  };
  const [R, L] = [eyeOf('R'), eyeOf('L')];
  return R && L && L.at[0] > R.at[0] ? { R, L } : null;
}

// How the head differs from the one of the template.
function headOf(parts) {
  const face = parts.get('face'), eyes = eyesOf(parts), mouth = parts.get('cavity') ?? parts.get('smile') ?? parts.get('round');
  if (!face) return null;
  const scale = eyes ? (eyes.L.at[0] - eyes.R.at[0]) / TEMPLATE.eyesApart : (face.width - 2 * EDGE) / TEMPLATE.faceWidth,
    middle = eyes ? (eyes.L.at[0] + eyes.R.at[0]) / 2 : middleOf(face)[0], bottom = face.y + face.height - EDGE,
    row = eyes ? (eyes.L.at[1] + eyes.R.at[1]) / 2 : bottom - (TEMPLATE.chin - TEMPLATE.eyes) * scale,
    lips = mouth && middleOf(mouth)[1] > row ? middleOf(mouth)[1] : null,
    hasNeck = lips !== null && bottom > lips + LONGEST_CHIN * (lips - row),
    chin = hasNeck ? lips + USUAL_CHIN * (lips - row) : bottom;
  if (!(scale > 0) || !(chin > row)) return null;
  const hair = parts.get('bangs') ?? parts.get('back'), tall = hair ? (row - hair.y) / (TEMPLATE.eyes - TEMPLATE.crown) : scale;
  const upper = (TEMPLATE.eyes - TEMPLATE.crown) * between(tall, CROWN.map((n) => n * scale));
  return { scale, middle, row, chin, eyes, crown: row - upper };
}

function inkOf({ x, y, width, height, canvas }) {
  const { data } = canvas.getContext('2d').getImageData(0, 0, width, height), ink = [];
  for (let v = 0; v < height; v += STEP)
    for (let u = 0; u < width; u += STEP) if (data[(v * width + u) * 4 + 3] >= SOLID) ink.push([x + u, y + v]);
  return ink;
}

const closest = (ink, [x, y]) => ink.reduce((best, place) => {
  const far = Math.hypot(place[0] - x, place[1] - y);
  return far < best.far ? { place, far } : best;
}, { place: null, far: Infinity }).place;

function around(ink, [x, y], reach) {
  const near = ink.filter(([u, v]) => Math.hypot(u - x, v - y) < reach);
  return [0, 1].map((n) => near.reduce((sum, place) => sum + place[n], 0) / near.length);
}

// The shoulders are where the arms are closest to the neck. A character that shows only one has the other on the same height.
function shouldersOf(parts, neck) {
  const sides = [['R', -1], ['L', 1]].map(([letter, side]) => {
    const arm = parts.get('arm' + letter), ink = arm ? inkOf(arm) : [];
    return { side, ink, from: closest(ink, neck) };
  });
  const seen = sides.filter(({ from }) => from);
  if (!seen.length) return null;
  // How large the body is only shows in how far the shoulders are apart, and where they are depends on how large it is.
  const measure = (guess) => {
    const reach = Math.max(2 * STEP, SHOULDER.first * guess),
      [a, b = [2 * neck[0] - a[0]]] = seen.map(({ ink, from }) => around(ink, from, reach));
    return Math.abs(b[0] - a[0]) / SHOULDER.apart;
  };
  const scale = measure(measure(1));
  if (!(scale > 0)) return null;
  const found = new Map(seen.map(({ side, ink, from }) => {
    const [x, y] = around(ink, from, Math.max(2 * STEP, SHOULDER.reach * scale));
    return [side, [x + side * SHOULDER.out * scale, y]];
  }));
  const mirrored = ([x, y]) => [2 * neck[0] - x, y];
  return { R: found.get(-1) ?? mirrored(found.get(1)), L: found.get(1) ?? mirrored(found.get(-1)) };
}

const isWithin = (value, [least, most]) => value > least && value < most;
// Arms that are crossed or held together do not tell how wide a body is.
const isBelievable = ({ R, L }, scale) => {
  const size = (L[0] - R[0]) / TEMPLATE.shouldersApart;
  return isWithin(size / scale, BUILDS) && isWithin(size, BODIES);
};

// A body bends at its waist, and no further down than where it goes on under a skirt.
function waistOf(parts, { R, L }) {
  const scale = (L[0] - R[0]) / TEMPLATE.shouldersApart, top = (R[1] + L[1]) / 2,
    skirt = parts.get('skirt'), body = parts.get('body'),
    end = body && body.y + body.height > top + SHORTEST * scale ? body.y + body.height - EDGE : Infinity;
  const usual = Math.min(top + (TEMPLATE.waist - TEMPLATE.shoulders[1]) * scale, end);
  // The body has to reach under the skirt, or both would come apart there.
  return skirt && skirt.y < end && skirt.y > top ? Math.min(usual, (skirt.y + end) / 2) : usual;
}

function earOf(part, side, { scale, row }) {
  if (!part) return null;
  const [across, down] = EAR, share = side < 0 ? 1 - across : across,
    isHuman = part.y + part.height / 2 > row - (TEMPLATE.eyes - HUMAN_EAR) * scale;
  return { at: [part.x + part.width * share, part.y + part.height * down], isHuman };
}

const rounded = (value) => (typeof value === 'number' ? Math.round(value * 1000) / 1000 : value);
const tidy = (value) => {
  if (Array.isArray(value)) return value.map(tidy);
  if (!value || typeof value !== 'object') return rounded(value);
  return Object.fromEntries(Object.entries(value).map(([key, inner]) => [key, tidy(inner)]));
};

/**
 * @param {{ id: string, x: number, y: number, width: number, height: number, canvas: HTMLCanvasElement }[]} pictures the parts of
 *   a character where they lie on the stage
 * @returns where its joints are, or null if it has no face to begin with
 */
export function findJoints(pictures) {
  const parts = new Map(pictures.map((picture) => [picture.id, picture])), head = headOf(parts);
  if (!head) return null;
  const { scale, middle, row, chin, crown, eyes } = head, neckPart = parts.get('neck'),
    centre = (id) => parts.has(id) && middleOf(parts.get(id));
  const neck = [neckPart ? middleOf(neckPart)[0] : middle, chin], seen = shouldersOf(parts, neck),
    shoulders = seen && isBelievable(seen, scale) ? seen : shouldersBelow(neck, scale);
  const mouth = centre('cavity') || centre('smile') || centre('round') || [middle, chin - 42 * scale];
  const joints = tidy({
    middle, row, chin, crown, scale, shoulders, mouth, waist: waistOf(parts, shoulders),
    nose: centre('nose') || [middle, (row + mouth[1]) / 2],
    eyes: eyes ?? { R: eyeAt(middle - 61.5 * scale, row, scale), L: eyeAt(middle + 61.5 * scale, row, scale) },
    ears: { R: earOf(parts.get('earR'), -1, head), L: earOf(parts.get('earL'), 1, head) },
  });
  // Whatever is found has to come back from a backup.
  return isSound(joints) ? joints : null;
}

const eyeAt = (x, y, scale) => ({ at: [x, y], lids: y + 8 * scale });
// Without arms, the body is as large as the head tells.
const shouldersBelow = ([x, y], scale) => {
  const [half, down] = [TEMPLATE.shouldersApart / 2, TEMPLATE.shoulders[1] - TEMPLATE.chin].map((n) => n * scale);
  return { R: [x - half, y + down], L: [x + half, y + down] };
};

/**
 * Whether a character has other proportions than the template, or is somewhere else. If not, it moves best by the numbers that
 * were measured there.
 * @param {NonNullable<ReturnType<typeof findJoints>>} joints
 * @param {boolean} isNamed whether all its layers have the names of the template
 */
export function isElsewhere({ middle, row, chin, scale, shoulders: { R, L } }, isNamed) {
  const { place, size } = isNamed ? NAMED : CLOSE, [x, y] = TEMPLATE.shoulders, half = TEMPLATE.shouldersApart / 2;
  const away = [
    middle - TEMPLATE.middle, row - TEMPLATE.eyes, chin - TEMPLATE.chin, R[0] - (x - half), L[0] - (x + half), R[1] - y, L[1] - y,
  ];
  return Math.abs(Math.log(scale)) > size || away.some((far) => Math.abs(far) > place);
}

const isPlace = (value) => Array.isArray(value) && value.length === 2 && value.every(isNumber);
const isNumber = (value) => Number.isFinite(value) && isWithin(value, [NEAREST, FURTHEST]);
const areBoth = (pair, isRight) => ['R', 'L'].every((side) => isRight(pair?.[side]));

function isSound({ middle, row, chin, crown, scale, waist, shoulders, mouth, nose, eyes, ears }) {
  const isWhole = [middle, row, chin, crown, scale, waist].every(isNumber) && [mouth, nose].every(isPlace) &&
    areBoth(shoulders, isPlace) && areBoth(eyes, (eye) => isPlace(eye?.at) && isNumber(eye.lids)) &&
    areBoth(ears, (ear) => ear === null || isPlace(ear?.at));
  return isWhole && crown < row && row < chin && waist > shoulders.R[1] &&
    isWithin(scale, HEADS) && isBelievable(shoulders, scale);
}

/** The joints that a file has, without anything else that may be in there. */
export function readJoints(raw) {
  if (raw === undefined || raw === null) return null;
  if (!isSound(raw)) throw Error('edit.invalid');
  const { middle, row, chin, crown, scale, waist, shoulders, mouth, nose, eyes, ears } = raw;
  const eyeOf = ({ at, lids }) => ({ at, lids }), earAt = (ear) => ear && { at: ear.at, isHuman: ear.isHuman === true };
  return {
    middle, row, chin, crown, scale, waist, mouth, nose, shoulders: { R: shoulders.R, L: shoulders.L },
    eyes: { R: eyeOf(eyes.R), L: eyeOf(eyes.L) }, ears: { R: earAt(ears.R), L: earAt(ears.L) },
  };
}

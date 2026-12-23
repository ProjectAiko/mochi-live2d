import { clamp } from './motion.js';

// Landmarks of the model. Left and right are those of the person, as in the
// names of its scores. The ends of an eye go from left to right in the picture.
const EYES = {
  Left: { ends: [362, 263], iris: 473, lids: [[386, 374], [385, 380], [387, 373]], brow: [336, 296, 334] },
  Right: { ends: [33, 133], iris: 468, lids: [[159, 145], [158, 153], [160, 144]], brow: [107, 66, 105] },
};
const OUTER = [33, 263],
  NOSE = 1,
  FOREHEAD = 10,
  CHIN = 152,
  CHEEKS = [234, 454],
  CORNERS = [61, 291],
  // The inner edges of the lips, and the outer ones.
  LIPS = [13, 14],
  AROUND = [0, 17];
const DEGREES = 180 / Math.PI;
const UPRIGHT = [[1, 0, 0], [0, 1, 0], [0, 0, 1]];
// Nothing on a face is this small. It keeps a division from failing.
const TINY = 1e-6;

const distance = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);
const mean = (values) => values.reduce((sum, value) => sum + value, 0) / values.length;

// The directions of the head: to the right of the picture, up and forward. The
// numbers of a matrix run down its columns.
function axesOf(matrix) {
  return [0, 4, 8].map((at) => {
    const axis = [...matrix.slice(at, at + 3)],
      length = Math.max(TINY, Math.hypot(...axis));
    return axis.map((value) => value / length);
  });
}

function headOf(matrix) {
  return {
    yaw: Math.atan2(matrix[8], matrix[10]) * DEGREES,
    pitch: Math.asin(clamp(matrix[9], -1, 1)) * DEGREES,
    roll: Math.atan2(-matrix[1], matrix[5]) * DEGREES,
    x: matrix[12],
    y: matrix[13],
    z: matrix[14],
  };
}

// Without a matrix the nose tells about where the head points.
function guessHead(points) {
  const nose = points[NOSE],
    [left, right] = CHEEKS.map((id) => points[id]),
    [a, b] = OUTER.map((id) => points[id]),
    height = Math.hypot(points[FOREHEAD].x - points[CHIN].x, points[FOREHEAD].y - points[CHIN].y);
  return {
    yaw: ((nose.x - left.x) / Math.max(0.05, right.x - left.x) - 0.5) * 75,
    pitch: (0.5 - nose.y) * 55,
    roll: Math.atan2(b.y - a.y, b.x - a.x) * DEGREES,
    x: (nose.x - 0.5) * 40,
    y: (0.5 - nose.y) * 30,
    z: (height - 0.35) * 60,
  };
}

// Where an iris is between the corners of its eye, by the width of the eye. How
// deep it lies is a guess of the model, so this stays in the plane of the picture.
function irisOf(eye, flat) {
  const iris = flat(eye.iris);
  if (!iris) return [0, 0];
  const [a, b] = eye.ends.map(flat),
    along = [b[0] - a[0], b[1] - a[1]],
    from = [iris[0] - (a[0] + b[0]) / 2, iris[1] - (a[1] + b[1]) / 2],
    square = Math.max(TINY, along[0] ** 2 + along[1] ** 2);
  return [(from[0] * along[0] + from[1] * along[1]) / square, (from[1] * along[0] - from[0] * along[1]) / square];
}

/**
 * What a face does, in numbers that stay the same when the head turns. The
 * points are turned back to the front first. Lengths count by the distance of
 * the eyes, and those of an eye by its width.
 *
 * @param {{
 *   points: {x: number, y: number, z: number}[],
 *   matrix?: ArrayLike<number>,
 *   scores?: Record<string, number>,
 * }} seen what the model found in the picture
 * @param {number} aspect the height of the picture by its width
 * @returns {Record<string, number>}
 */
export function measureFace({ points, matrix, scores = {} }, aspect = 0.75) {
  const axes = matrix ? axesOf(matrix) : UPRIGHT;
  const flat = (id) => points[id] && [points[id].x, -points[id].y * aspect, -points[id].z];
  const at = (id) => axes.map((axis) => axis.reduce((sum, value, i) => sum + value * flat(id)[i], 0));
  const score = (name) => scores[name] ?? 0,
    both = (name) => (score(name + 'Left') + score(name + 'Right')) / 2;
  const size = Math.max(TINY, distance(...OUTER.map(at)));

  const face = matrix ? headOf(matrix) : guessHead(points);
  for (const [side, eye] of Object.entries(EYES)) {
    const [a, b] = eye.ends.map(at),
      width = Math.max(TINY, distance(a, b));
    face['lid' + side] = mean(eye.lids.map(([upper, lower]) => distance(at(upper), at(lower)))) / width;
    face['blink' + side] = score('eyeBlink' + side);
    face['brow' + side] = (mean(eye.brow.map((id) => at(id)[1])) - (a[1] + b[1]) / 2) / size;
    face['frown' + side] = score('browDown' + side);
    [face['irisX' + side], face['irisY' + side]] = irisOf(eye, flat);
  }
  const [upper, lower] = LIPS.map(at),
    corners = CORNERS.map(at);
  return {
    ...face,
    // To the left of the person, and up.
    lookX: (score('eyeLookOutLeft') + score('eyeLookInRight') - score('eyeLookInLeft') - score('eyeLookOutRight')) / 2,
    lookY: both('eyeLookUp') - both('eyeLookDown'),
    gap: (upper[1] - lower[1]) / size,
    width: distance(...corners) / size,
    curve: (mean(corners.map((p) => p[1])) - mean(AROUND.map((id) => at(id)[1]))) / size,
    // To the right of the person.
    shift: score('mouthRight') - score('mouthLeft'),
    pucker: score('mouthPucker'),
    funnel: score('mouthFunnel'),
    smile: both('mouthSmile'),
    sulk: both('mouthFrown'),
    puff: score('cheekPuff'),
    wide: both('eyeWide'),
  };
}

function middle(values) {
  const sorted = [...values].sort((a, b) => a - b);
  return sorted[sorted.length >> 1];
}

/**
 * The middle of each number, so what only a few of the faces do does not count.
 * @param {Record<string, number>[]} faces
 * @returns {Record<string, number>}
 */
export const middleOf = (faces) =>
  Object.fromEntries(Object.keys(faces[0]).map((key) => [key, middle(faces.map((face) => face[key]))]));

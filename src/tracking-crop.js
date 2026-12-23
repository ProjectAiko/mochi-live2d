// The face model looks at a small copy of the whole picture. Somebody who stands
// back to show the arms has a face of a few dots in there, which it does not
// find. The body tells where the head is, so that part can be enlarged first.

// The side of the box by the width of the shoulders. A head is about half of it.
const BOX = 1.15;
// A head whose box is smaller than this share of the picture is far away, and
// one with a larger box is near again.
const FAR = 0.3;
const NEAR = 0.36;
// The model follows a face from one picture to the next, so the box stays where
// it is until the head has moved by this share of it.
const DRIFT = 0.12;
// MediaPipe takes every picture for one of a camera that sees this many degrees
// from top to bottom. This is how far away such a picture of the height 1 is.
const FOCUS = 0.5 / Math.tan(((63 / 2) * Math.PI) / 180);
// How large a head seems tells where its face is, which is this many centimetres
// in front of its middle.
const FACE = 2.4;
// At the side of a picture MediaPipe takes a face for one that is nearer, and that
// is turned a little less to the middle. Both go with this share of how far out it is.
const ASIDE = 0.25;

const isNear = (box, { x, y, size }) =>
  Math.max(Math.abs(x + size / 2 - box.x - box.size / 2), Math.abs(y + size / 2 - box.y - box.size / 2)) <
    box.size * DRIFT && Math.abs(size - box.size) < box.size * DRIFT;

/**
 * Finds the part of the picture to enlarge. Places and sizes count by the width
 * of the picture, down from its top left corner.
 *
 * @returns {(
 *   body: ReturnType<typeof import('./tracking-body.js').measureBody>,
 *   aspect: number,
 * ) => { x: number, y: number, size: number } | null} null while the whole
 *   picture will do
 */
export function createHeadBox() {
  let box = null;
  return function boxOf(body, aspect) {
    const size = (body?.size ?? 0) * BOX;
    if (!body || size / Math.max(1, aspect) > (box ? NEAR : FAR)) return (box = null);
    const next = { x: body.headX - size / 2, y: body.headY - size / 2, size };
    if (!box || !isNear(box, next)) box = next;
    return box;
  };
}

// Turns the directions of a matrix from one of the axes to another one.
function turned(matrix, from, to, angle) {
  const [s, c] = [Math.sin(angle), Math.cos(angle)],
    next = [...matrix];
  for (const at of [0, 4, 8]) {
    next[at + from] = matrix[at + from] * c - matrix[at + to] * s;
    next[at + to] = matrix[at + from] * s + matrix[at + to] * c;
  }
  return next;
}

// The numbers run down the columns, and the last one is the place of the head.
function moved(matrix, box, aspect) {
  const across = (box.x + box.size / 2 - 0.5) / (FOCUS * aspect),
    up = (aspect / 2 - box.y - box.size / 2) / (FOCUS * aspect),
    away = ((-matrix[14] - FACE) * aspect) / box.size / (1 + ASIDE * (across ** 2 + up ** 2));
  const next = turned(turned(matrix, 0, 2, Math.atan(ASIDE * across)), 1, 2, Math.atan(ASIDE * up));
  next[12] = matrix[12] + across * away;
  next[13] = matrix[13] + up * away;
  next[14] = -away - FACE;
  return next;
}

/**
 * Puts what the face model has found in a box back into the whole picture.
 *
 * @param {{ points: {x: number, y: number, z: number}[], matrix?: ArrayLike<number> }} seen
 * @param {{ x: number, y: number, size: number }} box
 * @param {number} aspect the height of the picture by its width
 */
export function toWhole(seen, box, aspect) {
  const points = seen.points.map(({ x, y, z }) => ({
    x: box.x + x * box.size, y: (box.y + y * box.size) / aspect, z: z * box.size,
  }));
  return { ...seen, points, matrix: seen.matrix && moved(seen.matrix, box, aspect) };
}

// The numbers that move a character were measured on the template. A character with other proportions keeps its pictures as they
// are: each of its places is looked up where the template has the same one, moved there, and brought back.
import { TEMPLATE } from './joints.js';

const [CENTRE, SHOULDERS] = TEMPLATE.shoulders;

// A line of places that leads through some knots and goes on straight beyond them.
function through(knots, beyond) {
  const slopes = knots.slice(1).map(([to, at], i) => (at - knots[i][1]) / (to - knots[i][0]));
  return (value) => {
    const next = knots.findIndex(([to]) => value <= to), isInside = next > 0,
      [to, at] = knots[isInside ? next - 1 : next < 0 ? knots.length - 1 : 0];
    return at + (value - to) * (isInside ? slopes[next - 1] : beyond);
  };
}

// The head: as wide as its eyes are apart, and with the top of the hair, the eyes and the chin on the rows of the template.
function headFrame({ scale, middle, row, chin, crown }) {
  const rows = [[TEMPLATE.crown, crown], [TEMPLATE.eyes, row], [TEMPLATE.chin, chin]], swapped = rows.map(([a, b]) => [b, a]),
    down = through(rows, scale), up = through(swapped, 1 / scale), centre = TEMPLATE.middle - 1.5;
  const tall = (chin - row) / (TEMPLATE.chin - TEMPLATE.eyes);
  return {
    scale,
    to: (x, y) => [centre + (x - middle) / scale, up(y)],
    from: (x, y) => [middle + (x - centre) * scale, down(y)],
    /** What a pen has to do before it paints something on the lower half of the face that has the size of the template. */
    pen: [scale, 0, 0, tall, middle - centre * scale, row - TEMPLATE.eyes * tall],
  };
}

// The body: as large as its shoulders are apart. It is no wider than it is tall, or its bones could not turn.
function bodyFrame({ R, L }) {
  const scale = (L[0] - R[0]) / TEMPLATE.shouldersApart, [x, y] = [(R[0] + L[0]) / 2, (R[1] + L[1]) / 2];
  return {
    scale,
    to: (u, v) => [CENTRE + (u - x) / scale, SHOULDERS + (v - y) / scale],
    from: (u, v) => [x + (u - CENTRE) * scale, y + (v - SHOULDERS) * scale],
    matrix: [scale, 0, 0, scale, x - CENTRE * scale, y - SHOULDERS * scale],
    inverse: [1 / scale, 0, 0, 1 / scale, CENTRE - x / scale, SHOULDERS - y / scale],
  };
}

/** How the places of a character and those of the template belong together. */
export const createFrame = (joints) => ({ head: headFrame(joints), body: bodyFrame(joints.shoulders) });

const mapLines = ({ xs, ys }, from) => ({ xs: xs.map((x) => from(x, 0)[0]), ys: ys.map((y) => from(0, y)[1]) });

/**
 * The model for a character with other proportions than the template: its bones, joints and meshes are where they are in its own
 * pictures.
 * @param {object} doc the model of the template
 * @param {ReturnType<import('./joints.js').findJoints>} [joints] without them, the character has those of the template
 */
export function fitDoc(doc, joints) {
  if (!joints) return doc;
  const frame = createFrame(joints), { head, body } = frame, { pivots, skeleton, meshes, armpits } = doc,
    { eyes, ears, nose, mouth, shoulders } = joints;
  const earsAt = (side) => ears[side]?.at ?? head.from(...pivots['ear' + side]);
  const placed = {
    R: eyes.R.at, L: eyes.L.at, nose, mouth, earR: earsAt('R'), earL: earsAt('L'),
    armR: [...shoulders.R, body.scale], armL: [...shoulders.L, body.scale],
    head: head.from(...pivots.head), collar: body.from(...pivots.collar), waist: [body.from(...pivots.waist)[0], joints.waist],
    neck: body.from(...pivots.neck),
  };
  const moved = (id, [x, y], start) => {
    const { scale } = /^ear/.test(id) ? head : body, origin = skeleton.find((bone) => bone.id === id).start;
    return [start[0] + (x - origin[0]) * scale, start[1] + (y - origin[1]) * scale];
  };
  const boneOf = (bone) => {
    const start = placed[bone.id === 'chest' ? 'waist' : bone.id].slice(0, 2);
    if (bone.id === 'head') return { ...bone, start, tip: head.from(...bone.tip) };
    return { ...bone, start, tip: bone.id === 'neck' ? placed.head : moved(bone.id, bone.tip, start) };
  };
  return {
    ...doc, template: doc, joints, frame, pivots: { ...pivots, ...placed }, skeleton: skeleton.map(boneOf),
    meshes: {
      ...meshes, face: mapLines(meshes.face, head.from), neck: mapLines(meshes.neck, body.from),
      body: mapLines(meshes.body, body.from),
    },
    armpits: Object.fromEntries(Object.entries(armpits).map(([id, line]) => [id, line.map((place) => body.from(...place))])),
  };
}

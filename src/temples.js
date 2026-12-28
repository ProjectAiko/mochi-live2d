// The hair in front of a face slides further than the face when a head turns. On the template it is painted wide enough to cover
// the temples all the same. A character whose hair ends at the edge of the face would show a strip of bare skin there, so its
// hair is held back at that edge, as far as it needs.
import { clamp } from './motion.js';
import { localFace } from './turns.js';

const MIDDLE = 871;
// The rows of the template that are looked at.
const ROWS = Array.from({ length: 13 }, (_, i) => 248 + 18 * i);
const SOLID = 128;
// How much of the hair that lies over the edge stays there. Smooth edges are not as solid as they look.
const MARGIN = 3;
// The hair moves less from here on, as shares of the way from the middle of the face to its edge.
const FROM = 0.2;
// An ear and the cheek before it may be seen, so a lock hangs more freely below these rows.
const [EYES, JAW] = [410, 590];
const FREE = 0.5;
// How many rows above and below go along with one.
const REACH = 2;
// The hair at the top of the head stays where it is.
const [CROWN, BROW] = [190, 270];

const smooth = (value) => {
  const t = clamp(value, 0, 1);
  return t * t * (3 - 2 * t);
};

// Tells how solid a part is at a place of the stage.
function readerOf(part, texture, makeCanvas) {
  if (!part || part.missing) return () => 0;
  const { x, y, width, height } = part, c = makeCanvas(width, height).getContext('2d', { willReadFrequently: true });
  c.drawImage(texture, 0, 0);
  const { data } = c.getImageData(0, 0, width, height);
  return (u, v) => (u < x || v < y || u >= x + width || v >= y + height ? 0 : data[4 * ((v - y) * width + u - x) + 3]);
}

/**
 * Looks up how far the hair of a character reaches over the edges of its face.
 * @param {Record<string, object>} index the parts by their names
 * @param {Record<string, CanvasImageSource>} textures
 * @param {(width: number, height: number) => HTMLCanvasElement} makeCanvas
 * @param {ReturnType<import('./frame.js').createFrame>['head']} head
 * @returns {{ side: string, d: number, rows: { y: number, edge: number, spare: number }[] }[]} both sides, as the template has them.
 *   Rows in which the hair does not cover the edge are left out.
 */
export function measureTemples(index, textures, makeCanvas, head) {
  const reader = (id) => readerOf(index[id], textures[id], makeCanvas), face = reader('face'),
    bangs = reader('bangs'), { x: left, width } = index.face, right = left + width - 1;
  return [['R', -1], ['L', 1]].map(([side, d]) => {
    const lock = reader('side' + side), isHair = (x, row) => bangs(x, row) >= SOLID || lock(x, row) >= SOLID;
    const rows = ROWS.flatMap((y) => {
      const row = Math.round(head.from(0, y)[1]);
      let edge = d < 0 ? left : right;
      while (edge >= left && edge <= right && face(edge, row) < SOLID) edge -= d;
      if (edge < left || edge > right || !isHair(edge, row)) return [];
      let end = edge;
      while (isHair(end + d, row)) end += d;
      return [{ y, edge: head.to(edge, row)[0], spare: Math.abs(end - edge) / head.scale }];
    });
    return { side, d, rows };
  });
}

// A lock that was held back in one row and not in the next one would be bent there. So the rows around one that needs more go
// along with it, and gradually less.
function evenedOut(rows, key) {
  const around = (list, i, far) => list.slice(Math.max(0, i - far), i + far + 1), values = rows.map((row) => row[key]),
    most = values.map((_, i) => Math.max(...around(values, i, REACH)));
  return most.map((_, i) => around(most, i, REACH).reduce((sum, value) => sum + value, 0) / around(most, i, REACH).length);
}

// The values of a row between two that are known. Beyond the last one, they stay the same.
function alongRows(rows, y) {
  const next = rows.findIndex((row) => row.y > y);
  if (next <= 0) return rows.at(next);
  const [a, b] = [rows[next - 1], rows[next]], t = (y - a.y) / (b.y - a.y);
  return { edge: a.edge + (b.edge - a.edge) * t, need: a.need + (b.need - a.need) * t };
}

/**
 * How the hair is held back in a pose.
 * @param {ReturnType<typeof measureTemples>} temples
 * @param {(side: string, x: number, y: number) => number} hairAt where the hair would be otherwise
 * @returns {((x: number, y: number) => number) | null} how far each place of it moves outwards, or null if none has to
 */
export function holdTemples(temples, p, rig, hairAt) {
  const sides = temples.map(({ side, d, rows }) => {
    const wanting = rows.map(({ y, edge, spare }) => {
      const leaves = d * (localFace(edge, y, p, rig.depth)[0] - hairAt(side, edge, y));
      return { y, edge, need: Math.max(0, leaves - Math.max(0, spare - MARGIN)) };
    }), needs = evenedOut(wanting, 'need');
    return { d, rows: wanting.map((row, i) => ({ ...row, need: needs[i] })) };
  }).filter(({ rows }) => rows.some(({ need }) => need));
  if (!sides.length) return null;
  return (x, y) => {
    const side = sides.find(({ d }) => d * (x - MIDDLE) > 0);
    if (!side) return 0;
    const { edge, need } = alongRows(side.rows, y), out = (x - MIDDLE) / (edge - MIDDLE);
    return side.d * need * smooth((out - FROM) / (1 - FROM)) * smooth((y - CROWN) / (BROW - CROWN)) *
      (1 - FREE * smooth((y - EYES) / (JAW - EYES)));
  };
}

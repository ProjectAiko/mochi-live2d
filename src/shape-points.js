// The points that somebody has put on the parts of a character to change their shape. Every part has its own ones, and each point
// can be somewhere else in every direction and pose, see shape-keys.js. Nothing in here changes an object that it gets.
import { clamp } from './motion.js';
import { shapeKeys } from './shape-keys.js';
import { canLink, influence, linksOf, triangulate } from './triangles.js';

/** The eyes and the mouth consist of several layers that change their shape together. */
export const GROUPS = {
  eyeR: ['browR', 'whiteR', 'irisR', 'glintR', 'lowerR', 'upperR', 'shutR'],
  eyeL: ['browL', 'whiteL', 'irisL', 'glintL', 'lowerL', 'upperL', 'shutL'],
  mouth: ['smile', 'round', 'cavity', 'tongue', 'teeth', 'lip'],
};

export const MOST_POINTS = 300;
// Two points are at least so many pixels apart when somebody puts them there. A layer can get ten times smaller after that, and a
// file with such points has to stay readable.
const APART = 4;
const CLOSEST = APART / 40;
// How far a point may be from where it was put, and where it may be put at all.
export const LIMIT = 800;
const [NEAREST, FURTHEST] = [-2400, 4800];

const rounded = (pair) => pair.map((value) => Math.round(value * 10) / 10);
const limited = (pair) => rounded(pair.map((value) => clamp(value, -LIMIT, LIMIT)));
export const isPlace = (value) => value > NEAREST && value < FURTHEST;
const isMoved = ([x, y]) => x !== 0 || y !== 0;
const isPair = (value, isRight) => Array.isArray(value) && value.length === 2 && value.every(isRight);
const isObject = (value) => !!value && typeof value === 'object' && !Array.isArray(value);

export const EMPTY = Object.freeze({ points: [], links: [], keys: {} });

/** The nets are kept as long as nobody changes the points of a part. */
const nets = new WeakMap();
export function netOf({ points, links }) {
  const known = nets.get(points);
  if (known?.links === links) return known.net;
  const net = triangulate(points, links);
  nets.set(points, { links, net });
  return net;
}

// A key at which nothing has moved is left out.
const withKeys = (shape, keys) =>
  ({ ...shape, keys: Object.fromEntries(Object.entries(keys).filter(([, moves]) => moves.some(isMoved))) });
const mapKeys = ({ keys }, change) => Object.fromEntries(Object.entries(keys).map(([key, moves]) => [key, change(moves)]));

export const movesAt = ({ points, keys }, key) => keys[key] ?? points.map(() => [0, 0]);

// How far some places of a part have moved at each of its keys.
function mapMoves(shape, places) {
  const net = netOf(shape), shares = places.map((place) => influence(shape.points, net, place));
  return mapKeys(shape, (moves) =>
    shares.map((list) => limited([0, 1].map((n) => list.reduce((sum, [i, share]) => sum + share * moves[i][n], 0)))));
}

/** Puts another point on a part, which keeps its shape. */
export function addPoint(shape, place) {
  const at = rounded(place), { points } = shape;
  if (!at.every(isPlace) || points.length >= MOST_POINTS || points.some(([x, y]) => Math.hypot(x - at[0], y - at[1]) < APART)) return shape;
  const next = [...points, at], news = mapMoves(shape, [at]);
  return withKeys({ ...shape, points: next, links: linksOf(next, shape.links) },
    Object.fromEntries(Object.entries(shape.keys).map(([key, moves]) => [key, [...moves, ...news[key]]])));
}

export function removePoint(shape, index) {
  const others = (list) => list.filter((_, i) => i !== index), moved = (i) => (i > index ? i - 1 : i);
  return withKeys({
    ...shape, points: others(shape.points),
    links: shape.links.filter((link) => !link.includes(index)).map((link) => link.map(moved)),
  }, mapKeys(shape, others));
}

/** Puts a point somewhere else on the picture, where it moves as that place did. */
export function placePoint(shape, index, place) {
  const at = rounded(place);
  if (!at.every(isPlace) || shape.points.some(([x, y], i) => i !== index && Math.hypot(x - at[0], y - at[1]) < APART)) return shape;
  const points = shape.points.map((point, i) => (i === index ? at : point));
  return withKeys({ ...shape, points, links: linksOf(points, shape.links) }, mapMoves(shape, points));
}

/** Makes sure that there is a line between two points, or lets go of it again. */
export function toggleLink(shape, a, b) {
  const others = shape.links.filter((link) => !(link.includes(a) && link.includes(b)));
  if (others.length < shape.links.length) return { ...shape, links: others };
  return canLink(shape.points, shape.links, [a, b]) ? { ...shape, links: [...shape.links, [a, b]] } : shape;
}

/**
 * Moves a point. Those around it follow, and less the further away they are.
 * @param {number[][]} from where all points of this key were when somebody began to drag
 * @param {[number, number]} by how far this one has gone since
 * @param {number} reach how far away a point still follows, in pixels
 */
export function dragPoint(shape, key, index, from, [dx, dy], reach = 0) {
  const [x, y] = shape.points[index];
  const moves = shape.points.map(([u, v], i) => {
    const near = i === index ? 1 : reach > 0 ? Math.max(0, 1 - Math.hypot(u - x, v - y) / reach) : 0,
      share = near * near * (3 - 2 * near);
    return share ? limited([from[i][0] + share * dx, from[i][1] + share * dy]) : from[i];
  });
  return withKeys(shape, { ...shape.keys, [key]: moves });
}

/** Gives a part other points, which keep its shape as well as they can. */
export function spreadAnew(shape, points) {
  return withKeys({ points, links: [] }, mapMoves(shape, points));
}

/** Everything is back where it was at one key. */
export function resetKey(shape, key) {
  const { [key]: _, ...keys } = shape.keys;
  return { ...shape, keys };
}

/**
 * Points for all of a picture, in rows that are shifted against each other.
 * @param {{ x: number, y: number, width: number, height: number }} box
 * @param {number} step how far they are apart
 * @param {(x: number, y: number) => boolean} isInked whether there is something close to a place
 */
export function scatter({ x, y, width, height }, step, isInked) {
  const down = step * Math.sqrt(3 / 4), rows = Math.ceil(height / down), columns = Math.ceil(width / step),
    [left, top] = [x + (width - columns * step) / 2, y + (height - rows * down) / 2];
  return Array.from({ length: rows + 1 }, (_, j) => Array.from({ length: columns + 2 }, (__, i) =>
    rounded([left + (i - (j % 2 ? 0.5 : 0)) * step, top + j * down]))).flat().filter((place) => isInked(...place));
}

/**
 * The points of parts whose pictures come from a new file, and may be somewhere else in it.
 * @param {string[]} ids the parts that the file has changed
 * @param {object[]} before what they were like, and `after` what they are like now
 * @param {object} layers how they had been moved in the editor. The new pictures have that already.
 */
export function followPictures(shapes, ids, before, after, layers) {
  const shiftOf = (id) => {
    const [old, now] = [before, after].map((parts) => parts.find((part) => part.id === id)),
      { x = 0, y = 0 } = layers[id] ?? {};
    if (!old || !now || old.missing || now.missing) return [0, 0];
    const isSame = Math.abs(now.width - old.width) <= 2 && Math.abs(now.height - old.height) <= 2,
      [dx, dy] = isSame ? [now.x - old.x, now.y - old.y] : [x, y];
    // The points of the face are where the editor had put it.
    return id === 'face' ? [dx - x, dy - y] : [dx, dy];
  };
  return Object.fromEntries(Object.entries(shapes).map(([id, shape]) => {
    const by = ids.includes(id) ? shiftOf(id) : [0, 0];
    const points = by.some(Boolean) ? shape.points.map((place) => rounded(place.map((value, n) => value + by[n]))) : null;
    return [id, points?.flat().every(isPlace) ? { ...shape, points } : shape];
  }));
}

function readShape(raw) {
  if (!isObject(raw) || !Array.isArray(raw.points) || raw.points.length > MOST_POINTS) throw Error('error.points');
  const { points, links = [], keys = {} } = raw;
  if (!points.every((place) => isPair(place, (value) => Number.isFinite(value) && isPlace(value)))) throw Error('error.points');
  if (!Array.isArray(links) || links.length > 3 * MOST_POINTS || !links.every((link) => isPair(link, Number.isInteger)))
    throw Error('error.points');
  if (!isObject(keys)) throw Error('error.points');
  // Points that lie on each other cannot be connected.
  const isFree = points.every(([x, y], i) => points.slice(0, i).every(([u, v]) => Math.hypot(u - x, v - y) >= CLOSEST));
  const known = shapeKeys().filter((key) => keys[key] !== undefined);
  const isWhole = known.every((key) => Array.isArray(keys[key]) && keys[key].length === points.length &&
    keys[key].every((move) => isPair(move, (value) => Number.isFinite(value) && Math.abs(value) <= LIMIT)));
  if (!isFree || !isWhole) throw Error('error.points');
  const own = points.map((place) => [...place]);
  return withKeys({ points: own, links: linksOf(own, links.map((link) => [...link])) },
    Object.fromEntries(known.map((key) => [key, keys[key].map((move) => [...move])])));
}

/** The points that a file has. `ids` are the layers of a character. */
export function readShapes(raw, ids) {
  if (raw === undefined || raw === null) return undefined;
  if (!isObject(raw)) throw Error('error.points');
  const known = [...ids, ...Object.keys(GROUPS)].filter((id) => Object.hasOwn(raw, id));
  return Object.fromEntries(known.map((id) => [id, readShape(raw[id])]).filter(([, { points }]) => points.length));
}

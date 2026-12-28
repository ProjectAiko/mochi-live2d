// Which parts of a character can have points, and where on a part they go if somebody wants a set of them.
import { SIGNS } from './hands.js';
import { GROUPS, MOST_POINTS, scatter } from './shape-points.js';

// How many points there are along the longer side of a part, and how close they are at most.
const DENSITIES = { coarse: 4, medium: 7, fine: 11 };
const CLOSEST = 12;
// The pictures are looked at in this size to find out where they have something.
const GLANCE = 1 / 4;
const VISIBLE = 40;
// The parts in the order in which people think of them. Any others follow.
const ORDER = [
  'face', 'eyeR', 'eyeL', 'nose', 'mouth', 'bangs', 'sideR', 'sideL', 'midR', 'midL', 'back', 'earR', 'earL', 'flower', 'neck',
  'body', 'belt', 'armR', 'armL', 'cuffR', 'cuffL', 'foreR', 'foreL', 'handR', 'handL',
  ...SIGNS.flatMap((sign) => [sign, sign + 'Back']), 'skirt', 'tail',
];
// These lie on other parts and have their shape.
const FOLLOWERS = ['blush', 'shadow'];

const groupOf = (id) => Object.keys(GROUPS).find((name) => GROUPS[name].includes(id));

/** The parts of a character that can have points. */
export function shapedParts(parts) {
  const own = parts.filter(({ id, missing }) => !missing && !FOLLOWERS.includes(id)),
    ids = own.map(({ id }) => groupOf(id) ?? id),
    rank = (id) => (ORDER.includes(id) ? ORDER.indexOf(id) : ORDER.length);
  return [...new Set(ids)].sort((a, b) => rank(a) - rank(b));
}

// Tells whether something of a part is close to a place.
function inkOf(layers, box, makeCanvas) {
  const width = Math.ceil(box.width * GLANCE) + 2, height = Math.ceil(box.height * GLANCE) + 2,
    c = makeCanvas(width, height).getContext('2d', { willReadFrequently: true });
  c.scale(GLANCE, GLANCE);
  for (const { picture, x, y } of layers) c.drawImage(picture, x - box.x, y - box.y);
  const { data } = c.getImageData(0, 0, width, height);
  return (x, y, reach) => {
    const [column, row, far] = [(x - box.x) * GLANCE, (y - box.y) * GLANCE, reach * GLANCE];
    for (let v = Math.max(0, Math.ceil(row - far)); v <= Math.min(height - 1, row + far); v++)
      for (let u = Math.max(0, Math.ceil(column - far)); u <= Math.min(width - 1, column + far); u++)
        if (data[(v * width + u) * 4 + 3] >= VISIBLE && Math.hypot(u - column, v - row) <= far) return true;
    return false;
  };
}

export function boxOf(layers) {
  const x = Math.min(...layers.map((layer) => layer.x)), y = Math.min(...layers.map((layer) => layer.y));
  return {
    x, y, width: Math.max(...layers.map((layer) => layer.x + layer.width)) - x,
    height: Math.max(...layers.map((layer) => layer.y + layer.height)) - y,
  };
}

/** Points all over a part, with a small margin, so that its outline can move as well. */
export function pointsFor(layers, density, makeCanvas) {
  const box = boxOf(layers), step = Math.max(CLOSEST, Math.max(box.width, box.height) / DENSITIES[density]),
    isNear = inkOf(layers, box, makeCanvas), points = scatter(box, step, (x, y) => isNear(x, y, step * 0.75));
  return points.slice(0, MOST_POINTS);
}

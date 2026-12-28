// The points of most parts belong to their pictures, wherever a layer puts them. A face is put together with its blush first, and
// so are the layers of an eye or a mouth, so their points are where the layers have been moved. They have to go along with those.
import { clamp } from './motion.js';
import { GROUPS, isPlace, LIMIT } from './shape-points.js';
import { layerMatrix, point, pointBefore } from './skeleton.js';

// Small enough that nothing is lost while somebody turns a layer little by little, and back again.
const exact = (value) => Math.round(value * 1000) / 1000;
const [ORIGIN, SETTINGS] = [[0, 0], ['x', 'y', 'scale', 'rotation', 'pivotX', 'pivotY']];

const isMoved = (id, before, after) => SETTINGS.some((name) => before[id]?.[name] !== after[id]?.[name]);

// What is in the middle of some values. Most layers of an eye have to move before its points do, and then those go all the way.
function medianOf(values) {
  const sorted = [...values].sort((a, b) => a - b), half = sorted.length / 2;
  return (sorted[Math.ceil(half) - 1] + sorted[Math.floor(half)]) / 2;
}

function withFace(part, before, after) {
  const [from, to] = [before, after].map((layers) => layerMatrix(part, layers.face));
  return (place) => point(to, ...pointBefore(from, ...place));
}
function withGroup(parts, before, after) {
  const shiftOf = (layers) => ['x', 'y'].map((axis) => medianOf(parts.map(({ id }) => layers[id]?.[axis] ?? 0))),
    [from, to] = [before, after].map(shiftOf);
  return (place) => place.map((value, n) => value + to[n] - from[n]);
}

function moved(shape, move) {
  const points = shape.points.map((place) => move(place).map(exact)), start = move(ORIGIN);
  if (!points.flat().every(isPlace)) return shape;
  const turn = (by) => move(by).map((value, n) => exact(clamp(value - start[n], -LIMIT, LIMIT)));
  return { ...shape, points, keys: Object.fromEntries(Object.entries(shape.keys).map(([key, moves]) => [key, moves.map(turn)])) };
}

/**
 * Takes the points of the face, the eyes and the mouth along when somebody has moved their layers.
 * @param {Record<string, object>} shapes the points of all parts
 * @param {object[]} parts the parts of the character
 * @param {Record<string, object>} before the settings of the layers until now, and `after` the new ones
 * @returns {Record<string, object>} the same object if nothing has to move
 */
export function followLayers(shapes, parts, before, after) {
  const layersOf = (id) => parts.filter((part) => !part.missing && (GROUPS[id] ?? ['face']).includes(part.id));
  const following = Object.keys(shapes).filter((id) => (id === 'face' || GROUPS[id]) &&
    layersOf(id).some((part) => isMoved(part.id, before, after)));
  if (!following.length) return shapes;
  return { ...shapes, ...Object.fromEntries(following.map((id) => {
    const layers = layersOf(id);
    return [id, moved(shapes[id], id === 'face' ? withFace(layers[0], before, after) : withGroup(layers, before, after))];
  })) };
}

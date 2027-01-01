// The layers of an eye, and those of the mouth, only fit as long as they move and grow together. An AI gets them as one thing, and
// where each of the layers goes is worked out here.
import { compactLayer, offsetOf } from './layer-stage.js';
import { GROUPS } from './shape-points.js';

const MIDDLE = 0.5;
// An eyebrow stays where it is when its eye gets larger.
const layersOf = (id) => GROUPS[id].filter((layer) => !layer.startsWith('brow'));
export const SETS = { eyeR: layersOf('eyeR'), eyeL: layersOf('eyeL'), mouth: layersOf('mouth') };
const SETTINGS = {
  x: { range: [-60, 60], step: 1, label: 'layer.offsetX', now: 0 },
  y: { range: [-60, 60], step: 1, label: 'layer.offsetY', now: 0 },
  scale: { range: [0.6, 1.6], step: 0.01, label: 'layer.scale', now: 1 },
};

/** The middle of what is around some parts, where the editor has put them. */
function middleOf(parts, layers) {
  const along = (start, length) => {
    const places = parts.map((part) => part[start] + offsetOf(layers, part.id)[start]),
      ends = parts.map((part, i) => places[i] + part[length]);
    return (Math.min(...places) + Math.max(...ends)) / 2;
  };
  return { x: along('x', 'width'), y: along('y', 'height') };
}

// A layer grows around a place of its own, which has to go away from the middle as well.
function grown(part, layers, middle, by) {
  const layer = offsetOf(layers, part.id),
    shift = (axis, length, pivot) => (part[axis] + part[length] * (layer[pivot] ?? MIDDLE) + layer[axis] - middle[axis]) * (by - 1);
  return compactLayer({
    ...layers[part.id], scale: layer.scale * by,
    x: layer.x + shift('x', 'width', 'pivotX'), y: layer.y + shift('y', 'height', 'pivotY'),
  });
}
const shifted = (part, layers, axis, by) => compactLayer({ ...layers[part.id], [axis]: offsetOf(layers, part.id)[axis] + by });

/**
 * The settings of the sets that a character has. They tell how a set changes, so each of them is always at rest to begin with.
 * @param {object[]} parts
 * @param {object} layers
 * @returns {[string, object][]} as in `fieldsOf`
 */
export function setFields(parts, layers) {
  return Object.entries(SETS).flatMap(([set, ids]) => {
    const own = parts.filter(({ id, missing }) => ids.includes(id) && !missing);
    if (!own.length || own.some(({ id }) => offsetOf(layers, id).locked)) return [];
    return Object.entries(SETTINGS).map(([name, setting]) => [`set.${set}.${name}`, {
      ...setting, set,
      put(to, value) {
        const middle = middleOf(own, to.layers),
          moved = own.map((part) => [part.id, name === 'scale' ? grown(part, to.layers, middle, value) : shifted(part, to.layers, name, value)]);
        return { ...to, layers: { ...to.layers, ...Object.fromEntries(moved) } };
      },
    }]);
  });
}
/** How an AI gets to know them. */
export const aboutSets = (fields) => Object.keys(SETS).filter((set) => fields.has(`set.${set}.scale`)).map((set) => `set.${set}: ${SETS[set].join(', ')}`);
export const SET_RANGES = Object.fromEntries(Object.entries(SETTINGS).map(([name, { range }]) => [name, range]));

// What somebody has settled about the layers of a PSD, kept with the character for the next time that the file is read.
import { idsOf } from './part-finder.js';

// Two layers of the same name are taken for the same one if they share so much of the place that they cover together.
const ALIKE = 0.3;

const pathOf = ({ groups, name }) => [...groups, name].join('/');
// As shares of the canvas, so that the file may be saved in another size.
const placeOf = ({ box }, { width, height }) =>
  box && [box.left / width, box.top / height, box.right / width, box.bottom / height].map((n) => +n.toFixed(4));

function likeness(a, b) {
  if (!a || !b) return 0;
  const area = ([left, top, right, bottom]) => Math.max(0, right - left) * Math.max(0, bottom - top),
    common = area([Math.max(a[0], b[0]), Math.max(a[1], b[1]), Math.min(a[2], b[2]), Math.min(a[3], b[3])]);
  return common / (area(a) + area(b) - common) || 0;
}

// The entry of the record for every layer, or undefined. Names such as "Layer 1" come back for something else.
function pairUp(record, psd) {
  const free = new Set(record ?? []);
  return psd.layers.map((layer) => {
    const path = pathOf(layer), place = placeOf(layer, psd);
    let best, most = ALIKE;
    for (const entry of free) {
      const alike = entry.path === path ? likeness(entry.place, place) : 0;
      if (alike > most) [best, most] = [entry, alike];
    }
    free.delete(best);
    return best;
  });
}

/**
 * The layers that are used, and those that somebody left out.
 * @returns {{ path: string, place: number[], part: string | null, side: string | null, isChosen: boolean }[]}
 */
export function recordOf(psd) {
  return psd.found.flatMap(({ part, side, by }, i) => {
    const isChosen = by === 'you', layer = psd.layers[i];
    return part || isChosen ? [{ path: pathOf(layer), place: placeOf(layer, psd), part, side: side ?? null, isChosen }] : [];
  });
}

/** What was chosen before, for the layers that are still there. */
export const choicesFrom = (record, psd) => new Map(pairUp(record, psd).flatMap((entry, i) => (
  entry?.isChosen ? [[i, { part: entry.part, side: entry.side }]] : [])));

/**
 * The parts that a character got from layers which now belong to other parts, or which somebody has left out. A file with only
 * some of the layers takes nothing away, and neither does a hidden layer.
 */
export function abandonedParts(record, psd, newIds) {
  const pairs = pairUp(record, psd), kept = new Set(newIds), sources = new Map();
  const isElsewhere = (entry, id) => {
    const now = psd.found[pairs.indexOf(entry)];
    return !!now && (!!now.part || now.by === 'you') && !idsOf(now).includes(id);
  };
  for (const entry of record ?? [])
    for (const id of idsOf(entry)) sources.set(id, [...(sources.get(id) ?? []), entry]);
  return [...sources].filter(([id, from]) => !kept.has(id) && from.every((entry) => isElsewhere(entry, id))).map(([id]) => id);
}

/** What is known about the layers of a character after it got the parts `newIds` from a file. */
export function mergeRecords(record, psd, newIds) {
  const pairs = pairUp(record, psd), fresh = recordOf(psd), kept = new Set(newIds);
  const isReplaced = (entry) => {
    const now = psd.found[pairs.indexOf(entry)], ids = idsOf(entry);
    return (!!now && (!!now.part || now.by === 'you')) || (ids.length > 0 && ids.every((id) => kept.has(id)));
  };
  return [...(record ?? []).filter((entry) => !isReplaced(entry)), ...fresh];
}

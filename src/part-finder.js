// Finds out which part of the template every layer of a PSD belongs to: by its name, by its groups, and by where it lies.
import { exactNames } from './exact-names.js';
import { readName } from './part-words.js';

// With so much of a layer on one side of the middle, it belongs to that side.
const CLEAR = 0.85;
// A layer goes with another one that covers so much of it.
const COVERED = 0.5;
// Two pictures of a mouth or an eye that share so much of their place take turns.
const SAME_PLACE = 0.5;
// The gap between two sides may be so far from the middle, as a part of the width of the layer.
const GAP_NEAR = 0.15;
// Feet are in the lowest part of a character, and not taller than this.
const FEET = 0.2;
// A layer that fills so much of the canvas is no part of anybody.
const EVERYWHERE = 0.9;

// These lie on the face, where the place is a better clue to the side than the name.
const ON_FACE = new Set(['white', 'iris', 'glint', 'lower', 'upper', 'shut', 'brow', 'ear', 'side']);
const TAKES_TURNS = new Set(['upper', 'shut', 'smile', 'cavity', 'round']);

/**
 * @typedef {object} Found what is known about a layer
 * @property {string | null} part a part of the template without its side, or null if the layer is not used
 * @property {'R' | 'L' | 'both' | null} side the side of the character. Null for a part that has none
 * @property {'id' | 'label' | 'name' | 'group' | 'clip' | 'place' | 'you' | 'hidden' | 'spare' | 'empty' | null} by how it was
 *   found, or why the layer is not used. Null if nothing is known
 * @property {boolean} isSure
 * @property {number} [split] the first column of the PSD that belongs to the left side of the character
 */

/** The IDs of the parts that a layer is a picture of. */
export const idsOf = ({ part, side }) =>
  !part ? [] : side === 'both' ? [`${part}R`, `${part}L`] : [part + (side ?? '')];

/** Whether every layer has a name of the template, so that nobody has to look at what was found. */
export const isCertain = ({ found }) =>
  found.every(({ part, by }) => by === 'empty' || (part && (by === 'id' || by === 'label')));

const middleOf = ({ left, right }) => (left + right) / 2;
const isUsed = (entry) => !!entry.part;
// What the template or somebody has said about a layer is not up for discussion.
const isOpen = ({ by }) => by !== 'id' && by !== 'you';

/** What the template consists of: its parts, those of them that have two sides, and those that are hidden at rest. */
export function partsOf(doc) {
  const ids = new Set(doc.parts.map(({ id }) => id)), pairs = new Set(), all = new Set(), resting = new Set();
  for (const { id, hidden } of doc.parts) {
    const base = id.slice(0, -1), isPaired = ids.has(`${base}R`) && ids.has(`${base}L`), part = isPaired ? base : id;
    all.add(part);
    if (isPaired) pairs.add(part);
    if (hidden) resting.add(part);
  }
  return { all, pairs, resting };
}

function firstLook(layer, kinds, exact) {
  if (!layer.ink) return { part: null, side: null, by: 'empty', isSure: true };
  const known = exact(layer.name);
  if (known) {
    const [id] = known.ids, isPaired = !kinds.all.has(id), part = isPaired ? id.slice(0, -1) : id;
    return { part, side: isPaired && known.ids.length === 1 ? id.at(-1) : null, by: known.by, isSure: true };
  }
  const read = readName(layer.name, layer.groups);
  if (!read || (read.part && !kinds.all.has(read.part))) return { part: null, side: read?.side ?? null, by: null, isSure: false };
  return read;
}

const chosen = ({ part, side = null }, kinds) =>
  ({ part, side: part && kinds.pairs.has(part) ? side : null, by: 'you', isSure: true });

// Shadows and patterns are often clipped to what they are painted on, and named after nothing.
const withClips = (found, layers) => found.reduce((list, entry, i) => {
  const base = layers[i].clip?.map((at) => list[at]).find(isUsed);
  const follows = base && !entry.isSure && entry.by !== 'you';
  return [...list, follows ? { ...base, by: 'clip', isSure: base.isSure } : entry];
}, []);

function withHair(found) {
  const face = found.findLastIndex(({ part }) => part === 'face');
  return found.map((entry, i) => (entry.kind !== 'hair' ? entry
    : { part: face < 0 || i > face ? 'bangs' : 'back', side: null, by: entry.by, isSure: false }));
}

// The middle of the face and of the body, which may lean to one side.
function middles(found, layers, psd, doc) {
  const middle = (part) => {
    const boxes = found.flatMap((entry, i) => (entry.part === part && !layers[i].hidden ? [layers[i].box] : []));
    if (!boxes.length) return null;
    return middleOf({ left: Math.min(...boxes.map((b) => b.left)), right: Math.max(...boxes.map((b) => b.right)) });
  };
  const stage = (doc.splitX ?? doc.w / 2) / doc.w * psd.width,
    face = middle('face') ?? middle('nose') ?? middle('neck') ?? stage;
  return { face, body: middle('neck') ?? middle('body') ?? face };
}

// On the picture, the right side of the character is on the left.
function sideByPlace({ columns, ink }, middle) {
  const share = columns.reduce((sum, amount, x) => (x + 0.5 < middle ? sum + amount : sum), 0) / ink;
  return share >= CLEAR ? 'R' : share <= 1 - CLEAR ? 'L' : null;
}

function gapNear({ columns, box }, middle) {
  const reach = (box.right - box.left) * GAP_NEAR, from = Math.max(box.left + 1, Math.ceil(middle - reach)),
    to = Math.min(box.right - 1, Math.floor(middle + reach));
  let best = Math.round(middle);
  for (let x = from; x <= to; x++)
    if (columns[x] < columns[best] || (columns[x] === columns[best] && Math.abs(x - middle) < Math.abs(best - middle))) best = x;
  return best;
}

const otherSide = { R: 'L', L: 'R' };

function withSides(found, layers, kinds, middle) {
  const middleFor = (part) => (ON_FACE.has(part) ? middle.face : middle.body),
    places = found.map((entry, i) => (kinds.pairs.has(entry.part) ? sideByPlace(layers[i], middleFor(entry.part)) : null));
  // Some people name the sides as they see them on the picture.
  const isTold = (entry, i) => isOpen(entry) && otherSide[entry.side] && places[i],
    told = found.flatMap((entry, i) => (isTold(entry, i) ? [places[i] === entry.side] : [])),
    right = told.filter(Boolean).length, isTurned = told.length - right > Math.max(1, right);
  return found.map((entry, i) => {
    if (!kinds.pairs.has(entry.part)) return { ...entry, side: null };
    const said = isTurned && isOpen(entry) ? otherSide[entry.side] ?? entry.side : entry.side;
    const side = !isOpen(entry) ? said ?? places[i] ?? 'both'
      : said === 'both' ? said : ON_FACE.has(entry.part) ? places[i] ?? said ?? 'both' : said ?? places[i] ?? 'both';
    return { ...entry, side, ...(side === 'both' && { split: gapNear(layers[i], middleFor(entry.part)) }) };
  });
}

function withLimbs(found, layers) {
  const arms = new Set(found.filter(({ part }) => part === 'arm').flatMap(idsOf)),
    boxes = layers.filter((_, i) => found[i].part).map(({ box }) => box), bottom = Math.max(...boxes.map((b) => b.bottom)),
    feet = (bottom - Math.min(...boxes.map((b) => b.top))) * FEET;
  return found.map((entry, i) => {
    if (!isOpen(entry)) return entry;
    if (entry.part === 'hand' && !idsOf({ ...entry, part: 'arm' }).some((id) => arms.has(id))) return { ...entry, part: 'arm' };
    return entry.part === 'thigh' && layers[i].box.top >= bottom - feet ? { ...entry, part: 'shoe' } : entry;
  });
}

// Every part has one place in the row of the template. What is painted on the other side of something than the rest of its part
// needs a part that is there: `isBelow` those parts, or else above them.
const ELSEWHERE = [
  { of: ['skirt', 'body'], isBelow: true, than: ['thigh', 'calf'], goesTo: 'tail' },
  { of: ['body'], isBelow: true, than: ['neck'], goesTo: 'neck' },
  { of: ['body'], isBelow: false, than: ['skirt'], goesTo: 'belt' },
];
function withDepths(found, layers) {
  return ELSEWHERE.reduce((list, { of, isBelow, than, goesTo }) => {
    const places = list.flatMap(({ part }, i) => (than.includes(part) && !layers[i].hidden ? [i] : [])), [first] = places,
      last = places.at(-1);
    const isBefore = (i) => (isBelow ? i < first : i > last), isAfter = (i) => (isBelow ? i > last : i < first);
    const isElsewhere = (entry, i) => of.includes(entry.part) && isOpen(entry) && isBefore(i) &&
      places.some((j) => shared(layers[i], layers[j]) > 0) && list.some(({ part }, j) => part === entry.part && isAfter(j));
    if (!places.length) return list;
    return list.map((entry, i) => (isElsewhere(entry, i) ? { ...entry, part: goesTo, by: 'place', isSure: false } : entry));
  }, found);
}

// Every pair of layers may have to be compared, again and again, so the empty cells are passed over.
const spots = new WeakMap();
function spotsOf({ cells }) {
  if (!spots.has(cells)) spots.set(cells, Uint32Array.from([...cells.keys()].filter((i) => cells[i])));
  return spots.get(cells);
}
const isApart = (a, b) => !a || !b || a.right <= b.left || b.right <= a.left || a.bottom <= b.top || b.bottom <= a.top;
/** How much of two layers is in the same place. */
function shared(a, b) {
  if (isApart(a.box, b.box)) return 0;
  const [few, many] = spotsOf(a).length < spotsOf(b).length ? [a, b] : [b, a];
  return spotsOf(few).reduce((sum, i) => sum + Math.min(few.cells[i], many.cells[i]), 0);
}

function withPlaces(found, layers, psd) {
  return found.map((entry, i) => {
    const layer = layers[i];
    if (entry.by || layer.ink > psd.width * psd.height * EVERYWHERE) return entry;
    // What is painted under a part of its own has only something above it.
    const holds = (j) => isUsed(found[j]) && !layers[j].hidden && shared(layer, layers[j]) >= COVERED * layer.ink,
      all = [...found.keys()], at = all.slice(0, i).findLast(holds) ?? all.slice(i + 1).find(holds);
    return at === undefined ? entry : { part: found[at].part, side: null, by: 'place', isSure: false };
  });
}

const without = (by) => ({ part: null, side: null, by, isSure: true });

const withoutHidden = (found, layers, kinds) => found.map((entry, i) => {
  const isWanted = !layers[i].hidden || !entry.part || !isOpen(entry) || kinds.resting.has(entry.part);
  return isWanted ? entry : without('hidden');
});

// Files for games hold a picture for every moment of a blink. Together they would be a blot.
function withoutSpares(found, layers) {
  const isPicture = (entry) => TAKES_TURNS.has(entry.part) && isOpen(entry);
  const takesTurns = (i, j) => found[i].part === found[j].part && found[i].side === found[j].side && isPicture(found[j]) &&
    shared(layers[i], layers[j]) >= SAME_PLACE * Math.max(layers[i].ink, layers[j].ink);
  return found.map((entry, i) => {
    if (!isPicture(entry) || entry.isSure) return entry;
    const isBeaten = found.some((other, j) => j !== i && takesTurns(i, j) && (other.isSure || j > i));
    return isBeaten ? without('spare') : entry;
  });
}

/**
 * @param {import('./psd-layers.js').PsdLayer[]} layers from the lowest to the highest
 * @param {{ width: number, height: number }} psd
 * @param {object} doc the template
 * @param {Map<number, { part: string | null, side?: string | null }>} [choices] what somebody chose for layers, by their place in
 *   the row
 * @returns {Found[]} one for every layer
 */
export function findParts(layers, psd, doc, choices = new Map()) {
  const kinds = partsOf(doc), exact = exactNames(doc);
  const looked = layers.map((layer, i) =>
    (choices.has(i) && layer.ink ? chosen(choices.get(i), kinds) : firstLook(layer, kinds, exact)));
  const named = withoutHidden(withHair(withClips(looked, layers)), layers, kinds);
  const placed = withPlaces(named, layers, psd), middle = middles(placed, layers, psd, doc),
    sided = withSides(withDepths(placed, layers), layers, kinds, middle);
  return withoutSpares(withLimbs(sided, layers), layers);
}

// Which layers an AI means when it names one that is to be drawn again. Everything that comes from there is only text.
import { isSign } from './hands.js';
import { isListed, offsetOf } from './layer-stage.js';

/** Each of them takes a minute and a picture of the user's plan. */
export const MOST_DRAWINGS = 3;
const LONGEST_WISH = 1000;
const PAIRED = /^(.+)([RL])$/;

/** The name of some layers that are drawn together: their own one, or the one that both sides have in common. */
export const unitOf = (ids) => (ids.length > 1 ? ids[0].slice(0, -1) : ids[0]);

/**
 * @param {object[]} parts
 * @param {string} name a layer, or what the same one of both sides is called without R and L
 * @returns {string[][]} the layers of each drawing. Both sides are one where they can be cut apart, and so look alike.
 */
export function targetsOf(parts, name) {
  const byId = new Map(parts.filter((part) => isListed(part) && !part.missing).map((part) => [part.id, part]));
  if (byId.has(name)) return [[name]];
  const both = ['R', 'L'].map((side) => byId.get(name + side)).filter((part) => part && !isSign(part.id)),
    [left, right] = [...both].sort((a, b) => a.x - b.x);
  if (right && left.x + left.width <= right.x) return [both.map(({ id }) => id)];
  return both.map(({ id }) => [id]);
}

// An AI may name both sides one by one although they are to look alike.
function joined(wanted) {
  const wishOf = new Map(wanted.map(({ layer, wish }) => [layer, wish]));
  const isTwin = (name) => {
    const [, , side] = name.match(PAIRED) ?? [], other = side && name.slice(0, -1) + (side === 'R' ? 'L' : 'R');
    return !!other && !isSign(name) && wishOf.get(other) === wishOf.get(name);
  };
  return wanted.map(({ layer, wish }) => ({ layer: isTwin(layer) ? layer.slice(0, -1) : layer, wish }));
}

/**
 * @param {{ parts: object[] }} doc
 * @param {{ layers: object }} state
 * @param {{ layer: string, wish: string }[]} wanted
 * @returns {{ drawings: { ids: string[], wish: string }[], refused: string[] }} `refused` are names that stand for nothing here,
 *   layers that are locked, and what is too much at once
 */
export function planDrawings(doc, state, wanted) {
  const all = new Map(), refused = [];
  for (const { layer, wish } of joined(wanted)) {
    const targets = targetsOf(doc.parts, layer).filter((ids) => !ids.some((id) => offsetOf(state.layers, id).locked));
    if (!targets.length) refused.push(layer);
    for (const ids of targets) all.set(ids.join(), { ids, wish: wish.trim().slice(0, LONGEST_WISH) });
  }
  const drawings = [...all.values()].filter(({ wish }) => wish);
  return {
    drawings: drawings.slice(0, MOST_DRAWINGS),
    refused: [...new Set([...refused, ...drawings.slice(MOST_DRAWINGS).map(({ ids }) => unitOf(ids))])],
  };
}

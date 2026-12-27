// How the parts of a character swing. The numbers were chosen for the lengths that the parts of the template have.
import { clamp, limits } from './motion.js';

// Which part tells how long something is, and whether it belongs to the head.
const LENGTHS = {
  bangs: ['bangs', 'head'], sideR: ['sideR', 'head'], sideL: ['sideL', 'head'], back: ['back', 'head'], ears: ['earL', 'head'],
  flower: ['flower', 'head'], tail: ['tail', 'body'], skirt: ['skirt', 'body'], belt: ['belt', 'body'],
};
// The end of a cloth moves by so many pixels. The bend of a lock of hair already depends on how long the lock is.
const CLOTHS = ['tail', 'skirt', 'belt'];
const LEAST = 0.5;
const MOST = 1.6;

/**
 * Short parts swing faster than long ones, as a short pendulum does, and the end of a short cloth does not swing as far.
 * @param {{ groups: Record<string, number[]> }} doc the model of the template
 * @param {{ id: string, height: number }[]} usual the parts of the template
 * @param {{ frame?: object, parts: { id: string, height: number, missing?: boolean }[] }} model see `fitDoc`
 * @returns the settings that suit a character
 */
export function fitGroups({ groups }, usual, { frame, parts }) {
  if (!frame) return groups;
  const heightIn = (all, id) => all.find((part) => part.id === id && !part.missing)?.height;
  return Object.fromEntries(Object.entries(groups).map(([group, values]) => {
    const [id, bone] = LENGTHS[group] ?? [], own = heightIn(parts, id), before = heightIn(usual, id);
    if (!own || !before) return [group, values];
    const share = own / frame[bone].scale / before, faster = clamp(Math.sqrt(1 / share), LEAST, MOST),
      further = CLOTHS.includes(group) ? clamp(share, LEAST, MOST) : 1;
    return [group, [further, faster, 1, 1].map((times, i) =>
      clamp(Math.round(values[i] * times * 100) / 100, ...limits[i]))];
  }));
}

/**
 * Another version of a character may have parts of other lengths. What somebody has set stays.
 * @param {Record<string, number[]>} groups the settings so far
 * @param {Record<string, number[]>} before what suited the version so far
 * @param {Record<string, number[]>} after what suits the next one
 */
export const refitGroups = (groups, before, after) => Object.fromEntries(Object.entries(groups).map(([group, values]) =>
  [group, String(values) === String(before[group]) ? after[group] : values]));

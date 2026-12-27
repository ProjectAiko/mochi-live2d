// From a PSD file to what is stored about a character.
import { abandonedParts, choicesFrom, mergeRecords, recordOf } from './part-choices.js';
import { isCertain } from './part-finder.js';
import { INSTEAD, makeParts } from './part-maker.js';
import { openPsd } from './psd.js';

/**
 * Reads a PSD, and lets somebody look at what was found unless every layer has a name of the template.
 * @param {File} file
 * @param {{ doc: object, makeCanvas: Function, picker: { ask: Function }, record?: object[], settled?: object[] }} options
 *   `record` is what was settled about the layers of the character the last time, `settled` what was found when saving it failed
 * @returns null if they changed their mind
 */
export async function readCharacter(file, { doc, makeCanvas, picker, record, settled }) {
  const opened = openPsd(await file.arrayBuffer(), doc, makeCanvas), isKnown = isCertain(opened),
    look = () => picker.ask(opened, { doc, choices: choicesFrom(record, opened) });
  const found = settled ?? (isKnown ? opened.found : await look());
  if (!found) return null;
  const { width, height, layers } = opened;
  return { ...makeParts(opened, found, doc, makeCanvas), width, height, layers, found, isKnown };
}

const storedAs = ({ x, y, width, height, url }) => ({ x, y, width, height, url });

/** The new pictures of a character, as they are stored. */
export const overridesOf = (updates) => Object.fromEntries(updates.map((update) => [update.id, storedAs(update)]));

/** What is kept about the layers of a new character. A file with the names of the template needs none of it. */
export const recordFor = (payload) => (payload.found && !payload.isKnown ? recordOf(payload) : null);

// A picture that was only painted for another part does not take the place of a real one, or of one that suits it better.
function isWanted(id, borrowed, before, lent) {
  if (!borrowed[id] || !before[id]) return true;
  const rank = (from) => INSTEAD[id].indexOf(from);
  return !!lent[id] && rank(borrowed[id]) <= rank(lent[id]);
}

/**
 * What changes for a character that gets the pictures of another file.
 * @param {object} existing the character as it is stored
 * @param {object} payload see `readCharacter`
 */
export function planUpdate(existing, payload) {
  const { updates, borrowed = {}, isKnown = !payload.found } = payload, before = existing?.partOverrides ?? {},
    lent = existing?.borrowed ?? {}, record = existing?.layerParts ?? [];
  const fresh = updates.filter(({ id }) => isWanted(id, borrowed, before, lent)), ids = fresh.map(({ id }) => id);
  const removed = isKnown ? [] : abandonedParts(record, payload, ids).filter((id) => before[id]);
  const without = (entries) => entries.filter(([id]) => !removed.includes(id)), changed = overridesOf(fresh);
  const isWhole = Object.keys(before).every((id) => ids.includes(id) || removed.includes(id));
  return {
    changed, removed, partOverrides: Object.fromEntries(without(Object.entries({ ...before, ...changed }))),
    borrowed: Object.fromEntries([
      ...without(Object.entries(lent)).filter(([id]) => !ids.includes(id)),
      ...Object.entries(borrowed).filter(([id]) => ids.includes(id)),
    ]),
    layerParts: isKnown ? record : mergeRecords(record, payload, ids),
    layerOrder: isWhole ? payload.layerOrder : existing.layerOrder,
  };
}

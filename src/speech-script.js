import { NO_EXPRESSION } from './expressions.js';
import { moodOf } from './moods.js';
import { linesOf } from './speech-lines.js';

const NOTHING = { face: null, act: null };

/**
 * Reads a text that may come in pieces. The face of a mark stays until another one comes, even if that is in another piece.
 *
 * @returns {typeof scriptOf}
 */
export function createScript() {
  // Before the first mark, the words decide.
  let marked = null;
  return function read(text, { pace = 1, voice = '', readTag, isReading = true } = {}) {
    return linesOf(text, pace, readTag)
      .map(({ text: written, spoken, tags }) => {
        const mood = isReading ? moodOf(written, voice) : NOTHING,
          faces = tags.filter((tag) => 'face' in tag),
          acts = tags.filter((tag) => 'act' in tag);
        if (faces.length) marked = faces.at(-1).face;
        return { text: written, spoken, face: marked ?? mood.face, act: acts.at(-1)?.act ?? mood.act };
      })
      .filter(({ spoken, face, act }) => spoken || act || (face && face !== NO_EXPRESSION));
  };
}

/**
 * Cuts a text into lines and tells how each of them is acted.
 *
 * @param {string} text
 * @param {{ pace?: number, voice?: string, readTag?: Function, isReading?: boolean }} [how] the speed and the language of the
 *   voice, what marks mean, and whether the words themselves say how a line is acted
 * @returns {{ text: string, spoken: string, face: string | null, act: string | null }[]} a line without anything to say only
 *   shows its face or its movement. The face is `none` if a mark asks for no face at all
 */
export const scriptOf = (text, how) => createScript()(text, how);

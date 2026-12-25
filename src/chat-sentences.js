import { CLOSING, END } from './speech-lines.js';

// Everything up to the last sentence that is surely over: what comes behind it is neither one more mark nor a closing quote.
const OVER = new RegExp(`^[^]*(?:[${END}]|\\.(?=[\\s.${CLOSING}]))[${CLOSING}]*(?=[^${END}${CLOSING}.])`, 'u');
const overIn = (text) => OVER.exec(text)?.[0] ?? '';
// Marks such as [happy] at the end, of which the last one may still be open. They are for the sentence behind them.
const MARKS = /(?:[[［【][^[\]［］【】\n]{1,30}[\]］】]\s*)*(?:[[［【][^[\]［］【】\n]{0,30})?$/u;

/**
 * Hands on a text that arrives in pieces as soon as a sentence is there, so that a voice can begin before the text is over.
 *
 * @param {(text: string) => void} onSentences gets one sentence or several of them
 */
export function createSentences(onSentences) {
  let rest = '';

  function handOn(length) {
    const text = rest.slice(0, length);
    rest = rest.slice(length);
    if (text.trim()) onSentences(text);
  }
  return {
    /** @param {string} text the next piece */
    add(text) {
      rest += text;
      const over = overIn(rest),
        marks = over.search(MARKS);
      // Something stands behind what is over, and here that is the first mark.
      handOn((marks < over.length ? overIn(over.slice(0, marks) + '[') : over).length);
    },
    /** There are no more pieces. */
    finish() {
      handOn(rest.length);
    },
  };
}

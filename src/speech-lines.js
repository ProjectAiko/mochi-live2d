import { withoutSmileys } from './smileys.js';

// A line of so many letters takes some ten seconds at the usual speed. Online voices fall silent in the middle of longer ones,
// and nobody can say so much in one breath. A character that is a syllable of its own counts as two letters.
const LONGEST = 100;
const SYLLABIC = '\\p{Script=Han}\\p{Script=Hiragana}\\p{Script=Katakana}\\p{Script=Hangul}';
const SYLLABLES = new RegExp(`[${SYLLABIC}\\p{N}]`, 'gu');

/** What ends a sentence, and what can stand behind that. Both go between the brackets of a pattern. */
export const END = '。．！？!?…\\n';
export const CLOSING = '」』）)】》〉”’"\'';
// A mark such as [happy] says how a sentence is acted. Until the text is cut, a sign that no font has keeps the place of each.
const TAG = /[[［【]([^[\]［］【】\n]{1,30})[\]］】]/gu;
const PLACES = '\\ue000-\\uf8ff';
const SIGNS = new RegExp(`[${PLACES}]`, 'g');
const IN_FRONT_OF_SIGNS = new RegExp(`(?=[${PLACES}])`);
const FIRST_SIGN = 0xe000;
const MOST_TAGS = 6400;

// A sentence ends at a mark, together with the marks and the closing quotes behind it. A dot only counts in front of a space.
const SENTENCE = new RegExp(`[^${END}]*?(?:(?:[${END}]|\\.(?=[\\s.${CLOSING}${PLACES}]|$))+[${CLOSING}]*|$)`, 'gu');
// The commas in a number do not count.
const CLAUSE = /(?:\d[,:](?=\d)|[^，,、;；:：])*[，,、;；:：]*/g;
const WORD = new RegExp(`[^\\s${SYLLABIC}]{1,20}\\s*|[^]`, 'gu');

const ADDRESS = /https?:\/\/[!-~]*[\w/=&#%-]/g;
// These are pictures of other marks.
const MARKS = { '⁉': '!?', '‼': '!!', '❓': '?', '❔': '?', '❗': '!', '❕': '!' };
const MARK = /([⁉‼❓❔❗❕])[\ufe0e\ufe0f]?/g;
// Marks of a text format in one line. A star between two numbers is none of them.
const FORMAT = /(\d\s?\*+(?=\s?\d))|\*+|`+|~~|^\s*(?:#+|[>+-])\s+(?:#+\s+)*|(\s)(?:#+\s+)+/g;

// A mark with the blank behind it, and one at the end of a text that somebody is still writing.
const SHOWN_TAG = new RegExp(TAG.source + '[ \\u3000]?', 'gu');
const OPEN_TAG = /[[［【][^[\]［］【】\n]{0,30}$/u;

/** How a text looks without the marks that mean something. */
export const withoutTags = (text, readTag) =>
  text.replace(SHOWN_TAG, (all, name) => (readTag(name.trim()) ? '' : all)).replace(OPEN_TAG, '');

const hasWords = (text) => /[\p{L}\p{N}]/u.test(text);
/** How long it takes to say a text: about a tenth of a second for each of these. */
export const lengthOf = (text) => [...text].length + (text.match(SYLLABLES)?.length ?? 0);

// What a voice reads of a line.
const speakable = (text) => withoutSmileys(text).replace(FORMAT, '$1$2').replace(/\s+/g, ' ').trim();

// Puts pieces together again, as many as fit into a line.
function pack(pieces, most) {
  const lines = [];
  let length = most;
  for (const piece of pieces) {
    const more = lengthOf(piece),
      isFull = length + more > most;
    lines.push(isFull ? piece : lines.pop() + piece);
    length = isFull ? more : length + more;
  }
  return lines;
}

// Cuts a sentence that is too long at its commas, and between two words if that is not enough.
function shorten(sentence, most) {
  if (lengthOf(sentence) <= most) return [sentence];
  const clauses = sentence.match(CLAUSE).filter(Boolean);
  return pack(clauses.flatMap((clause) => (lengthOf(clause) > most ? pack(clause.match(WORD), most) : clause)), most);
}

// The face changes in the middle of a sentence with two marks, so the second one begins another line.
function cutAtTags(sentence) {
  const lines = [''];
  for (const piece of sentence.split(IN_FRONT_OF_SIGNS)) {
    const last = lines.at(-1);
    if (hasWords(last) && last.search(SIGNS) >= 0) lines.push(piece);
    else lines.push(lines.pop() + piece);
  }
  return lines;
}

// What stands behind a sentence belongs to it.
const join = (last, more) =>
  last ? { ...last, text: last.text + more.text, tags: [...last.tags, ...more.tags] } : { ...more, spoken: '' };

/**
 * Cuts a text into lines that are said one after the other.
 *
 * @param {string} text
 * @param {number} pace the speed of the voice. A slow one gets shorter lines
 * @param {(name: string) => object | null} readTag tells what a mark means, or null if the brackets are a part of the text
 * @returns {{ text: string, spoken: string, tags: object[] }[]} each line as it was written, what a voice reads of it, and its
 *   marks. A line that only has a smiley or a mark has nothing to read
 */
export function linesOf(text, pace = 1, readTag = () => null) {
  const tags = [];
  const keepPlace = (all, name) => {
    const tag = readTag(name.trim());
    if (!tag) return all;
    return tags.length < MOST_TAGS ? String.fromCharCode(FIRST_SIGN + tags.push(tag) - 1) : '';
  };
  const marked = text.replace(SIGNS, '').replace(TAG, keepPlace),
    plain = marked.replace(ADDRESS, ' ').replace(MARK, (_, mark) => MARKS[mark]).replace(/\r/g, ''),
    sentences = (plain.match(SENTENCE) ?? []).filter((sentence) => sentence.trim()).flatMap(cutAtTags),
    lines = [];
  let waiting = [];
  for (const piece of sentences.flatMap((sentence) => shorten(sentence, LONGEST * Math.min(1, pace)))) {
    const written = piece.replace(SIGNS, ''),
      own = (piece.match(SIGNS) ?? []).map((sign) => tags[sign.charCodeAt(0) - FIRST_SIGN]),
      line = { text: written.trim(), spoken: speakable(written), tags: [...waiting, ...own] };
    waiting = [];
    if (hasWords(line.spoken)) lines.push(line);
    else if (withoutSmileys(written) !== written) lines.push(join(lines.pop(), line));
    // A mark that stands alone is there for the next sentence.
    else waiting = line.tags;
  }
  // The last mark of a text is about its last line, unless that has one already.
  if (waiting.length) lines.push(join(lines.at(-1)?.tags.length ? null : lines.pop(), { text: '', spoken: '', tags: waiting }));
  return lines;
}

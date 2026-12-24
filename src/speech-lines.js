// A line of so many letters takes some ten seconds at the usual speed. Online voices fall silent in the middle of longer ones,
// and nobody can say so much in one breath. A character that is a syllable of its own counts as two letters.
const LONGEST = 100;
const SYLLABIC = '\\p{Script=Han}\\p{Script=Hiragana}\\p{Script=Katakana}\\p{Script=Hangul}';
const SYLLABLES = new RegExp(`[${SYLLABIC}\\p{N}]`, 'gu');

const END = '。．！？!?…\\n';
const CLOSING = '」』）)】》〉”’"\'';
// A sentence ends at a mark, together with the marks and the closing quotes behind it. A dot only counts in front of a space.
const SENTENCE = new RegExp(`[^${END}]*?(?:(?:[${END}]|\\.(?=[\\s.${CLOSING}]|$))+[${CLOSING}]*|$)`, 'gu');
// The commas in a number do not count.
const CLAUSE = /(?:[^，,、;；:：]|(?<=\d)[,:](?=\d))*[，,、;；:：]*/g;
const WORD = new RegExp(`[^\\s${SYLLABIC}]{1,20}\\s*|[^]`, 'gu');

const ADDRESS = /https?:\/\/[!-~]*[\w/=&#%-]/g;
// These are pictures of other marks.
const MARKS = { '⁉': '!?', '‼': '!!', '❓': '?', '❔': '?', '❗': '!', '❕': '!' };
const MARK = /([⁉‼❓❔❗❕])\ufe0f?/g;
const PICTURES = /[\p{Extended_Pictographic}\p{Emoji_Modifier}\p{Regional_Indicator}♪♫♬♩♡☆★✧✦\u200d\ufe0f\u20e3]+/gu;
const BRACKETS = /[（(]([^()（）]{1,14})[)）]/g;
// What eyes and mouths are made of in a face such as (^_^), which has two real letters at most. Some people write a word instead.
const FACIAL = /[\^＾_＿´`｀ωДд∀▽∇≧≦ﾟ゜°￣•◕◡‿﹏╥]|[>＞].*[<＜]/gu;
const UNIT = /^(?:°[CF]|[℃℉%％‰\p{Sc}])$/u;
const REMARK = /^(?:笑+|爆笑|苦笑|大笑|偷笑|泣|涙|淚|泪|汗|怒|照れ?|驚|草|哭|害羞|lol|w+)$/i;
// Marks of a text format. A star between two numbers is none of them.
const FORMAT = /(?<!\*|\d\s?)\*+|\*+(?!\*|\s?\d)|`+|~~|^\s*(?:#+|[>+-])\s+|(?<=\s)#+\s+/gm;

const hasWords = (text) => /[\p{L}\p{N}]/u.test(text);
const lengthOf = (text) => [...text].length + (text.match(SYLLABLES)?.length ?? 0);

function isFace(text) {
  const rest = text.replace(FACIAL, '');
  if (UNIT.test(text)) return false;
  return !hasWords(text) || REMARK.test(text) || (rest !== text && !/\d|\p{L}.*\p{L}.*\p{L}/u.test(rest));
}
// Smileys are only there for the eyes.
const withoutSmileys = (text) =>
  text.replace(PICTURES, '').replace(BRACKETS, (all, inside) => (isFace(inside) ? '' : all));
// What a voice reads of a line.
const speakable = (text) => withoutSmileys(text).replace(FORMAT, '').replace(/\s+/g, ' ').trim();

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

/**
 * Cuts a text into lines that are said one after the other.
 *
 * @param {string} text
 * @param {number} pace the speed of the voice. A slow one gets shorter lines
 * @returns {{ text: string, spoken: string }[]} each line as it was written, and what a voice reads of it. That is nothing if a
 *   line only has a smiley
 */
export function linesOf(text, pace = 1) {
  const plain = text.replace(ADDRESS, ' ').replace(MARK, (_, mark) => MARKS[mark]).replace(/\r/g, ''),
    sentences = (plain.match(SENTENCE) ?? []).filter((sentence) => sentence.trim()),
    lines = [];
  for (const piece of sentences.flatMap((sentence) => shorten(sentence, LONGEST * Math.min(1, pace)))) {
    const line = { text: piece.trim(), spoken: speakable(piece) };
    if (hasWords(line.spoken)) lines.push(line);
    else if (withoutSmileys(piece) !== piece) {
      // A smiley behind a sentence belongs to it.
      const last = lines.pop();
      lines.push(last ? { ...last, text: last.text + line.text } : { ...line, spoken: '' });
    }
  }
  return lines;
}

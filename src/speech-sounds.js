import { readEnglish, readLetters } from './english-sounds.js';
import { CONSONANT, GLIDE, VOWELS } from './mouth-shapes.js';
import { syllableOf } from './pinyin.js';

// How long these take in seconds, for a voice of an ordinary speed.
const SYLLABLE = 0.21;
const MORA = 0.125;
const LETTER = 0.07;
const COMMA = 0.2;
const STOP = 0.38;

// Kana by the vowel that they end with.
const ROWS = {
  a: 'アカサタナハマヤラワガザダバパァャヮヵヷ',
  i: 'イキシチニヒミリヰギジヂビピィヸ',
  u: 'ウクスツヌフムユルグズヅブプヴゥュ',
  e: 'エケセテネヘメレヱゲゼデベペェヶヹ',
  o: 'オコソトノホモヨロヲゴゾドボポォョヺ',
};
const KANA = new Map(Object.entries(ROWS).flatMap(([vowel, row]) => [...row].map((kana) => [kana, vowel])));
const DIGITS = {
  zh: [...'零一二三四五六七八九'],
  ja: ['ゼロ', 'イチ', 'ニ', 'サン', 'ヨン', 'ゴ', 'ロク', 'ナナ', 'ハチ', 'キュウ'],
  en: ['zero', 'one', 'two', 'three', 'four', 'five', 'six', 'seven', 'eight', 'nine'],
};

// Chinese vowels that are not said as they are spelled. After j, q, x and y a "u" is an "ü".
const FINALS = { ian: 'ien', iu: 'iou', ui: 'uei', un: 'uen', er: 'e' };
const FRONT_FINALS = { uan: 'uen', un: 'un' };

// Gives a syllable its length. The vowel that opens the mouth most gets the most of it.
function fill(shapes, seconds) {
  const main = shapes.findIndex((shape) => 'aeo'.includes(shape)),
    weights = shapes.map((shape, i) => (i === main ? 2 : VOWELS.includes(shape) ? 1 : 0.5)),
    all = weights.reduce((sum, weight) => sum + weight, 0);
  return shapes.map((shape, i) => [shape, (seconds * weights[i]) / all]);
}

function readChinese(character, seconds) {
  const [, first, rest] = /^([^aeiouvwy]*)(.*)$/.exec(syllableOf(character)),
    isFront = /[jqx]$/.test(first) || rest.startsWith('y'),
    final = rest.replace(/^y(?=[iu])|^w(?=u)/, '').replace('y', 'i').replace(/[vw]/, 'u');
  const said = (isFront && FRONT_FINALS[final]) || FINALS[final] || final.replace('ng', 'n'),
    start = /^[bpm]/.test(first) ? 'm' : first === 'f' ? 'f' : first && 'c';
  return fill([...start, ...said], seconds);
}

const katakana = (text) => text.replace(/[ぁ-ゖ]/g, (kana) => String.fromCharCode(kana.charCodeAt(0) + 0x60));

// A kana, with a small one behind it if there is one. A long vowel goes on with the last one, whose shape is `before`.
function readKana(text, before) {
  const [kana, small] = katakana(text),
    vowel = KANA.get(small ?? kana);
  if (kana === 'ン' || kana === 'ッ') return [['n', MORA]];
  if (kana === 'ー') return VOWELS.includes(before) ? [[before, MORA]] : [];
  if (text.length === 1 && ((kana === 'ウ' && before === 'o') || (kana === 'イ' && before === 'e'))) return [[before, MORA]];
  if (kana === 'ワ') return [['u', GLIDE / 2], [vowel, MORA - GLIDE / 2]];
  if (/[ァ-オャ-ヨヰヱヲ]/.test(kana)) return [[vowel, MORA]];
  const start = /[マ-モバビブベボパピプペポ]/.test(kana) ? 'm' : /[フヴヷ-ヺ]/.test(kana) ? 'f' : 'c';
  return [[start, CONSONANT], [vowel, MORA - CONSONANT]];
}

const isBetweenDigits = (text, at) => /\d/.test(text[at - 1] ?? '') && /\d/.test(text[at + 1] ?? '');
function pauseAt(text, at) {
  const mark = text[at];
  if (/[.,:]/.test(mark) && isBetweenDigits(text, at)) return 0;
  if (/[。．.!?！？…\n]/.test(mark)) return STOP;
  return /[，,、;；:：]/.test(mark) ? COMMA : 0;
}

const languageOf = (lang) => {
  const base = lang.toLowerCase().split('-')[0];
  return ['yue', 'cmn'].includes(base) ? 'zh' : base;
};
// Words of Latin letters, kana with a small one behind them, and everything else one by one.
const TOKEN = /\p{Script=Latin}[\p{Script=Latin}\p{M}'’]*|[ぁ-ゖァ-ヺ][ぁぃぅぇぉゃゅょゎァィゥェォャュョヮ]?|[^]/gu;

// The sounds of a token as pairs of a shape and its seconds. `last` is the sound in front of it.
function readToken(token, language, last) {
  if (/^[0-9０-９]$/.test(token)) {
    const names = DIGITS[language] ?? DIGITS.en;
    return soundsOf(names[token.normalize('NFKC')], language).map(({ shape, seconds }) => [shape, seconds]);
  }
  if (/^\p{Script=Latin}/u.test(token)) return DIGITS[language] ? readEnglish(token) : readLetters(token);
  if (/^[ぁ-ゖァ-ヺー]/.test(token)) return readKana(token, last?.shape);
  // Kanji are mostly read as two kana that are not far from the Chinese syllable.
  if (syllableOf(token)) return readChinese(token, language === 'ja' ? 2 * MORA : SYLLABLE);
  if (!/^\p{L}$/u.test(token)) return [];
  return [[VOWELS[token.codePointAt(0) % VOWELS.length], /\p{Script=Hangul}/u.test(token) ? SYLLABLE : LETTER]];
}

/**
 * What the mouth does while a voice says a text. This is a good guess, because a text does not tell how it is read.
 *
 * @param {string} text
 * @param {string} lang the language of the voice, such as "zh-TW"
 * @returns {{ at: number, shape: import('./mouth-shapes.js').Shape, seconds: number }[]} `at` is the place in the text
 */
export function soundsOf(text, lang) {
  const language = languageOf(lang),
    sounds = [];
  let han = '';
  for (const { 0: token, index: at } of text.matchAll(TOKEN)) {
    const last = sounds.at(-1),
      pause = pauseAt(text, at);
    if (pause && last?.shape === 'rest') last.seconds = Math.max(last.seconds, pause);
    else if (pause) sounds.push({ at, shape: 'rest', seconds: pause });
    else if (/^[～~]$/.test(token) && VOWELS.includes(last?.shape)) last.seconds += MORA;
    if (syllableOf(token)) han = token;
    // This mark repeats the character in front of it.
    const read = readToken(token === '々' ? han : token, language, last);
    sounds.push(...read.map(([shape, seconds]) => ({ at, shape, seconds })));
  }
  return sounds;
}

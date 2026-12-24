import { CONSONANT, GLIDE, VOWEL, VOWELS } from './mouth-shapes.js';

// English is spelled in many ways. The first rule that fits the rest of a word counts. Capital letters are vowels that are done.
const SPELLINGS = [
  [/^[A-Z]+/, (found) => found.toLowerCase()],
  [/^(eigh|ai|ay)/, () => 'ei'],
  [/^igh/, () => 'ai'],
  [/^(ee|ea|ie|ei|ey)/, () => 'i'],
  [/^(oo|ou|ew|ue|ui)/, () => 'u'],
  [/^(au|aw)/, () => 'o'],
  [/^o[iy]/, () => 'oi'],
  [/^o[aw]/, () => 'ou'],
  [/^u(?=[^aeiou]($|[^aeiou]))/, () => 'a'],
  [/^wh?(?=[aeiou])/, () => 'u'],
  // "My" and "happy" end with the same letter.
  [/^y$/, (_, word) => (/[aeiou]/i.test(word) ? 'i' : 'ai')],
  [/^y/, () => 'i'],
  [/^[aeiou]/, (found) => found],
  [/^(ph|[fv]+)/, () => 'f'],
  [/^[bpm]+/, () => 'm'],
  [/^h/, () => ''],
  [/^[^aeiouybpmfvhA-Z]+/, () => 'c'],
];
// An "e" at the end is silent, and makes the vowel before it a long one.
const LONG = { a: 'EI', i: 'AI', o: 'OU', u: 'U' };
const MAGIC_E = /([aiou])([^aeiouwxy])e([sd]?)$/;
const SILENT_E = /(?<=[aeiouyA-Z].*[^aeiouA-Z])e$/;

// The names of letters, for words such as OBS that are read letter by letter.
const NAMES = {
  a: 'ei', b: 'mi', c: 'ci', d: 'ci', e: 'i', f: 'ef', g: 'ci', h: 'eic', i: 'ai', j: 'cei', k: 'cei', l: 'ec', m: 'em',
  n: 'en', o: 'ou', p: 'mi', q: 'ciu', r: 'a', s: 'ec', t: 'ci', u: 'iu', v: 'fi', w: 'acmuiu', x: 'ec', y: 'uai', z: 'ci',
};
const LONGEST_NAME = 4;
const isSpelled = (word) =>
  (word.length > 1 && word.length <= LONGEST_NAME && word === word.toUpperCase()) || !/[aeiouym]/i.test(word);

// The second of two vowels in a row is short.
const inTime = (shapes) =>
  [...shapes].map((shape, i) => {
    if (!VOWELS.includes(shape)) return [shape, CONSONANT];
    return [shape, VOWELS.includes(shapes[i - 1]) ? GLIDE : VOWEL];
  });

/** The sounds of an English word, as pairs of a shape and its seconds. */
export function readEnglish(text) {
  const letters = text.normalize('NFD').replace(/[^a-z]/gi, ''),
    word = letters.toLowerCase();
  if (isSpelled(letters)) return [...word].flatMap((letter) => inTime(NAMES[letter]));
  const sounds = [];
  let rest = word.replace(MAGIC_E, (_, vowel, middle, end) => LONG[vowel] + middle + end).replace(SILENT_E, '');
  while (rest) {
    const [spelling, shapesOf] = SPELLINGS.find(([rule]) => rule.test(rest)),
      [found] = spelling.exec(rest);
    sounds.push(...inTime(shapesOf(found, word)));
    rest = rest.slice(found.length);
  }
  return sounds;
}

/** The sounds of a word in another language with these letters, most of which say what is written. */
export function readLetters(text) {
  const shapes = [...text.normalize('NFD').toLowerCase()].map((letter) => {
    if (VOWELS.includes(letter)) return letter;
    return /[bpm]/.test(letter) ? 'm' : /[fv]/.test(letter) ? 'f' : /\p{L}/u.test(letter) ? 'c' : '';
  });
  return inTime(shapes.join('').replace(/c+/g, 'c'));
}

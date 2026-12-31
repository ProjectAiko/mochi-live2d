/**
 * `isMade` stands for the voices that the page makes itself.
 *
 * @typedef {{ id: string, name: string, lang: string, isOnline: boolean, isMade?: boolean }} Voice
 */

// Voices of macOS that sound like a robot or a joke. They come last.
const ODD_NAMES =
  'Albert|Bad News|Bahh|Bells|Boing|Bubbles|Cellos|Good News|Jester|Organ|Superstar|Trinoids|Whisper|Wobble|Zarvox|' +
  'Eddy|Flo|Fred|Grandma|Grandpa|Junior|Kathy|Ralph|Reed|Rocko|Sandy|Shelley';
const ODD = new RegExp(`^(?:${ODD_NAMES})\\b`);
// The languages of the page come before all others.
const KNOWN = ['zh', 'ja', 'en'];

function placeOf(lang) {
  try {
    const { language, region } = new Intl.Locale(lang).maximize();
    return { language, region };
  } catch {
    return { language: lang, region: '' };
  }
}

// What a browser and its system name a voice, without its language and how it is made.
export const shortName = (name) =>
  name.replace(/ Online \(Natural\)/, '').replace(/ - .*$/, '').replace(/\s*[(（].*[)）]$/, '') || name;

// Voices that do not send the text away come first.
const rankOf = ({ name, isOnline }) => (ODD.test(name) ? 2 : +isOnline);
const inOrder = (voices) => [...voices].sort((a, b) => rankOf(a) - rankOf(b));

/**
 * The voice for somebody who has not chosen any. It is never an online one, as nobody knows yet that those send the text away.
 *
 * @param {Voice[]} voices
 * @param {string[]} languages those that the user wants to hear, the best one first. Without a voice for any of them it is English.
 * @returns {Voice | undefined}
 */
export function usualVoice(voices, languages) {
  // The voices that the page makes fit the mouth best.
  const sorted = inOrder(voices.filter(({ isOnline }) => !isOnline)).sort((a, b) => !!b.isMade - !!a.isMade);
  for (const lang of [...languages, 'en']) {
    const here = placeOf(lang),
      spoken = sorted.filter((voice) => placeOf(voice.lang).language === here.language),
      found = spoken.find((voice) => placeOf(voice.lang).region === here.region) ?? spoken[0];
    if (found) return found;
  }
  return sorted[0];
}

/**
 * All voices by language, in the order of a menu.
 *
 * @param {Voice[]} voices
 * @param {string} lang the language that comes first
 * @returns {{ lang: string, isMade: boolean, voices: Voice[] }[]}
 */
export function groupVoices(voices, lang) {
  const here = placeOf(lang),
    groups = new Map();
  for (const voice of voices) {
    const key = (voice.isMade ? 'made ' : '') + voice.lang;
    groups.set(key, [...(groups.get(key) ?? []), voice]);
  }
  const placeInMenu = ({ lang: spoken, isMade }) => {
    const { language, region } = placeOf(spoken);
    if (language === here.language && region === here.region) return isMade ? 0 : 1;
    if (isMade) return 2;
    // Most people mean the usual country of a language.
    const isUsual = region === placeOf(language).region;
    return 3 + 2 * (KNOWN.includes(language) ? KNOWN.indexOf(language) : KNOWN.length) + !isUsual;
  };
  return [...groups.values()]
    .map((group) => ({ lang: group[0].lang, isMade: !!group[0].isMade, voices: inOrder(group) }))
    .sort((a, b) => placeInMenu(a) - placeInMenu(b) || a.lang.localeCompare(b.lang));
}

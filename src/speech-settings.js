const KEY = 'mochi-speech-v1';
const LONGEST_NAME = 300;

/** The settings that are numbers, with their limits and the steps of their sliders. */
export const SPEECH_RANGES = {
  rate: [0.5, 2, 0.05],
  pitch: [0.5, 2, 0.05],
  volume: [0, 1, 0.05],
  opening: [0.4, 1.4, 0.05],
};
// Without a voice, the page chooses one that fits the language of the system.
const USUAL = { voice: '', rate: 1, pitch: 1, volume: 0.8, opening: 1, sways: true, acts: true };

function isValid(key, value) {
  if (typeof value !== typeof USUAL[key]) return false;
  if (typeof value === 'string') return value.length <= LONGEST_NAME;
  const [min, max] = SPEECH_RANGES[key] ?? [];
  return min === undefined || (value >= min && value <= max);
}

function read(storage) {
  let saved = null;
  try {
    saved = JSON.parse(storage.getItem(KEY));
  } catch {
    // Damaged or blocked storage only costs the last choices.
  }
  const values = Object.entries(USUAL).map(([key, value]) => [key, isValid(key, saved?.[key]) ? saved[key] : value]);
  return Object.fromEntries(values);
}

/**
 * How the character speaks on this computer. Voices differ from one computer to the next, so this is not a part of a character.
 *
 * @param {{ getItem: (key: string) => string | null, setItem: (key: string, text: string) => void }} storage
 */
export function createSpeechSettings(storage) {
  let now = read(storage);
  return {
    /** @returns {Readonly<typeof USUAL>} */
    get now() {
      return now;
    },
    /** @param {Partial<typeof USUAL>} changes */
    change(changes) {
      now = { ...now, ...changes };
      try {
        storage.setItem(KEY, JSON.stringify(now));
      } catch {
        // The choice still counts until the page is closed.
      }
    },
  };
}

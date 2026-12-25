import { SPEECH_RANGES } from './speech-settings.js';

// What browsers can play.
const RATES = [8000, 96000];
// Far more than what a line of the editor takes.
const LONGEST = 120;
const MOST_PHONES = 4000;
const LONGEST_FRAME = 100;
const LONGEST_WAIT = 1;
const LOUDEST = 0x7fff;
// So many bytes become text at once.
const CHUNK = 0x2000;

/**
 * What a voice says, ready to be played somewhere else.
 *
 * @typedef {import('./japanese-work.js').Made & How} Voice
 * @typedef {{ volume: number, opening: number, wait: number }} How `opening` makes the mouth larger or smaller, and `wait` is how
 *   many seconds later it begins
 */

// These loops and `apply` are several times as fast as shorter ways to write the same, which would hold up the picture.
function toNumbers(samples) {
  const numbers = new Int16Array(samples.length);
  for (let i = 0; i < samples.length; i++) numbers[i] = Math.round(Math.max(-1, Math.min(1, samples[i])) * LOUDEST);
  return numbers;
}

function toSamples(numbers) {
  const samples = new Float32Array(numbers.length);
  for (let i = 0; i < numbers.length; i++) samples[i] = numbers[i] / LOUDEST;
  return samples;
}

function toBase64(bytes) {
  let text = '';
  for (let at = 0; at < bytes.length; at += CHUNK) text += String.fromCharCode.apply(null, bytes.subarray(at, at + CHUNK));
  return btoa(text);
}

function fromBase64(text) {
  const letters = atob(text),
    bytes = new Uint8Array(letters.length);
  for (let i = 0; i < letters.length; i++) bytes[i] = letters.charCodeAt(i);
  return bytes;
}

/**
 * Writes down what a voice has made, with two bytes for each sample.
 *
 * @param {import('./japanese-work.js').Made} made
 * @param {How} how
 */
export function packVoice({ samples, rate, phones, frameMs }, { volume, opening, wait }) {
  const bytes = new Uint8Array(toNumbers(samples).buffer);
  return JSON.stringify({ samples: toBase64(bytes), rate, phones, frameMs, volume, opening, wait });
}

const isWithin = (value, [min, max]) => Number.isFinite(value) && value >= min && value <= max;
const isPhone = (phone) =>
  Array.isArray(phone) && typeof phone[0] === 'string' && Number.isInteger(phone[1]) && phone[1] >= 0;

/**
 * Reads what `packVoice` has written.
 *
 * @param {string} text
 * @returns {Voice | null} null for anything else
 */
export function readVoice(text) {
  try {
    const { samples, rate, phones, frameMs, volume, opening, wait } = JSON.parse(text);
    const isKnown =
      isWithin(rate, RATES) && isWithin(frameMs, [1, LONGEST_FRAME]) &&
      isWithin(volume, SPEECH_RANGES.volume) && isWithin(opening, SPEECH_RANGES.opening) && isWithin(wait, [0, LONGEST_WAIT]) &&
      Array.isArray(phones) && phones.length <= MOST_PHONES && phones.every(isPhone);
    if (!isKnown) return null;
    const numbers = new Int16Array(fromBase64(samples).buffer);
    if (!numbers.length || numbers.length > LONGEST * rate) return null;
    return { samples: toSamples(numbers), rate, phones, frameMs, volume, opening, wait };
  } catch {
    return null;
  }
}

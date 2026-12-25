import { BANDS } from './sound-bands.js';
import { HIDDEN, LEARNED } from './vowel-memory.js';

/**
 * What the ear tells apart, in the words of `mouth-shapes.js`: the vowels, lips that meet, the other sounds of the nose, all the
 * other consonants, and nobody who speaks.
 */
export const HEARD = ['a', 'i', 'u', 'e', 'o', 'm', 'n', 'c', 'rest'];
// The ear gets one look at the sound every so many seconds.
export const STEP = 0.01;
// Whatever is this much quieter (dB) than the loudest band is only noise.
const DEEPEST = 60;
// A sound is also compared with the loudest one of the last seconds, which fades by so many dB at every step. It is never quieter
// than `FAINT`, or the first noise would be taken for a voice.
const FADE = 0.05;
const FAINT = -50;
const LOWEST = -50;
const INPUTS = BANDS + 1;
const GATES = 3;

const sigmoid = (x) => 1 / (1 + Math.exp(-x));

// All that was learned: what is usual for every band, and one row of numbers for every cell and answer. A row is stored in whole
// numbers from -127 to 127, together with what one of them is worth.
function unpack(text) {
  const bytes = Uint8Array.from(atob(text), (letter) => letter.charCodeAt(0)),
    rows = GATES * HIDDEN + HEARD.length;
  let at = 0;
  const floats = (count) => new Float32Array(bytes.buffer, (at += count * 4) - count * 4, count),
    [mean, spread, worth, bias, late] = [INPUTS, INPUTS, rows, rows, HIDDEN].map(floats),
    whole = new Int8Array(bytes.buffer, at);
  const inputs = Array.from({ length: rows }, (_, row) => (row < GATES * HIDDEN ? INPUTS + HIDDEN : HIDDEN));
  let start = 0;
  const weights = inputs.map((count, row) => {
    start += count;
    return Float32Array.from(whole.subarray(start - count, start), (value) => value * worth[row]);
  });
  return { mean, spread, bias, late, weights };
}

function sumOf(weights, from, values) {
  let sum = 0;
  for (let n = 0; n < values.length; n++) sum += weights[from + n] * values[n];
  return sum;
}

// How far each band is above or below the middle of them all, and how far the whole sound is below the loudest one.
function inputOf({ level, bands }, loudest, { mean, spread }) {
  const lowest = Math.max(...bands) - DEEPEST,
    heard = bands.map((value) => Math.max(lowest, value)),
    middle = heard.reduce((sum, value) => sum + value, 0) / heard.length;
  return Float32Array.of(...heard.map((value) => value - middle), Math.max(LOWEST, level - loudest)).map(
    (value, n) => (value - mean[n]) / spread[n],
  );
}

function sharesOf(values) {
  const highest = Math.max(...values),
    powers = values.map((value) => Math.exp(value - highest)),
    sum = powers.reduce((a, b) => a + b, 0);
  return powers.map((power) => power / sum);
}

let learned = null;

/**
 * Hears which vowel somebody says. It is a small network with a memory (a GRU, https://arxiv.org/abs/1406.1078), because a vowel
 * is easier to tell for those who have heard how it began.
 */
export function createVowelEar() {
  learned ??= unpack(LEARNED);
  const { weights, bias, late } = learned;
  let memory = new Float32Array(HIDDEN),
    loudest = FAINT;
  // What a row of a gate makes of the sound and of the memory.
  const gate = (n, input) => {
    const row = weights[n];
    return bias[n] + sumOf(row, 0, input) + sumOf(row, INPUTS, memory);
  };

  return {
    /**
     * @param {{ level: number, bands: Float32Array }} look from `sound-bands.js`, for one step after the other
     * @returns {Float32Array} how likely each of `HEARD` is
     */
    hear(look) {
      loudest = Math.max(look.level, loudest - FADE, FAINT);
      const input = inputOf(look, loudest, learned);
      memory = memory.map((old, n) => {
        const reset = sigmoid(gate(n, input)),
          keep = sigmoid(gate(HIDDEN + n, input)),
          row = weights[2 * HIDDEN + n],
          fresh = Math.tanh(bias[2 * HIDDEN + n] + sumOf(row, 0, input) + reset * (late[n] + sumOf(row, INPUTS, memory)));
        return keep * old + (1 - keep) * fresh;
      });
      const first = GATES * HIDDEN;
      return sharesOf(Float32Array.from(HEARD, (_, n) => bias[first + n] + sumOf(weights[first + n], 0, memory)));
    },
  };
}

/** How many bands a sound is split into. They are as wide as our ears need them: narrow for low tones and wide for high ones. */
export const BANDS = 40;
// The lowest and the highest tone that says something about a vowel, in Hz.
const LOWEST = 100;
const HIGHEST = 8000;
// How much of the sound (s) one look takes in. A deep voice needs that much for two of its waves.
const LOOK = 1024 / 48000;
// Nothing is quieter than this, because silence has no decibels.
const SILENCE = 1e-14;

const toMel = (hz) => Math.log(1 + hz / 700);
const toHz = (mel) => 700 * (Math.exp(mel) - 1);
// A sample that is no number would stay in the ear for ever, so it counts as silence.
const decibels = (power) => 10 * Math.log10((power || 0) + SILENCE);

// A round window, so that a loud tone does not spill over into the bands far away from it.
function windowOf(length) {
  const turns = Array.from({ length }, (_, n) => (2 * Math.PI * (n + 0.5)) / length);
  return Float64Array.from(turns, (turn) => 0.42 - 0.5 * Math.cos(turn) + 0.08 * Math.cos(2 * turn));
}

// Every band is a triangle between the middles of its neighbors. It counts the tones (Hz apart) by how close they are to its own
// middle, and a band that is narrower than that takes the nearest one.
function trianglesOf(apart, tones) {
  const step = (toMel(HIGHEST) - toMel(LOWEST)) / (BANDS + 1),
    edges = Array.from({ length: BANDS + 2 }, (_, n) => toHz(toMel(LOWEST) + n * step));
  return Array.from({ length: BANDS }, (_, band) => {
    const [low, middle, high] = edges.slice(band, band + 3),
      first = Math.ceil(low / apart),
      last = Math.min(tones - 1, Math.floor(high / apart)),
      weights = Array.from({ length: Math.max(0, last - first + 1) }, (_, n) => {
        const hz = (first + n) * apart;
        return hz < middle ? (hz - low) / (middle - low) : (high - hz) / (high - middle);
      });
    if (weights.some((weight) => weight > 0)) return { first, weights };
    return { first: Math.min(tones - 1, Math.round(middle / apart)), weights: [1] };
  });
}

// The tones of a sound, the quick way (Cooley and Tukey). `re` and `im` have the samples in the order that `placesOf` tells, and
// the tones afterwards.
function transform(re, im, cos, sin) {
  const size = re.length;
  for (let half = 1; half < size; half *= 2) {
    const step = size / 2 / half;
    for (let start = 0; start < size; start += half * 2) {
      for (let k = 0; k < half; k++) {
        const a = start + k,
          b = a + half,
          x = re[b] * cos[k * step] + im[b] * sin[k * step],
          y = im[b] * cos[k * step] - re[b] * sin[k * step];
        re[b] = re[a] - x;
        im[b] = im[a] - y;
        re[a] += x;
        im[a] += y;
      }
    }
  }
}
function placesOf(size) {
  const places = new Uint32Array(size);
  for (let n = 1; n < size; n++) places[n] = (places[n >> 1] >> 1) | (n & 1 ? size / 2 : 0);
  return places;
}

/**
 * Splits a sound into bands from low to high, which tell one vowel from another. The bands do not depend on the microphone's
 * number of samples per second.
 *
 * @param {number} rate samples per second
 */
export function createSoundBands(rate) {
  const length = Math.round(rate * LOOK),
    size = 2 ** Math.ceil(Math.log2(length)),
    window = windowOf(length),
    triangles = trianglesOf(rate / size, size / 2),
    places = placesOf(size),
    cos = Float64Array.from({ length: size / 2 }, (_, n) => Math.cos((2 * Math.PI * n) / size)),
    sin = Float64Array.from({ length: size / 2 }, (_, n) => Math.sin((2 * Math.PI * n) / size)),
    share = 2 / (size * window.reduce((sum, weight) => sum + weight * weight, 0)),
    re = new Float64Array(size),
    im = new Float64Array(size);

  return {
    /** How many samples one look needs. */
    length,
    /**
     * @param {ArrayLike<number>} samples
     * @param {number} end the look ends before this sample. What is missing at the beginning counts as silence
     * @returns {{ level: number, bands: Float32Array }} both in decibels, where 0 is the loudest sound there is
     */
    at(samples, end) {
      re.fill(0);
      im.fill(0);
      const start = end - length;
      for (let n = Math.max(0, -start); n < length; n++) re[places[n]] = samples[start + n] * window[n];
      transform(re, im, cos, sin);
      let whole = 0;
      const bands = Float32Array.from(triangles, ({ first, weights }) => {
        let sum = 0;
        for (let n = 0; n < weights.length; n++) sum += weights[n] * (re[first + n] ** 2 + im[first + n] ** 2);
        whole += sum * share;
        return decibels(sum * share);
      });
      return { level: decibels(whole), bands };
    },
  };
}

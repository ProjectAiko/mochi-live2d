import { VOWELS } from './mouth-shapes.js';

// The phones of chibi-tts by what they do to the lips. A capital vowel is whispered, and hardly opens the mouth.
const SHAPES = {
  m: ['m', 'my', 'b', 'by', 'p', 'py'],
  f: ['f', 'fy', 'v', 'w', 'kw', 'gw'],
  n: ['N', 'cl', 'A', 'I', 'U', 'E', 'O'],
  rest: ['<bos>', '<eos>', '<sp>', '<pad>', '<unk>', '_', '?', '!'],
};
const SHAPE_OF = new Map([
  ...VOWELS.map((vowel) => [vowel, vowel]),
  ...Object.entries(SHAPES).flatMap(([shape, phones]) => phones.map((phone) => [phone, shape])),
]);

function loudnessOf(samples) {
  const energy = samples.reduce((sum, value) => sum + value * value, 0);
  return samples.length ? Math.sqrt(energy / samples.length) : 0;
}

/**
 * What a mouth does during a sound that comes with its phones.
 *
 * @param {{ phones: [name: string, frames: number][], frameMs: number, samples: Float32Array, rate: number }} made
 * @returns {{ shape: import('./mouth-shapes.js').Shape, seconds: number, loud: number }[]}
 */
export function soundsOfPhones({ phones, frameMs, samples, rate }) {
  const perFrame = (frameMs / 1000) * rate;
  let end = 0;
  const sounds = phones
    .filter(([, frames]) => frames > 0)
    .map(([name, frames]) => {
      const from = end;
      end += frames;
      return {
        shape: SHAPE_OF.get(name) ?? 'c',
        seconds: (frames * frameMs) / 1000,
        loud: loudnessOf(samples.subarray(Math.round(from * perFrame), Math.round(end * perFrame))),
      };
    });
  const loudest = Math.max(0, ...sounds.filter(({ shape }) => VOWELS.includes(shape)).map(({ loud }) => loud));
  return sounds.map((sound) => ({ ...sound, loud: loudest ? Math.min(1, sound.loud / loudest) : 0 }));
}

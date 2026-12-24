/**
 * What the mouth does during a part of a word. Besides the vowels there are lips that meet ("m"), lips at the teeth ("f"), sounds
 * that the tongue makes ("c", as in k, s, or t), a mouth that is nearly closed at the end of a syllable ("n"), and one that has
 * nothing to say ("rest").
 *
 * @typedef {'a' | 'i' | 'u' | 'e' | 'o' | 'm' | 'f' | 'c' | 'n' | 'rest'} Shape
 */

export const VOWELS = ['a', 'i', 'u', 'e', 'o'];

// The usual length in seconds of a vowel, of the second one of two in a row, and of a consonant.
export const VOWEL = 0.14;
export const GLIDE = 0.07;
export const CONSONANT = 0.045;

// How the vowels look. `vowelOf` tells them apart by the same numbers.
export const MOUTHS = {
  a: { open: 0.86, round: 0, mouthW: 0 },
  i: { open: 0.3, round: 0, mouthW: 0.7 },
  u: { open: 0.28, round: 1, mouthW: -0.85 },
  e: { open: 0.52, round: 0, mouthW: 0.3 },
  o: { open: 0.62, round: 1, mouthW: -0.1 },
};
export const CLOSED = { open: 0, round: 0, mouthW: 0 };
// The others keep the lips as they are and only close them this far. A tongue needs less room than the vowel that follows it.
export const OPENINGS = { n: 0.1, f: 0.07, m: 0, rest: 0 };
export const TONGUE_ROOM = 0.5;

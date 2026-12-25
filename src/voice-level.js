import { clamp, ramp, smooth } from './motion.js';
import { STEP } from './vowel-ear.js';

// How loud (dB) a voice is taken for before anybody has spoken, and how quickly (s) that follows a louder and a quieter one. It
// takes long for one that seems to be somebody else.
const USUAL = -36;
const LOUDER = 0.3;
const QUIETER = 3;
const STRANGER = 30;
// A sound that is this much (dB) quieter than usual is not from the one who speaks. It counts more and more from there on.
const DISTANT = 32;
const NEARER = 10;
// The same for how sure the ear is that nobody speaks.
const DOUBT = 0.2;
const CERTAIN = 0.5;
// The room is as loud as the quietest moment of the last seconds. This is how quickly (s) that follows a quieter sound and a
// louder one, so that a cable that hums becomes a part of the room and a long note does not.
const CALMING = 0.02;
const GROWING = 4;
// Whatever there is in the first moments (s) of a microphone is a part of the room at once. Some microphones give nothing but
// zeros for a while before that, which are quieter than any sound (dB). What begins later than this (s) may be the first word.
const FIRST = 0.3;
const ZEROS = -120;
const LATE = 1;
// A voice is louder than the room by so many dB.
const ABOVE = [1, 4];
// A room that is quieter than this (dB) is as good as silent.
const NOTHING = -80;
// Loud syllables open the mouth more than quiet ones. This is how many decibels make it twice as wide, and where that ends.
const DOUBLE = 50;
const FORCES = [0.78, 1.15];
const AVERAGE = -4;

/** How far a value gets in one step if it goes about two thirds of its way in so many seconds. */
export const towards = (seconds) => 1 - Math.exp(-STEP / seconds);
export const go = (from, to, seconds) => from + (to - from) * towards(seconds);
/** Goes from 0 to 1 between two values, without a corner. */
export const soften = (x, from, to) => smooth(ramp(x, from, to));

/** Tells the one who speaks from the room and from everybody else in it, by how loud a sound is. */
export function createVoiceLevel() {
  let usual = USUAL,
    room = NOTHING,
    age = 0,
    heard = 0;

  function getUsedTo(level) {
    age += STEP;
    if (level > ZEROS) heard += STEP;
    const isFirst = heard < FIRST && age < LATE;
    if (level > NOTHING) room = go(room, level, level < room || isFirst ? CALMING : GROWING);
  }

  return {
    /**
     * @param {number} level how loud the next step of a sound is, in dB
     * @param {{ spoken: number, rest: number }} heard how sure the ear is that this is a vowel, and that nobody speaks
     * @param {number} sensitivity more than 1 for a voice that may be quieter and should have more force
     * @returns {{ presence: number, force: number }} how much of the sound is the voice of the one who speaks, and how far it
     *   opens the mouth compared to an average syllable
     */
    follow(level, { spoken, rest }, sensitivity) {
      getUsedTo(level);
      const nearness = level - usual + 20 * Math.log10(sensitivity),
        presence =
          soften(nearness, -DISTANT, NEARER - DISTANT) * soften(level - room, ...ABOVE) * (1 - soften(rest, DOUBT, CERTAIN));
      if (spoken > 0.6) usual = go(usual, level, level > usual ? LOUDER : presence > 0.1 ? QUIETER : STRANGER);
      return { presence, force: clamp(1 + (level - usual - AVERAGE) / DOUBLE, ...FORCES) * Math.sqrt(sensitivity) };
    },
  };
}

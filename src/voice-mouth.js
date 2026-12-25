import { clamp } from './motion.js';
import { CLOSED, MOUTHS, OPENINGS, TONGUE_ROOM, VOWELS } from './mouth-shapes.js';
import { createVoiceLevel, go, soften, towards } from './voice-level.js';
import { STEP } from './vowel-ear.js';

const ROUND = ['u', 'o'];
const FLAT = ['a', 'i', 'e'];
// Lips that have met count more and more between these two, for how sure the ear is.
const MEETING = 0.2;
const MET = 0.5;
// How long (s) the mouth takes to open and to close by about two thirds, to get wider, and to forget the last vowel.
const OPENING = 0.014;
const CLOSING = 0.026;
const WIDENING = 0.022;
const FORGETTING = 0.35;
// The ear changes its mind now and then, so the lips wait until it is a little more certain. Then they are quick, because lips
// that are half round look like two mouths at the same time.
const LISTENING = 0.012;
const HOLD = 0.08;
const ROUNDING = 0.035;
// Lips that have nothing to say become flat again after a while (s).
const RELAXING = 0.12;

const relax = (value) => go(value, 0, RELAXING);

// Lips are either round or flat, whatever the ear thinks of both.
function createLips() {
  let roundness = 0,
    isRound = false;
  return {
    get round() {
      return isRound ? 1 : 0;
    },
    decide(heard, spoken) {
      const share = ROUND.reduce((sum, vowel) => sum + heard[vowel], 0) / Math.max(spoken, 0.01);
      roundness += (share - roundness) * towards(LISTENING) * Math.min(1, spoken * 1.5);
      if (isRound ? roundness < 0.5 - HOLD : roundness > 0.5 + HOLD) isRound = !isRound;
    },
    /** What the vowels with these lips have in common, by how much of each the ear has heard. */
    between(heard, key) {
      const vowels = isRound ? ROUND : FLAT,
        sum = vowels.reduce((all, vowel) => all + heard[vowel], 0.001);
      return vowels.reduce((all, vowel) => all + (heard[vowel] + 0.001 / vowels.length) * MOUTHS[vowel][key], 0) / sum;
    },
  };
}

/**
 * Moves a mouth to a voice. Lips are always round or flat, as in the pictures of the character, and the rest is in between the
 * vowels that the ear may have heard.
 */
export function createVoiceMouth() {
  const voice = createVoiceLevel(),
    lips = createLips();
  let opening = 0,
    pose = { ...CLOSED, voice: 0 };

  return {
    /** How the mouth is now. `voice` goes from 0 for silence to 1 for somebody who speaks. */
    get pose() {
      return pose;
    },
    /**
     * @param {{ level: number, shares: ArrayLike<number> }} sound what `sound-bands.js` and `vowel-ear.js` tell about one step
     * @param {number} sensitivity more than 1 for a voice that should open the mouth more, and even if it is quiet
     */
    hear({ level, shares }, sensitivity = 1) {
      const heard = Object.fromEntries(VOWELS.map((vowel, n) => [vowel, shares[n]])),
        [closed, nose, tongue, rest] = shares.slice(VOWELS.length),
        spoken = VOWELS.reduce((sum, vowel) => sum + heard[vowel], 0),
        { presence, force } = voice.follow(level, { spoken, rest }, sensitivity);
      if (presence > 0.2) lips.decide(heard, spoken);
      const wanted = lips.between(heard, 'open');
      opening = spoken > 0.3 ? go(opening, wanted, CLOSING) : go(opening, 0, FORGETTING);
      const room = spoken * wanted * force + tongue * opening * TONGUE_ROOM + nose * OPENINGS.n,
        target = clamp(presence * room * (1 - soften(closed, MEETING, MET)), 0, 1),
        open = go(pose.open, target, target > pose.open ? OPENING : CLOSING),
        isQuiet = presence < 0.05 && open < 0.05,
        reach = STEP / ROUNDING;
      pose = {
        open: open < 0.01 ? 0 : open,
        round: isQuiet ? relax(pose.round) : pose.round + clamp(lips.round - pose.round, -reach, reach),
        mouthW: isQuiet ? relax(pose.mouthW) : go(pose.mouthW, lips.between(heard, 'mouthW'), WIDENING / Math.max(0.05, spoken)),
        voice: go(pose.voice, presence, presence > pose.voice ? 0.04 : 0.2),
      };
      return pose;
    },
  };
}

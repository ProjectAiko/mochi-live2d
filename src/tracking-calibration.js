import { middleOf } from './tracking-measure.js';

// So many pictures show the normal face when a camera starts. Those of a blink
// or of talking do not count, unless there seems to be no end to it.
const PICTURES = 10;
const MOST_SKIPPED = 20;
// Seconds to look away from the button, and then to take the face.
const READY = 0.8;
const TAKE = 0.7;
// Nobody in the picture for this many seconds ends a calibration.
const PATIENCE = 4;
// The front is still where it was if the head points this close to it. Otherwise
// the camera stands somewhere else.
const SAME_FRONT = 12;
// Closed eyes show in the lids as well as in the score. Even narrow eyes that
// are open have neither. Lips further apart than this belong to an open mouth.
const SHUT_LIDS = 0.17;
const SHUT_SCORE = 0.5;
const OPEN_MOUTH = 0.1;

const isShut = (face) =>
  (face.lidLeft + face.lidRight) / 2 < SHUT_LIDS && (face.blinkLeft + face.blinkRight) / 2 > SHUT_SCORE;
const isRelaxed = (face) => !isShut(face) && face.gap < OPEN_MOUTH;

// A saved face on the head as it is now.
function placed(saved, now) {
  const { yaw, pitch, roll, x, y, z } = now,
    isSame = ['yaw', 'pitch', 'roll'].every((key) => Math.abs(now[key] - saved[key]) < SAME_FRONT);
  return { ...saved, ...(isSame ? {} : { yaw, pitch, roll }), x, y, z };
}

// The normal face in a picture of another size. While the camera changed that, the
// head stayed as far away from its usual place as it was.
function shifted({ normal, last }, now) {
  const at = (key) => normal[key] + now[key] - last[key];
  return { ...normal, x: at('x'), y: at('y'), z: at('z') };
}

/**
 * Finds out what a face looks like when it does nothing. Everything that the
 * character does is a difference to that.
 *
 * @param {Record<string, number> | null} saved the normal face from an earlier visit
 */
export function createCalibration(saved = null) {
  let known = saved,
    normal = null,
    last = null,
    before = null,
    found = [],
    skipped = 0,
    asked = null;

  function restart() {
    normal = before = asked = null;
    found = [];
    skipped = 0;
  }

  function ask() {
    asked = { passed: 0, missing: 0, taken: [] };
  }

  // The start of a camera. With a face from before only the place of the head is missing.
  function find(face) {
    if (!known && !before && !isRelaxed(face) && skipped < MOST_SKIPPED) {
      skipped++;
      return;
    }
    found.push(face);
    if (found.length < PICTURES) return;
    const middle = middleOf(found);
    if (before) normal = shifted(before, middle);
    else normal = known ? placed(known, middle) : middle;
    found = [];
  }

  function take(face, seconds) {
    asked.passed += seconds;
    if (asked.passed > READY) asked.taken.push(face);
    if (asked.passed < READY + TAKE) return null;
    const middle = middleOf(asked.taken);
    asked = null;
    if (!isRelaxed(middle)) return 'missed';
    normal = known = middle;
    return 'taken';
  }

  return {
    /** The face at rest, or null while nobody knows it yet. */
    get normal() {
      return normal;
    },
    get isAsking() {
      return !!asked;
    },
    /** How much of a calibration on request is done, from 0 to 1. */
    get progress() {
      return asked ? Math.min(1, asked.passed / (READY + TAKE)) : 0;
    },
    restart,
    /** The camera goes on with a picture of another size, where the same face is somewhere else. */
    resize() {
      const face = normal ? { normal, last } : before,
        isAsked = !!asked;
      restart();
      before = face;
      if (isAsked) ask();
    },
    /** Takes the face that comes next as the normal one. */
    ask,
    forget() {
      known = null;
      restart();
    },
    /**
     * @param {Record<string, number>} face what the camera shows
     * @param {number} seconds since the picture before
     * @returns {'taken' | 'missed' | null} how a calibration on request ended, if it did
     */
    see(face, seconds) {
      const news = asked ? take(face, seconds) : null;
      if (!normal) find(face);
      last = face;
      return news;
    },
    /** The same for a picture with nobody in it. */
    miss(seconds) {
      if (!asked) return null;
      asked.missing += seconds;
      if (asked.missing < PATIENCE) return null;
      asked = null;
      return 'missed';
    },
  };
}

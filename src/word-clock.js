import { clamp } from './motion.js';

// A voice takes a moment (s) between its start and its first word, and longest when it speaks for the first time. One that has
// told its words before will do so again. Nobody knows about a new one, so that gets less time.
const PATIENCE = 1.6;
const CURIOSITY = 0.9;
// Parts of a line that are shorter than this (s) say little about the pace, and the pace so far counts like so many seconds.
const MEASURED = 0.25;
const TRUST = 0.4;
const PACES = [0.3, 3];
// The mouth stays closed in a pause until the voice goes on. It opens a little before the end of a rest.
const HELD = 0.1;
const WAITING = -1;

/**
 * Tells how far a voice has got. Voices of a browser do not give away their sound, but many of them say when a word begins.
 *
 * @param {ReturnType<typeof import('./mouth-track.js').createMouthTrack>} track
 * @param {{ pace?: number, hasWords?: boolean }} known what `learn` has told about the same voice before. `hasWords` is missing
 *   for a voice that nobody has heard yet
 */
export function createWordClock(track, { pace = 1, hasWords } = {}) {
  const patience = hasWords ? PATIENCE : CURIOSITY;
  let started = null,
    first = null,
    // Where the track was at a time, and how far it may go on its own.
    anchor = null,
    limit = track.seconds,
    // The word that the pace is measured from, and what has been measured so far.
    measured = null,
    said = { track: TRUST * pace, time: TRUST };

  function measure(at, place, now) {
    const passed = measured ? now - measured.time : 0;
    if (measured && passed < MEASURED) return;
    // Nobody knows how long a voice pauses.
    if (measured && track.restAfter(measured.at) > place)
      said = { track: said.track + place - measured.place, time: said.time + passed };
    measured = { at, place, time: now };
  }
  const placeAt = (now) => anchor.place + (now - anchor.time) * clamp(said.track / said.time, ...PACES);

  return {
    /** @param {number} now in seconds, like all the other times here */
    start(now) {
      started = now;
      if (hasWords === false) anchor ??= { time: now, place: 0 };
    },
    /** @param {number} at the place in the text of a word that begins */
    word(at, now) {
      const place = track.startOf(at);
      measure(at, place, now);
      anchor = { time: now, place };
      first ??= anchor;
      const rest = track.restAfter(at);
      limit = rest < track.seconds ? rest - HELD : track.seconds;
    },
    /** How many seconds of the track are over. */
    at(now) {
      if (started === null) return WAITING;
      if (!anchor && now - started > patience) anchor = { time: now, place: 0 };
      return anchor ? Math.max(anchor.place, Math.min(limit, placeAt(now))) : WAITING;
    },
    /** What the line has shown about its voice, once that is done. */
    learn(now) {
      const { time, place } = first ?? { time: started, place: 0 },
        passed = now - time;
      if (started === null || passed < MEASURED) return { pace, hasWords };
      return { pace: clamp((track.seconds - place) / passed, ...PACES), hasWords: !!first };
    },
  };
}

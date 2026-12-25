import { splitDocument } from './live-protocol.js';
import { packVoice } from './voice-document.js';

// OBS only listens to a page that makes a sound, and would miss the beginning of a word while it gets ready. The first line waits
// for so long (s).
const GET_READY = 0.2;
// So long (ms) after the last line, the page still makes a sound that OBS hears. That is a little less than it really is.
const AWAKE = 15000;

/**
 * Says in OBS what a voice has made.
 *
 * @param {{
 *   obs: { isHeard: () => Promise<boolean>, send: (message: object) => Promise<unknown> },
 *   isThere: () => boolean,
 *   now: () => number,
 * }} means `isThere` tells whether the page in OBS is open, and `now` the time in milliseconds
 */
export function createLiveVoice({ obs, isThere, now }) {
  let awakeUntil = -Infinity,
    // OBS works on several messages at once, so whatever has to come later waits for this.
    hushed = Promise.resolve();

  function hush() {
    // The page rests this long after its last sound, however much of the line was left.
    awakeUntil = Math.min(awakeUntil, now() + AWAKE);
    hushed = obs.send({ type: 'hush' }).then(() => {}, () => {});
  }

  async function send(made, how) {
    const wait = now() < awakeUntil ? 0 : GET_READY,
      parts = splitDocument(packVoice(made, { ...how, wait }), undefined, 'voice');
    await hushed;
    try {
      await Promise.all(parts.map((part) => obs.send(part)));
    } catch {
      // The connection is gone, or OBS does not answer. The line is heard here instead, so it must not be heard there as well.
      hush();
      return null;
    }
    awakeUntil = now() + (wait + made.samples.length / made.rate) * 1000 + AWAKE;
    return { wait };
  }

  return {
    /**
     * @param {import('./japanese-work.js').Made} made
     * @param {{ volume: number, opening: number }} how
     * @returns {Promise<{ wait: number } | null>} the seconds until it begins, or null if viewers would not hear it in OBS
     */
    async say(made, how) {
      const isHeard = isThere() && (await obs.isHeard().catch(() => false));
      return isHeard ? send(made, how) : null;
    },
    /** Ends what the page says. */
    hush,
    /** Call this after the page has been opened anew. */
    restart() {
      awakeUntil = -Infinity;
    },
  };
}

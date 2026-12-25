import { createAssembler } from './live-protocol.js';
import { createSoundPlayer } from './sound-player.js';
import { createSpeaker } from './speaker.js';
import { readVoice } from './voice-document.js';
import { playLine } from './voice-line.js';

// More than two minutes of speech have, and far less than a character.
const LARGEST = 16 * 1024 * 1024;
// The editor sends a line when the last one ends, so there is hardly ever more than one that waits.
const MOST_WAITING = 4;

/**
 * The voice of a page in OBS. The page plays what the editor has made, so that OBS records the sound together with the picture.
 *
 * @param {typeof globalThis} browser
 */
export function createOutputVoice(browser) {
  const player = createSoundPlayer(browser, { isRecorded: true }),
    assemble = createAssembler({ limit: LARGEST }),
    speaker = createSpeaker({
      say: (voice, told) => playLine(player, Promise.resolve(voice), voice, told),
      onChange() {},
      onFail: (reason) => console.warn('Mochi: could not say a line. ' + reason),
    });
  let opening = 1;
  return {
    /** Takes a part of a line, and says the line after the last one as soon as it is complete. */
    receive(part) {
      const text = assemble(part),
        voice = text && readVoice(text);
      if (!voice || speaker.waiting >= MOST_WAITING) return;
      opening = voice.opening;
      speaker.add([{ spoken: voice }]);
    },
    /** Forgets the lines that wait as well. */
    stop: speaker.stop,
    /**
     * Lets time pass and lays the mouth over a pose. It is the same object while there is nothing to say.
     *
     * @param {number} dt the seconds that have passed
     * @param {object} pose
     */
    cover(dt, pose) {
      speaker.step(dt);
      return speaker.cover(pose, opening);
    },
  };
}

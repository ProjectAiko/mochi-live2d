import { createBrowserVoice } from './browser-voice.js';
import { createJapaneseVoice } from './japanese-voice.js';
import { createSoundPlayer } from './sound-player.js';
import { createStagePlayer } from './stage-player.js';

/**
 * All the voices that there are: those that the page makes itself, and those of the browser and its system.
 *
 * @param {{ onChange: () => void }} events tells that the list or the download is another one
 * @param {{
 *   program: () => string,
 *   stage?: import('./stage-player.js').Stage | null,
 *   browser?: typeof globalThis,
 * }} means `program` is what makes the voices of the page, and `stage` is where viewers hear them
 */
export function createVoices(events, { program, stage = null, browser = globalThis }) {
  const player = createStagePlayer(createSoundPlayer(browser), stage),
    own = createJapaneseVoice(events, { player, program, browser }),
    others = createBrowserVoice(events, browser),
    isOwn = (voice) => own.list().some(({ id }) => id === voice);
  return {
    /** @returns {import('./voice-list.js').Voice[]} */
    list: () => [...own.list().map((voice) => ({ ...voice, isMade: true })), ...others.list()],
    /** Whether there may be more of them in a moment. */
    get isSearching() {
      return others.isSearching;
    },
    /** The download of the voices that the page makes. */
    download: own.maker,
    /** Call this while a click is handled, before that voice says something. Browsers do not let a page do so by itself. */
    wake: (id) => (isOwn(id) ? player : others).wake(),
    say: (text, options, told) => (isOwn(options.id) ? own : others).say(text, options, told),
  };
}

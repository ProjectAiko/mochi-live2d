import { createBrowserVoice } from './browser-voice.js';
import { createJapaneseVoice } from './japanese-voice.js';
import { createSoundPlayer } from './sound-player.js';

/**
 * All the voices that there are: those that the page makes itself, and those of the browser and its system.
 *
 * @param {{ onChange: () => void }} events tells that the list or the download is another one
 * @param {{ program: () => string, browser?: typeof globalThis }} means `program` is what makes the voices of the page
 */
export function createVoices(events, { program, browser = globalThis }) {
  const player = createSoundPlayer(browser),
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

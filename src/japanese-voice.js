import { createJapaneseMaker } from './japanese-maker.js';
import { playLine } from './voice-line.js';

const PREFIX = 'chibi:';
const VOICES = [
  ['mio', 'Mio'],
  ['yamato', 'Yamato'],
];

/**
 * Japanese voices that are made on this computer. Their sound comes with the length of every phone, so the mouth fits exactly.
 *
 * @param {{ onChange: () => void }} events tells that the download has got further
 * @param {{
 *   player: ReturnType<typeof import('./sound-player.js').createSoundPlayer>,
 *   program: () => string,
 *   browser?: typeof globalThis,
 * }} means `program` is what makes the voices
 */
export function createJapaneseVoice(events, { player, program, browser = globalThis }) {
  const maker = createJapaneseMaker(events, { program, browser });

  /** Says a line. The parameters and the result are the same as for the voices of a browser. */
  function say(text, { id, rate, volume, opening }, told) {
    const { made, forget } = maker.make(text, { voice: id.slice(PREFIX.length), speed: rate }),
      line = playLine(player, made, { volume, opening }, told);
    return {
      mouth: line.mouth,
      stop() {
        line.stop();
        forget();
      },
    };
  }

  return {
    /** The download of the voices. */
    maker,
    list: () => VOICES.map(([voice, name]) => ({ id: PREFIX + voice, name, lang: 'ja-JP', isOnline: false })),
    say,
  };
}

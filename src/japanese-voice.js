import { createJapaneseMaker } from './japanese-maker.js';
import { CLOSED } from './mouth-shapes.js';
import { createMouthTrack } from './mouth-track.js';
import { soundsOfPhones } from './phones.js';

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
  function say(text, { id, rate, volume }, { onStart, onEnd, onFail }) {
    const line = maker.make(text, { voice: id.slice(PREFIX.length), speed: rate });
    let playing = null,
      track = null,
      isOver = false;
    function finish(tell) {
      if (isOver) return;
      isOver = true;
      tell?.();
    }
    async function speak() {
      const made = await line.made;
      if (isOver) return;
      track = createMouthTrack(soundsOfPhones(made));
      playing = await player.play(made, { volume, onEnd: () => finish(onEnd) });
      if (isOver) playing.stop();
      else onStart();
    }
    speak().catch(({ message }) => finish(() => onFail(message)));
    return {
      mouth: () => (playing ? track.at(playing.seconds()) : CLOSED),
      stop() {
        finish();
        line.forget();
        playing?.stop();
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

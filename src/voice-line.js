import { CLOSED } from './mouth-shapes.js';
import { createMouthTrack } from './mouth-track.js';
import { soundsOfPhones } from './phones.js';

/**
 * Plays a line that comes with the length of every phone, so the mouth fits the sound exactly.
 *
 * @param {{ play: ReturnType<typeof import('./sound-player.js').createSoundPlayer>['play'] }} player
 * @param {Promise<import('./japanese-work.js').Made>} making what to play, as soon as it is there
 * @param {{ volume: number, opening?: number, wait?: number }} how is passed on to the player
 * @param {{ onStart: () => void, onEnd: () => void, onFail: (reason: string) => void }} told only one of the last two is called,
 *   and none after `stop`
 */
export function playLine(player, making, how, { onStart, onEnd, onFail }) {
  let playing = null,
    track = null,
    isOver = false;
  function finish(tell) {
    if (isOver) return;
    isOver = true;
    tell?.();
  }
  async function speak() {
    const made = await making;
    if (isOver) return;
    track = createMouthTrack(soundsOfPhones(made));
    const { volume, opening, wait } = how;
    playing = await player.play(made, { volume, opening, wait, onEnd: () => finish(onEnd) });
    if (isOver) playing.stop();
    else onStart();
  }
  speak().catch(({ message }) => finish(() => onFail(message)));
  return {
    mouth: () => (playing ? track.at(playing.seconds()) : CLOSED),
    stop() {
      finish();
      playing?.stop();
    },
  };
}

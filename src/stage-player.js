/**
 * @typedef {{
 *   say: (made: import('./japanese-work.js').Made, how: { volume: number, opening: number }) => Promise<{ wait: number } | null>,
 *   hush: () => void,
 * }} Stage says something in OBS. `say` answers with the seconds until it begins, or with null if viewers would not hear it there
 */

/**
 * Plays a sound where viewers hear it: in OBS as long as it can, and on this computer otherwise.
 *
 * @param {ReturnType<typeof import('./sound-player.js').createSoundPlayer>} player
 * @param {Stage | null} stage
 */
export function createStagePlayer(player, stage = null) {
  let last = Promise.resolve();

  async function begin(made, { volume, opening, onEnd }) {
    const told = (await stage?.say(made, { volume, opening })) ?? null,
      hush = () => told && stage.hush();
    // The mouth of the preview and the next line need the time of the sound, even if it is heard somewhere else.
    const playing = await player.play(made, { volume: told ? 0 : volume, wait: told?.wait, onEnd }).catch((err) => {
      hush();
      throw err;
    });
    return {
      seconds: playing.seconds,
      stop() {
        playing.stop();
        hush();
      },
    };
  }

  return {
    wake: player.wake,
    /** The parameters are those of the player, and `opening` makes the mouth in OBS larger or smaller. */
    play(made, how) {
      // A line that is called off on its way to OBS can only be stopped once it is there. The next one waits for that, because it
      // would be stopped as well.
      const playing = last.then(() => begin(made, how));
      last = playing.catch(() => {});
      return playing;
    },
  };
}

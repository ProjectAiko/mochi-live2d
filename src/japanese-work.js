// What is downloaded once: a model that reads texts, the English words that it knows, and the voices.
const FILES = ['chibi-yomi', 'chibi-yomi:words', 'chibi-tts'];

/** @typedef {{ samples: Float32Array, rate: number, phones: [name: string, frames: number][], frameMs: number }} Made */

/**
 * What a worker does to make Japanese speech. It sends `progress` while it loads, with `isNew` if a file comes from the network,
 * and `isReady` after that. Then it sends the `id` of each line with what it has `made`, which is missing if there is nothing in
 * the line that it can read. An `error` is the end of it.
 *
 * @param {{
 *   sizeOf: (name: string) => number,
 *   fetchModel: (name: string, options: { cache: boolean, progress: (share: number) => void }) => Promise<Uint8Array>,
 *   open: (files: Uint8Array[]) => Promise<{ frameMs: number, speak: Function }>,
 * }} library
 * @param {(message: object, moved?: Transferable[]) => void} send
 */
export function createJapaneseWork({ sizeOf, fetchModel, open }, send) {
  let speaker = null;

  // Tells how much there is of all the files, whenever that is another percent. It goes back if a file has to come once more.
  function createProgress() {
    const sizes = FILES.map(sizeOf),
      all = sizes.reduce((sum, size) => sum + size, 0),
      got = FILES.map(() => 0);
    let told = 0,
      isNew = false;
    return (i, share, isFromNetwork = false) => {
      isNew ||= isFromNetwork;
      got[i] = share * sizes[i];
      const percent = Math.floor((100 * got.reduce((sum, size) => sum + size, 0)) / all);
      if (percent === told) return;
      told = percent;
      send({ progress: percent / 100, isNew });
    };
  }

  function download() {
    const tell = createProgress();
    return Promise.all(
      FILES.map(async (name, i) => {
        // It only tells how far it is with what it downloads, and not with what the browser has kept.
        const get = (cache) => fetchModel(name, { cache, progress: (share) => tell(i, share, true) });
        // A browser that has no room for the file, or may not keep any, can still use it this time.
        const file = await get(true).catch(() => get(false));
        tell(i, 1);
        return file;
      }),
    );
  }

  return {
    async load() {
      try {
        speaker = await open(await download());
        send({ isReady: true });
      } catch (error) {
        send({ error: error?.message || String(error) });
      }
    },
    /** @param {{ id: number, text: string, voice: string, speed: number }} line */
    make({ id, text, voice, speed }) {
      const phones = [];
      // It asks how long each phone should be. They stay as they are.
      function durations({ symbols, frames }) {
        phones.push(...symbols.map((symbol, n) => [symbol, frames[n]]));
        return frames;
      }
      try {
        const { audio, sampleRate } = speaker.speak(text, { voice, speed, durations });
        send({ id, made: { samples: audio, rate: sampleRate, phones, frameMs: speaker.frameMs } }, [audio.buffer]);
      } catch (error) {
        // Nothing works any more once the program itself has broken. Any other error is about this text.
        send(error instanceof WebAssembly.RuntimeError ? { error: error.message } : { id });
      }
    },
  };
}

// A sound starts this much (s) later, so that its first samples are not lost.
const AHEAD = 0.02;
// The longest time (ms) that a browser may take to turn its sound on, and how long it stays on without any.
const PATIENCE = 4000;
const REST = 20000;
// OBS stops listening to a page that is silent for two seconds, and takes a moment to begin again. This sound keeps it awake, and
// is far too quiet for anybody else to hear.
const HUM = 0.001;

/**
 * Plays sounds that a page has made itself.
 *
 * @param {typeof globalThis} browser
 * @param {{ isRecorded?: boolean }} options whether OBS records what the page plays
 */
export function createSoundPlayer(browser = globalThis, { isRecorded = false } = {}) {
  const AudioContext = browser.AudioContext ?? browser.webkitAudioContext,
    playing = new Set();
  let context = null,
    rest = null;

  function hum() {
    const tone = context.createConstantSource();
    tone.offset.value = HUM;
    tone.connect(context.destination);
    tone.start();
  }

  function open() {
    if (!AudioContext) throw new Error('no-sound');
    if (context) return context;
    context = new AudioContext();
    if (isRecorded) hum();
    return context;
  }

  async function turnOn() {
    const { state } = open();
    browser.clearTimeout(rest);
    if (state === 'running') return;
    let timer;
    const late = new Promise((_, reject) => {
      timer = browser.setTimeout(() => reject(new Error('not-allowed')), PATIENCE);
    });
    await Promise.race([context.resume(), late]).finally(() => browser.clearTimeout(timer));
  }

  // Sound that is turned on takes some power, even if there is none to hear.
  function restLater() {
    browser.clearTimeout(rest);
    rest = browser.setTimeout(() => {
      if (!playing.size) context.suspend().catch(() => {});
    }, REST);
  }

  function letGo(source) {
    playing.delete(source);
    restLater();
  }

  return {
    /** Browsers let a page make sounds after a click. Call this while one is handled, if a sound is about to come. */
    wake() {
      if (!AudioContext) return;
      if (open().state !== 'running') context.resume().catch(() => {});
      restLater();
    },
    /**
     * @param {{ samples: Float32Array, rate: number }} sound
     * @param {{ volume: number, wait?: number, onEnd?: () => void }} options `wait` is how many seconds later it begins
     * @returns {Promise<{ seconds: () => number, stop: () => void }>} `seconds` is how much of it has come out of the speakers
     */
    async play({ samples, rate }, { volume, wait = 0, onEnd }) {
      await turnOn();
      const buffer = context.createBuffer(1, samples.length, rate),
        source = context.createBufferSource(),
        gain = context.createGain(),
        begin = context.currentTime + Math.max(AHEAD, wait);
      buffer.copyToChannel(samples, 0);
      source.buffer = buffer;
      gain.gain.value = volume;
      source.connect(gain);
      gain.connect(context.destination);
      source.onended = () => {
        gain.disconnect();
        if (!playing.has(source)) return;
        letGo(source);
        onEnd?.();
      };
      playing.add(source);
      source.start(begin);
      return {
        seconds: () => context.currentTime - begin - (context.outputLatency || 0),
        stop() {
          if (!playing.has(source)) return;
          letGo(source);
          source.stop();
        },
      };
    },
  };
}

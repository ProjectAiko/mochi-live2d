import { ramp } from './motion.js';
import { CLOSED } from './mouth-shapes.js';
import { createSoundBands } from './sound-bands.js';
import { createVoiceMouth } from './voice-mouth.js';
import { createVowelEar, STEP } from './vowel-ear.js';

// The browser takes the sound of the speakers and most of the noise away, and makes quiet voices louder.
const WISH = { echoCancellation: true, noiseSuppression: true, autoGainControl: true };
// So many samples stay with the browser until the page asks for them. That is a third of a second for most microphones.
const KEPT = 16384;
// A browser may wait for ever before it begins with the sound. This is how long (ms) the page waits for it.
const PATIENCE = 10000;
// How loud (dB) the quietest and the loudest sound are that a meter shows, and how long (s) it takes to go back to nothing.
const METER = [-60, -12];
const SINKING = 0.6;
const SILENT = { ...CLOSED, voice: 0, loud: 0 };

async function begin(context) {
  if (context.state === 'running') return;
  let timer;
  const isLate = new Promise((_, reject) => {
    timer = setTimeout(() => reject(new Error('no-start')), PATIENCE);
  });
  try {
    await Promise.race([context.resume(), isLate]);
  } finally {
    clearTimeout(timer);
  }
}

function giveBack({ stream, context }) {
  for (const track of stream?.getTracks() ?? []) track.stop();
  context?.close().catch(() => {});
}

// Hears a sound in steps that are equally long, however often the page has time to ask for it.
function createListener(stream, context) {
  const rate = context.sampleRate,
    source = context.createMediaStreamSource(stream),
    analyser = context.createAnalyser(),
    samples = new Float32Array(KEPT),
    bands = createSoundBands(rate),
    ear = createVowelEar(),
    mouth = createVoiceMouth(),
    endOf = (step) => Math.round(step * STEP * rate);
  analyser.fftSize = KEPT;
  source.connect(analyser);
  let step = Math.ceil(context.currentTime / STEP),
    loud = 0,
    waking = null;

  return {
    // A source that nobody keeps may fall silent.
    source,
    listen(sensitivity) {
      if (context.state !== 'running') {
        // The browser has taken the sound away, as it does for a phone call. Nobody knows what is said until then.
        waking ??= context.resume().catch(() => {}).finally(() => (waking = null));
        return SILENT;
      }
      // The browser may never have answered.
      waking = null;
      const now = Math.round(context.currentTime * rate),
        oldest = Math.ceil((now - KEPT + bands.length) / rate / STEP);
      analyser.getFloatTimeDomainData(samples);
      for (step = Math.max(step, oldest); endOf(step) <= now; step++) {
        const look = bands.at(samples, KEPT - now + endOf(step));
        mouth.hear({ level: look.level, shares: ear.hear(look) }, sensitivity);
        loud = Math.max(ramp(look.level, ...METER), loud - STEP / SINKING);
      }
      return { ...mouth.pose, loud };
    },
  };
}

// Asks for the microphone and begins to listen to it, unless somebody has closed it in the meantime.
async function prepare(request, browser, onEnd) {
  const { mediaDevices } = browser.navigator ?? {},
    AudioContext = browser.AudioContext ?? browser.webkitAudioContext;
  if (!mediaDevices?.getUserMedia) throw new Error('no-microphone');
  if (!AudioContext) throw new Error('no-sound');
  request.stream = await mediaDevices.getUserMedia({ audio: WISH, video: false });
  if (request.isOver) return false;
  for (const track of request.stream.getTracks()) track.addEventListener('ended', onEnd);
  request.context = new AudioContext();
  await begin(request.context);
  if (request.isOver) return false;
  request.listener = createListener(request.stream, request.context);
  return true;
}

/**
 * The microphone, and the mouth that moves to it. The sound is only listened to and never leaves the page.
 *
 * @param {typeof globalThis} browser
 * @param {{ onLost?: () => void }} [options] `onLost` is called after a microphone has ended on its own, for example because
 *   somebody has unplugged it
 */
export function createMicrophone(browser = globalThis, { onLost } = {}) {
  let current = null;

  function close() {
    if (!current) return;
    current.isOver = true;
    giveBack(current);
    current = null;
  }

  function lose(request) {
    if (request !== current) return;
    close();
    onLost?.();
  }

  return {
    /** @returns {'closed' | 'opening' | 'open'} */
    get state() {
      if (!current) return 'closed';
      return current.listener ? 'open' : 'opening';
    },
    /**
     * @returns {Promise<boolean>} whether it is open because of this call. It is not if somebody has closed it in the meantime,
     *   or has asked for it before
     */
    async open() {
      if (current) return false;
      const request = {};
      current = request;
      try {
        const isOpen = await prepare(request, browser, () => lose(request));
        if (!isOpen) giveBack(request);
        return isOpen;
      } catch (error) {
        if (request.isOver) return false;
        close();
        throw error;
      }
    },
    close,
    /**
     * Listens to everything that has been said since the last time.
     *
     * @param {number} sensitivity more than 1 for a voice that should open the mouth more
     * @returns {ReturnType<typeof createVoiceMouth>['pose'] & { loud: number } | null} the mouth, and from 0 to 1 how loud the
     *   sound is, whoever or whatever makes it. Nothing while the microphone is closed
     */
    listen: (sensitivity) => current?.listener?.listen(sensitivity) ?? null,
  };
}

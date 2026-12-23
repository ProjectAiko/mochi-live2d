// The version is fixed. Later ones send statistics about their use to Google,
// and this one only runs in a classic worker.
const LIBRARY = 'https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@0.10.14';
const MODEL =
  'https://storage.googleapis.com/mediapipe-models/pose_landmarker/pose_landmarker_full/float16/1/pose_landmarker_full.task';

// What the worker does. Its text goes there, so it can only use what is in here.
function work() {
  let landmarker = null;

  async function load({ library, model }) {
    const { FilesetResolver, PoseLandmarker } = await import(library + '/vision_bundle.mjs'),
      files = await FilesetResolver.forVisionTasks(library + '/wasm');
    landmarker = await PoseLandmarker.createFromOptions(files, {
      baseOptions: { modelAssetPath: model, delegate: 'GPU' },
      runningMode: 'VIDEO',
      numPoses: 1,
    });
    return { isReady: true };
  }

  function look({ picture, now }) {
    try {
      return { points: landmarker.detectForVideo(picture, now).landmarks[0] ?? null, now };
    } finally {
      picture.close();
    }
  }

  globalThis.onmessage = async ({ data }) => {
    try {
      postMessage(data.picture ? look(data) : await load(data));
    } catch (error) {
      postMessage({ error: error?.message || String(error) });
    }
  };
}

/**
 * Looks for a body in pictures without holding up the page. It takes one picture
 * at a time, so a slow computer gets fewer of them and not late ones.
 *
 * @param {{
 *   onSeen: (points: {x: number, y: number, z: number, visibility: number}[] | null, now: number) => void,
 *   onChange: () => void,
 * }} events `onSeen` gets the 33 points of a body, or null for a picture without
 *   one, and `onChange` tells that `state` is another one
 * @param {typeof globalThis} browser
 */
export function createWatcher({ onSeen, onChange }, browser = globalThis) {
  let worker = null,
    script = null,
    state = 'off',
    reason = '',
    isBusy = false;

  function end(next, why = '') {
    worker?.terminate();
    worker = null;
    isBusy = false;
    state = next;
    reason = why;
    onChange();
  }
  const fail = (why) => end('failed', why || 'worker');

  function receive({ error, isReady, points, now }) {
    if (error) return fail(error);
    if (isReady) {
      state = 'ready';
      return onChange();
    }
    isBusy = false;
    onSeen(points, now);
  }

  function open() {
    const { Worker, Blob, URL } = browser;
    // The browser keeps every script that it gets, so all the workers share one.
    script ??= URL.createObjectURL(new Blob([`(${work})()`], { type: 'text/javascript' }));
    const opened = new Worker(script);
    // What a worker has sent before it was ended may still arrive.
    opened.onmessage = ({ data }) => opened === worker && receive(data);
    opened.onerror = ({ message }) => opened === worker && fail(message);
    opened.postMessage({ library: LIBRARY, model: MODEL });
    return opened;
  }

  return {
    /** @returns {'off' | 'loading' | 'ready' | 'failed'} */
    get state() {
      return state;
    },
    /** Why it has failed. */
    get reason() {
      return reason;
    },
    start() {
      if (worker) return;
      try {
        worker = open();
      } catch (error) {
        return fail(error.message);
      }
      state = 'loading';
      reason = '';
      onChange();
    },
    stop() {
      if (state !== 'off') end('off');
    },
    /** Gives up on it. `start` tries again. */
    fail,
    /**
     * @param {HTMLVideoElement} video
     * @param {number} now when its picture was taken, in milliseconds
     */
    async watch(video, now) {
      if (state !== 'ready' || isBusy) return;
      const asked = worker;
      isBusy = true;
      try {
        const picture = await browser.createImageBitmap(video);
        if (asked === worker) worker.postMessage({ picture, now }, [picture]);
        else picture.close();
      } catch {
        // A camera that has just stopped has no picture. The next one may.
        if (asked === worker) isBusy = false;
      }
    },
  };
}

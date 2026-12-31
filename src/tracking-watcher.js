// The version is fixed. Later ones send statistics about their use to Google,
// and this one only runs in a classic worker.
const LIBRARY = 'https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@0.10.14';
const MODELS = 'https://storage.googleapis.com/mediapipe-models/';
/** What there is to look for: the model, and how many of it. */
const TASKS = {
  body: { model: 'pose_landmarker/pose_landmarker_full/float16/1/pose_landmarker_full.task', most: { numPoses: 1 } },
  hands: { model: 'gesture_recognizer/gesture_recognizer/float16/1/gesture_recognizer.task', most: { numHands: 2 } },
};

// What the worker does. Its text goes there, so it can only use what is in here.
function work() {
  let find = null;

  const finders = {
    async body({ PoseLandmarker }, files, options) {
      const model = await PoseLandmarker.createFromOptions(files, options);
      return (picture, now) => model.detectForVideo(picture, now).landmarks[0] ?? null;
    },
    async hands({ GestureRecognizer }, files, options) {
      const model = await GestureRecognizer.createFromOptions(files, options);
      return (picture, now) => {
        const { landmarks, worldLandmarks, gestures, handednesses } = model.recognizeForVideo(picture, now);
        return landmarks.map((points, i) => ({
          points,
          world: worldLandmarks[i],
          name: gestures[i]?.[0]?.categoryName,
          score: gestures[i]?.[0]?.score,
          side: handednesses[i]?.[0]?.categoryName,
        }));
      };
    },
  };

  async function load({ library, task, model, most }) {
    const parts = await import(library + '/vision_bundle.mjs'),
      files = await parts.FilesetResolver.forVisionTasks(library + '/wasm');
    find = await finders[task](parts, files, {
      baseOptions: { modelAssetPath: model, delegate: 'GPU' },
      runningMode: 'VIDEO',
      ...most,
    });
    return { isReady: true };
  }

  function look({ picture, now }) {
    try {
      return { seen: find(picture, now), now };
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
 * Looks for a body or for hands in pictures without holding up the page. It takes one picture
 * at a time, so a slow computer gets fewer of them and not late ones.
 *
 * @param {{
 *   onSeen: (seen: object[] | null, now: number) => void,
 *   onChange: () => void,
 * }} events `onSeen` gets the 33 points of a body, or null for a picture without one. For hands it
 *   gets a list of them, see `Hand` in tracking-hand.js. `onChange` tells that `state` is another one
 * @param {typeof globalThis} browser
 * @param {'body' | 'hands'} task
 */
export function createWatcher({ onSeen, onChange }, browser = globalThis, task = 'body') {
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

  function receive({ error, isReady, seen, now }) {
    if (error) return fail(error);
    if (isReady) {
      state = 'ready';
      return onChange();
    }
    isBusy = false;
    onSeen(seen, now);
  }

  function open() {
    const { Worker, Blob, URL } = browser;
    // The browser keeps every script that it gets, so all the workers share one.
    script ??= URL.createObjectURL(new Blob([`(${work})()`], { type: 'text/javascript' }));
    const opened = new Worker(script);
    // What a worker has sent before it was ended may still arrive.
    opened.onmessage = ({ data }) => opened === worker && receive(data);
    opened.onerror = ({ message }) => opened === worker && fail(message);
    const { model, most } = TASKS[task];
    opened.postMessage({ library: LIBRARY, task, model: MODELS + model, most });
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
    /** Whether it still looks at a picture, so that it would not take another one. */
    get isBusy() {
      return isBusy;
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

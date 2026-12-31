import { createWatcher } from './tracking-watcher.js';

// Milliseconds without an answer after which nobody knows where the face is.
const LATE = 4000;

/**
 * Finds the face of somebody in front of the camera with the model. That works in the background, because
 * the character would stand still while the model loads, and wait for it with every picture.
 *
 * @param {{
 *   onSeen: (seen: { points: object[], scores: Record<string, number>, matrix?: ArrayLike<number> } | null, now: number) => void,
 *   onChange: (state: 'loading' | 'ready' | 'failed' | 'off') => void,
 * }} events `onSeen` gets what a picture shows, or null for one without a face, and when it was taken
 * @param {typeof globalThis} browser
 */
export function createFaceCamera({ onSeen, onChange }, browser = globalThis) {
  let isReady = false,
    toWhole = null,
    watchedAt = null,
    heardAt = null,
    restartedAt = null,
    look = null;

  const watcher = createWatcher({
    onSeen(seen, now) {
      heardAt = watchedAt;
      answer(seen, now);
      // Somebody has asked in the meantime. Waiting for the next time would halve the number of answers.
      look?.();
    },
    onChange() {
      if (watcher.state === 'ready') return;
      isReady = false;
      heardAt = look = null;
      onChange(watcher.state);
    },
  }, browser, 'face');

  function answer(seen, now) {
    // The first answer takes much longer than the others, so it tells about the past.
    if (!isReady) {
      isReady = true;
      return onChange('ready');
    }
    // So does a picture that was on its way during a restart.
    if (restartedAt !== null && now <= restartedAt) return;
    onSeen(seen && toWhole ? toWhole(seen) : seen, now);
  }

  return {
    /** @returns {'off' | 'loading' | 'ready' | 'failed'} */
    get state() {
      return watcher.state === 'ready' && !isReady ? 'loading' : watcher.state;
    },
    start: watcher.start,
    /** The camera is another one, or shows something else. */
    restart() {
      restartedAt = watchedAt;
      look = null;
    },
    /**
     * @param {HTMLVideoElement} video
     * @param {number} now in milliseconds
     * @param {(video: HTMLVideoElement) => { picture: HTMLCanvasElement, toWhole: (seen: object) => object } | null} enlarge
     *   gives a face that is too small to be found a picture of its own
     */
    watch(video, now, enlarge) {
      // While a tab is hidden it asks for nothing, so there is no answer to miss.
      if (watchedAt !== null && now - watchedAt > LATE && heardAt !== null) heardAt = now;
      watchedAt = now;
      if (isReady && heardAt !== null && now - heardAt > LATE) {
        heardAt = null;
        onSeen(null, now);
      }
      if (watcher.state !== 'ready') return;
      look = () => {
        look = null;
        const closeUp = enlarge(video);
        toWhole = closeUp?.toWhole ?? null;
        watcher.watch(closeUp?.picture ?? video, now);
      };
      if (!watcher.isBusy) look();
    },
  };
}

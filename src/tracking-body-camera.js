import { measureBody } from './tracking-body.js';
import { createBodyTracker } from './tracking-body-pose.js';
import { createHeadBox, toWhole } from './tracking-crop.js';
import { createSight } from './tracking-sight.js';
import { createWatcher } from './tracking-watcher.js';

// Milliseconds without an answer after which nobody knows where the arms are.
// Without a graphics card an answer takes up to three seconds.
const LATE = 4000;
// Seconds without anybody after which it is worth a word.
const PATIENCE = 3;
// Seconds after which a model that is still not ready counts as one that has
// failed. Another try would load all of it again, so a slow line gets its time.
const MOST_LOADING = 120;
// The side of the picture that a face far away gets for itself.
const CLOSE_UP = 320;

/**
 * Follows the body of somebody in front of the camera, from the picture to what
 * the character does.
 *
 * @param {(width: number, height: number) => HTMLCanvasElement} makeCanvas
 * @param {typeof globalThis} browser
 */
export function createBodyCamera(makeCanvas, browser = globalThis) {
  const tracker = createBodyTracker();
  let sight = createSight(),
    options = { bodyGain: 1 },
    aspect = 0.75,
    answers = 0,
    isEmpty = false,
    loading = 0,
    news = null,
    canvas = null,
    watchedAt = null,
    boxOf, box, points, steppedAt, heardAt, waited, restartedAt;

  function restart() {
    tracker.restart();
    boxOf = createHeadBox();
    box = points = steppedAt = heardAt = null;
    isEmpty = false;
    waited = 0;
    restartedAt = watchedAt;
  }
  restart();

  // Goes on with what a picture shows, or with null when nobody knows.
  function step(seen, now) {
    const body = measureBody(seen, aspect),
      before = steppedAt ?? now;
    steppedAt = Math.max(before, now);
    points = body && seen;
    isEmpty = !body;
    // Whoever has been seen knows where to sit.
    if (body) waited = null;
    tracker.step(body, options, (steppedAt - before) / 1000);
    // Somebody who is hidden for a moment still has the head in the same place.
    if (body || !tracker.pose) box = boxOf(body, aspect);
  }

  const watcher = createWatcher({
    onSeen(given, now) {
      answers++;
      heardAt = watchedAt;
      // Each score depends on the one before, so this takes all of them.
      const seen = sight(given);
      // The first answer takes much longer than the others, so it tells about the
      // past. So does a picture that was on its way during a restart.
      if (answers > 1 && (restartedAt === null || now > restartedAt)) step(seen, now);
    },
    onChange() {
      news = watcher.state === 'failed' ? 'failed' : null;
      if (watcher.state === 'ready') return;
      answers = loading = 0;
      sight = createSight();
      restart();
    },
  }, browser);

  function stateOf() {
    if (watcher.state !== 'ready') return watcher.state;
    if (answers < 2) return 'loading';
    return isEmpty && !tracker.pose ? 'hidden' : 'ready';
  }

  function wait(seconds) {
    const state = stateOf();
    if (state === 'loading') {
      loading += seconds;
      if (loading > MOST_LOADING) watcher.fail('timeout');
    } else if (state === 'hidden' && waited !== null) {
      waited += seconds;
      if (waited < PATIENCE) return;
      waited = null;
      news = 'hidden';
    }
  }

  return {
    /** @returns {'off' | 'loading' | 'hidden' | 'ready' | 'failed'} `hidden` is somebody without shoulders */
    get state() {
      return stateOf();
    },
    /** Why it has failed. */
    get reason() {
      return watcher.reason;
    },
    /** What the character does, or null while nobody is there. */
    get pose() {
      return tracker.pose;
    },
    /** How many degrees of the lean of the person the character shows. */
    get leaning() {
      return tracker.leaning;
    },
    /** Where the joints are in the picture, or null. */
    get points() {
      return points;
    },
    start: watcher.start,
    stop: watcher.stop,
    /** The camera is another one, or shows something else. */
    restart,
    /** Takes how somebody sits now as the usual. */
    calibrate() {
      if (steppedAt !== null) tracker.calibrate((watchedAt - steppedAt) / 1000);
    },
    /**
     * @param {HTMLVideoElement} video
     * @param {number} now in milliseconds
     * @param {{ bodyGain: number, arms?: boolean, painted?: { armR: number, armL: number } }} given for the tracker
     * @returns {'hidden' | 'failed' | null} what somebody should know, once
     */
    watch(video, now, given) {
      options = given;
      aspect = video.videoHeight / video.videoWidth || aspect;
      const passed = watchedAt === null ? 0 : now - watchedAt;
      watchedAt = now;
      watcher.watch(video, now);
      // While a tab is hidden it asks for nothing, so there is no answer to miss.
      if (passed > LATE) heardAt = now;
      if (heardAt !== null && now - heardAt > LATE) step(null, now);
      wait(Math.min(passed, LATE) / 1000);
      const told = news;
      news = null;
      return told;
    },
    /**
     * A face that is too small to be found, in a picture of its own.
     *
     * @param {HTMLVideoElement} video
     * @returns {{ picture: HTMLCanvasElement, toWhole: (seen: object) => object } | null}
     *   null while the whole picture will do
     */
    enlarge(video) {
      if (!box) return null;
      const { videoWidth: width, videoHeight: height } = video,
        [x, y, size] = [box.x, box.y, box.size].map((length) => length * width),
        from = box;
      canvas ??= makeCanvas(CLOSE_UP, CLOSE_UP);
      const ctx = canvas.getContext('2d');
      // A head at the edge leaves a part of it free.
      ctx.clearRect(0, 0, CLOSE_UP, CLOSE_UP);
      ctx.drawImage(video, x, y, size, size, 0, 0, CLOSE_UP, CLOSE_UP);
      return { picture: canvas, toWhole: (seen) => toWhole(seen, from, height / width) };
    },
  };
}

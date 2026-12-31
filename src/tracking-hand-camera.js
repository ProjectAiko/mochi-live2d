import { createHandTracker } from './tracking-hands.js';
import { createWatcher } from './tracking-watcher.js';

// Milliseconds between two pictures. A sign does not need more of them, and the face and the body get the
// rest of the graphics card.
const GAP = 60;
// Without an answer for so many, nobody knows what the hands do.
const LATE = 4000;
// Seconds after which a model that is still not ready counts as one that has failed.
const MOST_LOADING = 120;

/**
 * Follows the hands of somebody in front of the camera. It has a model of its own, so the arms go on without it.
 * @param {typeof globalThis} browser
 */
export function createHandCamera(browser = globalThis) {
  const tracker = createHandTracker();
  let hands = [],
    body = null,
    aspect = 0.75,
    loading = 0,
    watchedAt = null,
    askedAt = null,
    // When the last picture was taken that has an answer, and when that came.
    seenAt = null,
    heardAt = null,
    restartedAt = null;

  function forget() {
    tracker.restart();
    hands = [];
    seenAt = heardAt = null;
  }
  function restart() {
    forget();
    restartedAt = askedAt;
  }

  const watcher = createWatcher({
    onSeen(seen, now) {
      // A picture that was on its way during a restart tells about the past.
      if (restartedAt !== null && now <= restartedAt) return;
      hands = seen;
      tracker.see(seen, body, aspect, seenAt === null ? 0 : Math.max(0, now - seenAt) / 1000);
      seenAt = now;
      heardAt = watchedAt;
    },
    onChange() {
      if (watcher.state === 'ready') return;
      loading = 0;
      restart();
    },
  }, browser, 'hands');

  return {
    /** @returns {'off' | 'loading' | 'ready' | 'failed'} */
    get state() {
      return watcher.state;
    },
    /** Why it has failed. */
    get reason() {
      return watcher.reason;
    },
    /** The landmarks of each hand in the picture. */
    get points() {
      return hands.map(({ points }) => points);
    },
    start: watcher.start,
    stop: watcher.stop,
    /** The camera is another one, or shows something else. */
    restart,
    /**
     * @param {HTMLVideoElement} video
     * @param {number} now in milliseconds
     * @param {{ x: number, y: number, visibility?: number }[] | null} points of the body, which tell whose hands these are
     */
    watch(video, now, points) {
      aspect = video.videoHeight / video.videoWidth || aspect;
      // A tab that was hidden for a while has not waited for all of it.
      const passed = watchedAt === null ? 0 : Math.min(now - watchedAt, LATE);
      watchedAt = now;
      if (watcher.state === 'loading') {
        loading += passed;
        if (loading > MOST_LOADING * 1000) watcher.fail('timeout');
      }
      if (heardAt !== null && now - heardAt > LATE) forget();
      // A slow computer takes its time for an answer, and that one still counts.
      if (watcher.state !== 'ready' || watcher.isBusy || (askedAt !== null && now - askedAt < GAP)) return;
      askedAt = now;
      body = points;
      watcher.watch(video, now);
    },
    /**
     * What the hands of the character do, or null while nobody knows.
     * @param {{ armR?: number, elbowR?: number, armL?: number, elbowL?: number } | null} arms of the character
     * @param {{ armR: number, armL: number }} [painted] in which directions its forearms are painted
     */
    follow: (arms, painted) => (arms?.armR === undefined || seenAt === null ? null : tracker.follow(arms, painted)),
  };
}

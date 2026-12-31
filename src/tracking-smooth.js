import { OneEuroFilter } from './one-euro.js';

// How much of a still value gets through, and how much quicker it follows one
// that moves. The lips and the lids are quick, or words and blinks would get
// lost. The head and the body may take their time.
const CALM = {
  yaw: [1.3, 0.07],
  pitch: [1.3, 0.07],
  roll: [1.2, 0.06],
  bodyX: [1.1, 0.08],
  bodyY: [1.1, 0.08],
  bodyZ: [0.9, 0.06],
  gaze: [2.4, 0.22],
  gazeY: [2.4, 0.22],
  blink: [5, 0.8],
  wink: [5, 0.8],
  winkL: [5, 0.8],
  eyeWide: [2.2, 0.18],
  open: [5, 0.8],
  round: [4, 0.5],
  mouthForm: [2.4, 0.2],
  mouthW: [3, 0.3],
  mouthX: [1.8, 0.15],
  cheekPuff: [1.6, 0.14],
  brow: [2.5, 0.25],
  browR: [2.5, 0.25],
  browL: [2.5, 0.25],
  blush: [0.7, 0.03],
  lean: [1, 0.06],
  armR: [1.5, 0.012],
  armL: [1.5, 0.012],
  elbowR: [1.5, 0.012],
  elbowL: [1.5, 0.012],
  wristR: [1.5, 0.012],
  wristL: [1.5, 0.012],
  shrugR: [1, 0.4],
  shrugL: [1, 0.4],
};
// How many times as quick everything gets one step below the usual smoothness,
// and as slow one step above it.
const PACE = 4;

/** The controls that a camera moves little by little. */
export const smoothed = Object.keys(CALM);

/** Takes the shake out of what the camera sees. */
export function createSmoother() {
  const filters = Object.fromEntries(Object.entries(CALM).map(([key, usual]) => [key, new OneEuroFilter(...usual)]));
  return {
    /** The next values count as they are. */
    reset(keys = smoothed) {
      for (const key of keys) filters[key].reset();
    },
    /**
     * @param {string} key
     * @param {number} value
     * @param {number} seconds when it was seen
     * @param {number} smooth 0 follows at once, 1 is the usual, and 2 is the calmest
     * @returns {number}
     */
    follow: (key, value, seconds, smooth) => filters[key].filter(value, seconds, PACE ** (1 - smooth)),
  };
}

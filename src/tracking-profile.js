import { clamp } from './motion.js';

// What somebody looks like when they do nothing, kept for the next visit. It
// belongs to the person and not to a character, so it stays in this browser and
// no file that the editor writes has it.
const KEY = 'mochi-face-v1';
const VERSION = 1;

// Every number of a face with its limits. Nobody comes close to them. The place
// of the head is left out, because it is a new one every time.
const LIMITS = {
  yaw: [-180, 180],
  pitch: [-90, 90],
  roll: [-180, 180],
  lidLeft: [0, 1],
  lidRight: [0, 1],
  blinkLeft: [0, 1],
  blinkRight: [0, 1],
  browLeft: [-1, 1],
  browRight: [-1, 1],
  frownLeft: [0, 1],
  frownRight: [0, 1],
  irisXLeft: [-1, 1],
  irisXRight: [-1, 1],
  irisYLeft: [-1, 1],
  irisYRight: [-1, 1],
  lookX: [-1, 1],
  lookY: [-1, 1],
  gap: [-0.5, 0.5],
  width: [0.1, 2],
  curve: [-1, 1],
  shift: [-1, 1],
  pucker: [0, 1],
  funnel: [0, 1],
  smile: [0, 1],
  sulk: [0, 1],
  puff: [0, 1],
  wide: [0, 1],
};

const round = (value) => Math.round(value * 1e4) / 1e4;

function check(saved) {
  if (saved?.version !== VERSION || typeof saved.face !== 'object' || !saved.face) return null;
  const face = {};
  for (const [key, [least, most]] of Object.entries(LIMITS)) {
    const value = saved.face[key];
    if (typeof value !== 'number' || !(value >= least && value <= most)) return null;
    face[key] = value;
  }
  return face;
}

/**
 * @param {Pick<Storage, 'getItem'>} storage
 * @returns {Record<string, number> | null} the saved face, if there is a sound one
 */
export function readProfile(storage) {
  try {
    return check(JSON.parse(storage.getItem(KEY) || 'null'));
  } catch {
    return null;
  }
}

/**
 * @param {Pick<Storage, 'getItem'>} storage
 * @returns {boolean} whether anything is saved, even if it is of no use
 */
export function hasProfile(storage) {
  try {
    return storage.getItem(KEY) !== null;
  } catch {
    return false;
  }
}

/**
 * @param {Pick<Storage, 'setItem'>} storage
 * @param {Record<string, number>} face
 * @returns {boolean} whether the browser keeps it
 */
export function saveProfile(storage, face) {
  const kept = Object.entries(LIMITS).map(([key, limits]) => [key, round(clamp(face[key], ...limits))]);
  try {
    storage.setItem(KEY, JSON.stringify({ version: VERSION, face: Object.fromEntries(kept) }));
    return true;
  } catch {
    return false;
  }
}

/**
 * @param {Pick<Storage, 'removeItem'>} storage
 * @returns {boolean} whether it is gone
 */
export function forgetProfile(storage) {
  try {
    storage.removeItem(KEY);
    return true;
  } catch {
    return false;
  }
}

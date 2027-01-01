import { EXPRESSIONS, EXPR_BASE, NO_EXPRESSION } from './expressions.js';
import { controls, picked, untracked, upperBody } from './keyframes.js';
import { clamp } from './motion.js';

// Faces that belong to a character, next to the ones that every character has.
// Each one has an id that stays when its name changes, because hotkeys use it.
export const MOST_FACES = 50;
const LONGEST_NAME = 24;
// Far more than a name needs. A file can hold a text of any length.
const LONGEST_TEXT = 1000;
const ID = /^my-[\da-z]{1,16}$/;

// Breath and wind go on under a face, so they are no part of it.
export const FACE = controls.filter(([key]) => !['breath', 'wind'].includes(key));
const HEAD = { yaw: 0, pitch: 0, roll: 0 };
// Where somebody looks while pressing a button, and with which hand, says nothing
// about the face.
const PRESSING = [...Object.keys(HEAD), 'gaze', 'gazeY', ...upperBody.filter((key) => !untracked.includes(key))];
// Nobody sees less than this share of a range. The camera is never quite still,
// so more of it is noise wherever it moves something.
const UNSEEN = 0.01;
const NOISE = 0.05;

export function faceOf(pose, { isTracked = false } = {}) {
  const values = {};
  for (const [key, min, max] of FACE) {
    const value = Math.round(clamp(pose[key], min, max) * 100) / 100,
      least = isTracked && !untracked.includes(key) ? NOISE : UNSEEN;
    if (isTracked && PRESSING.includes(key)) continue;
    if (Math.abs(value) >= (max - min) * least) values[key] = value;
  }
  return values;
}

export const poseWith = (pose, values) => ({ ...pose, ...EXPR_BASE, ...HEAD, ...values });

export function isSameFace(a, b) {
  const keys = Object.keys(a);
  return keys.length === Object.keys(b).length && keys.every((key) => a[key] === b[key]);
}

const shorten = (text, most) => [...text].slice(0, most).join('').trim();
// Some characters leave no mark on the screen. Emoji need them, but a name of
// nothing else would be a button without a text.
const MARK = /[^\s\u2800\p{Default_Ignorable_Code_Point}]/u;

// A line break would end a text in the script for OBS, half of a character does
// not survive the way there, and signs that turn the direction of a text would
// mix up everything that stands next to the name.
export function cleanName(text) {
  if (typeof text !== 'string') return '';
  const line = text.slice(0, LONGEST_TEXT).replace(/[\p{Cc}\p{Cs}\p{Zl}\p{Zp}\p{Bidi_C}\s]+/gu, ' ');
  const name = shorten(line.trim(), LONGEST_NAME);
  return MARK.test(name) ? name : '';
}

// Other programs call a face by its name, so no name may stand for two faces.
function freeName(name, faces) {
  const taken = new Set([...Object.keys(EXPRESSIONS), NO_EXPRESSION, ...faces.map((face) => face.name)]);
  let free = name;
  for (let n = 2; taken.has(free); n++) free = shorten(name, LONGEST_NAME - ` ${n}`.length) + ` ${n}`;
  return free;
}

function freeId(faces) {
  const id = 'my-' + Math.random().toString(36).slice(2, 10).padEnd(8, '0');
  return faces.some((face) => face.id === id) ? freeId(faces) : id;
}

export function addFace(faces, name, values) {
  return [...faces, { id: freeId(faces), name: freeName(cleanName(name), faces), values }];
}

/** Whatever is bound to the face stays, because it is the same one. */
export const changeFace = (faces, id, values) => faces.map((face) => (face.id === id ? { ...face, values } : face));

export function renameFace(faces, id, text) {
  const name = cleanName(text);
  if (!name) return faces;
  const others = faces.filter((face) => face.id !== id);
  return faces.map((face) => (face.id === id ? { ...face, name: freeName(name, others) } : face));
}

export function findFace(name, own = []) {
  if (Object.hasOwn(EXPRESSIONS, name)) return { id: name, values: EXPRESSIONS[name] };
  const face = own.find(({ id }) => id === name) ?? own.find((item) => item.name === name);
  return face ? { id: face.id, values: face.values } : null;
}

function readValues(raw) {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) throw Error('error.faces');
  const values = {};
  for (const [key, min, max] of FACE) {
    const value = raw[key];
    if (value === undefined) continue;
    const isWhole = !picked.includes(key) || Number.isInteger(value);
    if (!Number.isFinite(value) || value < min || value > max || !isWhole) throw Error('error.faces');
    values[key] = value;
  }
  return values;
}

export function readFaces(raw) {
  if (!Array.isArray(raw) || raw.length > MOST_FACES) throw Error('error.faces');
  const faces = [];
  for (const item of raw) {
    const { id, name, values } = item ?? {},
      clean = cleanName(name);
    const isKnown = faces.some((face) => face.id === id);
    if (typeof id !== 'string' || !ID.test(id) || isKnown || !clean) throw Error('error.faces');
    faces.push({ id, name: freeName(clean, faces), values: readValues(values) });
  }
  return faces;
}

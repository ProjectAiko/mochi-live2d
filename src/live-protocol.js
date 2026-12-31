import { SCENES } from './clips.js';
import { EXPRESSIONS } from './expressions.js';
import { controls, picked, places } from './keyframes.js';
import { clamp, neutral } from './motion.js';

// Messages from the editor and from other programs to the output page. In OBS
// each one arrives as a DOM event of this name, with the message in `detail`.
export const LIVE_EVENT = 'mochi';

export const EXPRESSION_NAMES = Object.keys(EXPRESSIONS);
export const ACTIONS = [...Object.keys(SCENES), 'demo', 'timeline'];
export const VIEWS = ['full', 'bust', 'face'];
// Pure colours, the presets of the chroma key filter in OBS.
export const BACKGROUNDS = { none: 'transparent', green: '#00ff00', blue: '#0000ff', magenta: '#ff00ff' };

// The two ways through the WebSocket of OBS. The first one reaches the pages in
// OBS, even without an editor. The second one reaches a connected editor, which
// passes the command on to all of its outputs.
export const pageRequest = (message) => [
  'CallVendorRequest',
  {
    vendorName: 'obs-browser',
    requestType: 'emit_event',
    requestData: { event_name: LIVE_EVENT, event_data: message },
  },
];
export const broadcastRequest = (message) => [
  'BroadcastCustomEvent',
  { eventData: { [LIVE_EVENT]: message } },
];

const RANGES = new Map([...controls, ...places].map(([key, min, max]) => [key, [min, max]]));
const LONGEST = 3600;
const LONGEST_NAME = 64;
const MOST_PARTS = 4096;
const PART_SIZE = 192 * 1024;
const LARGEST_DOCUMENT = 96 * 1024 * 1024;
const OPEN_DOCUMENTS = 3;

// A value within the range of its control. There is no half of a picture.
function clampValue(key, value) {
  const inside = clamp(value, ...RANGES.get(key));
  // There is no sign -0.
  return picked.includes(key) ? Math.round(inside) || 0 : inside;
}

export function clampPose(pose) {
  const clean = { ...pose };
  for (const key of RANGES.keys()) clean[key] = clampValue(key, clean[key]);
  return clean;
}

// Known controls with usable numbers, or null when one of them is not a number.
function readValues(raw) {
  if (!raw || typeof raw !== 'object') return null;
  const values = {};
  for (const key of RANGES.keys()) {
    if (raw[key] === undefined) continue;
    if (!Number.isFinite(raw[key])) return null;
    values[key] = clampValue(key, raw[key]);
  }
  return values;
}

const seconds = (raw, fallback) =>
  Number.isFinite(raw) && raw > 0 ? Math.min(raw, LONGEST) : fallback;

// Every character can have faces of its own. Which ones there are is only known
// where it is shown, so this looks at the form of a name.
const isName = (raw) =>
  typeof raw === 'string' && raw.length > 0 && raw.length <= LONGEST_NAME && !/\p{Cc}/u.test(raw);

function readPart({ id, index, count, data }) {
  const valid =
    typeof id === 'string' && typeof data === 'string' &&
    Number.isInteger(count) && count > 0 && count <= MOST_PARTS &&
    Number.isInteger(index) && index >= 0 && index < count;
  return valid ? { id, index, count, data } : null;
}

const readers = {
  expression: ({ name, toggle, seconds: time }) =>
    isName(name) ? { name, toggle: toggle === true, seconds: seconds(time, undefined) } : null,
  action: ({ name, loop }) => (ACTIONS.includes(name) ? { name, loop: loop === true } : null),
  stop: () => ({}),
  cut: () => ({}),
  calibrate: () => ({}),
  clear: () => ({}),
  view: ({ name }) => (VIEWS.includes(name) ? { name } : null),
  params(raw) {
    const values = readValues(raw.values);
    if (!values || !Object.keys(values).length) return null;
    return { values, seconds: seconds(raw.seconds, 1) };
  },
  pose({ pose }) {
    const values = readValues(pose);
    return values && { pose: { ...neutral, ...values } };
  },
  options({ view, low, background, physics }) {
    const options = {};
    if (VIEWS.includes(view)) options.view = view;
    if (typeof low === 'boolean') options.low = low;
    if (typeof physics === 'boolean') options.physics = physics;
    if (Object.hasOwn(BACKGROUNDS, background)) options.background = background;
    return options;
  },
  part: readPart,
  // What the character says, in parts as well, and the end of it.
  voice: readPart,
  hush: () => ({}),
};

// Returns a clean copy of a message, or null for anything that is not one.
export function readMessage(raw) {
  if (!raw || typeof raw !== 'object' || !Object.hasOwn(readers, raw.type)) return null;
  const message = readers[raw.type](raw);
  return message && { type: raw.type, ...message };
}

export function packPose(pose) {
  const packed = {};
  for (const key of RANGES.keys()) {
    const value = Math.round((pose[key] ?? 0) * 1000) / 1000;
    if (value) packed[key] = value;
  }
  return packed;
}

// Names a document by its content (cyrb53), so that one sent again is
// recognised. It is no protection against a crafted document.
export function documentId(text) {
  let a = 0xdeadbeef,
    b = 0x41c6ce57;
  for (let i = 0; i < text.length; i++) {
    const code = text.charCodeAt(i);
    a = Math.imul(a ^ code, 2654435761);
    b = Math.imul(b ^ code, 1597334677);
  }
  a = Math.imul(a ^ (a >>> 16), 2246822507) ^ Math.imul(b ^ (b >>> 13), 3266489909);
  b = Math.imul(b ^ (b >>> 16), 2246822507) ^ Math.imul(a ^ (a >>> 13), 3266489909);
  return (4294967296 * (2097151 & b) + (a >>> 0)).toString(36);
}

// A character is one large document that never changes with the edits. The
// settings are a small one that names the character they belong to.
export const LIVE_FORMAT = 'mochi-live/1';
export const characterDocument = (project) => JSON.stringify(project);
export const settingsDocument = (character, settings) =>
  JSON.stringify({ format: LIVE_FORMAT, character, settings });

const isLeadSurrogate = (code) => code >= 0xd800 && code < 0xdc00;

export function splitDocument(text, size = PART_SIZE, type = 'part') {
  const id = documentId(text),
    chunks = [];
  for (let at = 0; at < text.length; ) {
    let end = Math.min(at + size, text.length);
    // Half of a character does not survive the way through OBS.
    if (end < text.length && isLeadSurrogate(text.charCodeAt(end - 1))) end--;
    chunks.push(text.slice(at, end));
    at = end;
  }
  return chunks.map((data, index) => ({ type, id, index, count: chunks.length, data }));
}

// Collects parts and returns the text with the last one, otherwise null.
export function createAssembler({ limit = LARGEST_DOCUMENT } = {}) {
  const open = new Map();
  return ({ id, index, count, data }) => {
    let doc = open.get(id);
    if (doc?.count !== count) {
      open.delete(id);
      doc = { count, left: count, size: 0, chunks: [] };
      open.set(id, doc);
      if (open.size > OPEN_DOCUMENTS) open.delete(open.keys().next().value);
    }
    if (doc.chunks[index] === undefined) {
      doc.chunks[index] = data;
      doc.left--;
      doc.size += data.length;
    }
    if (doc.size > limit) {
      // Keep the entry, so that the remaining parts cannot start it afresh.
      doc.chunks = [];
      doc.left = Infinity;
      return null;
    }
    if (doc.left) return null;
    open.delete(id);
    return doc.chunks.join('');
  };
}

// The mark of the output page. Other pages in OBS must never be taken for one,
// because their address may be replaced.
export const OUTPUT_MARK = 'mochi-output';
// OBS gives every message to all of its pages. Only those with this mark say something aloud.
const VOICE_MARK = 'voice';

// Where OBS finds this page. The address of the desktop program means nothing to others, so it keeps a copy for them.
export const pageAddress = (window) => window.mochiDesktop?.page ?? window.location.href;

export function outputUrl(page, view, hasVoice = false) {
  const url = new URL(page);
  url.hash = '';
  // Written by hand, because URLSearchParams would add an equals sign.
  url.search = '?' + OUTPUT_MARK + (VIEWS.includes(view) ? '&view=' + view : '') + (hasVoice ? '&' + VOICE_MARK : '');
  return url.href;
}

function hasMark(url, mark) {
  try {
    return new URL(url).searchParams.has(mark);
  } catch {
    return false;
  }
}

export const isOutputUrl = (url) => hasMark(url, OUTPUT_MARK);
export const speaks = (url) => hasMark(url, VOICE_MARK);

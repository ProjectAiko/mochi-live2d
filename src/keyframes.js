import { SIGNS } from './hands.js';

// What the body does above the waist. The camera only moves it when it also
// watches the body.
const TORSO = [
  ['lean', -10, 10],
  ['armR', -10, 90],
  ['armL', -10, 90],
  // Below 0 the forearm folds in front of the body.
  ['elbowR', -140, 130],
  ['elbowL', -140, 130],
  ['wristR', -45, 45],
  ['wristL', -45, 45],
  ['signR', -SIGNS.length, SIGNS.length],
  ['signL', -SIGNS.length, SIGNS.length],
  ['shrugR', 0, 1],
  ['shrugL', 0, 1],
];
export const upperBody = TORSO.map(([name]) => name);
/** These pick one of several pictures, so there is nothing between two of their values. */
export const picked = ['signR', 'signL'];
/** What a hand does can be chosen by hand, also while the camera or the mouse moves the rest. */
export const untracked = ['wristR', 'wristL', ...picked];
/** The camera only moves these when it is asked for the arms as well. */
export const limbs = ['armR', 'armL', 'elbowR', 'elbowL'];
// What the eyes, the mouth and the brows do. Where somebody looks belongs to the head.
const LOOKS = [
  ['blink', 0, 1],
  ['happyEye', 0, 1],
  ['wink', 0, 1],
  ['winkL', 0, 1],
  ['open', 0, 1],
  ['round', 0, 1],
  ['mouthForm', -1, 1],
  ['mouthW', -1, 1],
  ['mouthX', -1, 1],
  ['cheekPuff', 0, 1],
  ['eyeWide', 0, 1],
  ['blush', 0, 1],
  ['brow', -1, 1],
  ['browR', -1, 1],
  ['browL', -1, 1],
];
export const facial = LOOKS.map(([name]) => name);
export const controls = [
  ['yaw', -30, 30],
  ['pitch', -30, 30],
  ['roll', -12, 12],
  ['gaze', -1, 1],
  ['gazeY', -1, 1],
  ...LOOKS,
  ...TORSO,
  ['breath', 0, 1],
  ['wind', 0, 2],
];

// Store integer centiseconds, matching the seek bar. Wind is managed by the
// character's physics settings and can override pose.wind during playback.
export const duration = 10;
export const ticks = duration * 100;
// Where the body stands. The camera moves it, and so can the timeline.
export const places = [
  ['bodyX', -1, 1],
  ['bodyY', -1, 1],
  ['bodyZ', -1, 1],
];
export const tracks = [...controls.filter(([name]) => name !== 'wind'), ...places];

// The optional third field belongs to the outgoing segment. Old two-field
// keys stay linear and can still be round-tripped without changing shape.
export const curves = {
  linear: [0.33, 0.33, 0.67, 0.67],
  easeIn: [0.42, 0, 1, 1],
  easeOut: [0, 0, 0.58, 1],
  smooth: [0.42, 0, 0.58, 1],
};

/** A value on its way from one to another. A picture changes halfway. */
export function mixValue(key, from, to, share) {
  if (picked.includes(key)) return share < 0.5 ? from : to;
  return from + (to - from) * share;
}

function cubic(t, a, b) {
  const u = 1 - t;
  return 3 * u * u * t * a + 3 * u * t * t * b + t * t * t;
}

export function progress(x, curve) {
  if (x <= 0 || x >= 1 || !curve) return x;
  const [x1, y1, x2, y2] = curve;
  if (x1 === y1 && x2 === y2) return x;
  // Invert the time axis first, even for vertical or flat tangents.
  let lo = 0,
    hi = 1;
  for (let i = 0; i < 26; i++) {
    const t = (lo + hi) / 2;
    const at = cubic(t, x1, x2);
    if (at === x) return cubic(t, y1, y2);
    if (at < x) lo = t;
    else hi = t;
  }
  return cubic((lo + hi) / 2, y1, y2);
}

export function readTracks(data) {
  if (!data || typeof data !== 'object' || Array.isArray(data))
    throw Error('error.frames');
  const result = {};
  for (const [key, points] of Object.entries(data)) {
    const track = tracks.find(([name]) => name === key);
    if (!track || !Array.isArray(points) || points.length > ticks + 1)
      throw Error('error.frames');
    let last = -1;
    result[key] = points.map((point) => {
      if (!Array.isArray(point) || ![2, 3].includes(point.length))
        throw Error('error.frames');
      const [time, value, curve] = point;
      if (
        point.length === 3 &&
        (!Array.isArray(curve) ||
          curve.length !== 4 ||
          curve.some((n) => !Number.isFinite(n) || n < 0 || n > 1))
      )
        throw Error('error.frames');
      if (
        !Number.isInteger(time) ||
        time <= last ||
        time > ticks ||
        !Number.isFinite(value) ||
        value < track[1] ||
        value > track[2] ||
        (picked.includes(key) && !Number.isInteger(value))
      )
        throw Error('error.frames');
      last = time;
      return curve ? [time, value, [...curve]] : [time, value];
    });
  }
  return result;
}

export const hasKeys = (data) =>
  Object.values(data ?? {}).some((points) => points.length);

// A motion on its own names no character, so that every character can use it.
const motionFormat = 'mochi-motion/1';

export function motionFile(keyframes) {
  return { format: motionFormat, keyframes };
}

export function readMotion(raw) {
  let file;
  try {
    file = JSON.parse(raw);
  } catch {
    // Not even JSON. The check below reports it.
  }
  if (file?.format !== motionFormat) throw Error('error.motion');
  return readTracks(file.keyframes);
}

export function editPoint(
  data,
  key,
  time,
  value,
  from = time,
  curve = data[key]?.find(([at]) => at === from)?.[2],
) {
  const points = data[key] || [];
  if (
    from !== time &&
    (!points.some(([at]) => at === from) || points.some(([at]) => at === time))
  )
    return data;
  const next = points.filter(([at]) => at !== from);
  if (value !== null)
    next.push(curve ? [time, value, [...curve]] : [time, value]);
  const result = { ...data };
  if (next.length) result[key] = next.sort((a, b) => a[0] - b[0]);
  else delete result[key];
  return result;
}

export function sampleTracks(data, seconds, neutral) {
  const pose = { ...neutral };
  const time = seconds * 100;
  for (const [key, points] of Object.entries(data || {})) {
    if (!points.length) continue;
    let lo = 0,
      hi = points.length;
    while (lo < hi) {
      const mid = (lo + hi) >>> 1;
      if (points[mid][0] < time) lo = mid + 1;
      else hi = mid;
    }
    if (lo === 0 || lo === points.length)
      pose[key] = points[lo === 0 ? 0 : lo - 1][1];
    else {
      const [a, x, curve] = points[lo - 1],
        [b, y] = points[lo];
      // A picture stays until the next one.
      if (picked.includes(key)) pose[key] = time < b ? x : y;
      else pose[key] = x + (y - x) * progress((time - a) / (b - a), curve);
    }
  }
  return pose;
}

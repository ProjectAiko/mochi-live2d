import { mixValue, picked, sampleTracks, ticks, tracks } from './keyframes.js';
import { clamp, neutral } from './motion.js';

// How far a track may be off without anybody noticing. Turns are in degrees.
const SLACK = 0.03;
const SLACK_OF_RANGE = 0.01;
// Ticks for the way back to the first pose. The timeline repeats, and without
// the way back the character would jump at the end.
const RETURN = 60;
const ROUNDS = 24;
// The most ticks between two frames of a take. A picture changes somewhere in between.
const LONGEST_FRAME = 10;

const names = tracks.map(([name]) => name);
const smooth = (x) => x * x * (3 - 2 * x);
const round = (value) => Math.round(value * 100) / 100 || 0;
const pick = (pose) => Object.fromEntries(names.map((name) => [name, pose[name]]));

// One pose for every tick of the timeline, whatever the frame rate is.
export class Take {
  constructor() {
    this.poses = [];
    this.last = null;
  }
  // `at` counts ticks as well, but a frame falls anywhere between two of them.
  add(at, pose) {
    const { last } = this,
      next = { at, pose: pick(pose) };
    for (let tick = this.poses.length; tick <= at; tick++) {
      const share = last ? (tick - last.at) / (at - last.at) : 1;
      this.poses.push(
        Object.fromEntries(
          names.map((name) => [name, mixValue(name, last?.pose[name] ?? 0, next.pose[name], share)]),
        ),
      );
    }
    this.last = next;
  }
}

function withReturn(values, name) {
  const start = Math.min(values.length - 1, ticks - RETURN),
    first = values[0],
    closed = values.slice(0, start);
  for (let i = 0; i <= RETURN; i++) {
    const from = values[start + i] ?? values.at(-1);
    closed.push(mixValue(name, from, first, smooth(i / RETURN)));
  }
  return closed;
}

// The handles of these curves stay at the thirds, which leaves two heights.
// Both are the ones that miss the values by the least squares.
const early = (x) => 3 * (1 - x) ** 2 * x;
const late = (x) => 3 * (1 - x) * x * x;
const heightAt = (x, curve) => (curve ? early(x) * curve[1] + late(x) * curve[3] + x ** 3 : x);

function fitCurve(values, from, to) {
  const rise = values[to] - values[from];
  if (!rise) return null;
  let a = 0,
    b = 0,
    c = 0,
    d = 0,
    e = 0;
  for (let i = from + 1; i < to; i++) {
    const x = (i - from) / (to - from),
      p = early(x),
      q = late(x),
      rest = (values[i] - values[from]) / rise - x ** 3;
    a += p * p;
    b += p * q;
    c += q * q;
    d += p * rest;
    e += q * rest;
  }
  // Solves one height after the other, because both have to stay in the curve.
  let first = 1 / 3,
    second = 2 / 3;
  for (let i = 0; i < ROUNDS; i++) {
    first = clamp((d - second * b) / a, 0, 1);
    second = clamp((e - first * b) / c, 0, 1);
  }
  return [0.33, round(first), 0.67, round(second)];
}

// Where `offAt` is largest between two keys.
function worst(from, to, offAt) {
  let index = from,
    off = 0;
  for (let i = from + 1; i < to; i++) if (offAt(i) > off) [index, off] = [i, offAt(i)];
  return { index, off };
}

// Adds keys until a line or a curve between any two of them is close enough.
function reduce(values, slack) {
  const keys = [];
  function add(from, to) {
    const start = values[from],
      end = values[to];
    const missing = (curve) =>
      worst(from, to, (i) => Math.abs(values[i] - start - (end - start) * heightAt((i - from) / (to - from), curve)));
    const line = missing();
    if (line.off <= slack) return keys.push([from, round(start)]);
    // No curve leaves the range between its keys. A turning point beyond them
    // needs a key of its own, and that is where a person would put one too.
    const turn = worst(from, to, (i) => Math.max(values[i] - Math.max(start, end), Math.min(start, end) - values[i]));
    const curve = turn.off <= slack ? fitCurve(values, from, to) : null;
    if (curve && missing(curve).off <= slack) return keys.push([from, round(start), curve]);
    const { index } = turn.off > slack ? turn : line;
    add(from, index);
    add(index, to);
  }
  add(0, values.length - 1);
  keys.push([values.length - 1, round(values.at(-1))]);
  return keys.every(([, value]) => value === keys[0][1]) ? [keys[0].slice(0, 2)] : keys;
}

// A picture only needs a key where another one follows.
const changesOf = (values) =>
  values.map((value, tick) => [tick, value]).filter(([tick, value]) => !tick || value !== values[tick - 1]);

// Whether a track did what the timeline tells it to do.
function isAsPlayed(values, played, slack, isPicture) {
  if (!isPicture) return values.every((value, tick) => Math.abs(value - played[tick]) <= slack);
  const [changes, keys] = [values, played].map(changesOf);
  return changes.length === keys.length &&
    changes.every(([tick, value], i) => value === keys[i][1] && Math.abs(tick - keys[i][0]) <= LONGEST_FRAME);
}

// Turns a take into tracks. `moved` names the tracks that the camera or the
// mouse moves. The others were playing along, so their keys stay as they are,
// unless an expression changed them on the way.
export function toTracks(poses, moved, before) {
  const played = poses.map((_, tick) => sampleTracks(before, tick / 100, neutral));
  const result = {};
  for (const [name, min, max] of tracks) {
    const slack = Math.max(SLACK, (max - min) * SLACK_OF_RANGE),
      isPicture = picked.includes(name);
    const values = poses.map((pose) => clamp(pose[name], min, max));
    if (!moved.includes(name) && isAsPlayed(values, played.map((pose) => pose[name]), slack, isPicture)) {
      if (before?.[name]) result[name] = before[name];
      continue;
    }
    if (values.every((value) => Math.abs(value - neutral[name]) <= slack)) continue;
    const closed = withReturn(values, name);
    result[name] = isPicture ? changesOf(closed) : reduce(closed, slack);
  }
  return result;
}

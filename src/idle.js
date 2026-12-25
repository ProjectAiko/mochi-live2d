import { chance } from './chance.js';
import { controls, duration, hasKeys, mixValue, picked, places, sampleTracks } from './keyframes.js';
import { clamp, neutral, smooth } from './motion.js';

// What the character does while nobody moves it. Each motion depends on the time
// alone, so a window that was covered goes on where it would have been.

const mix = (from, to, share) => from + (to - from) * share;
const wave = (seconds, period, shift = 0) => Math.sin((Math.PI * 2 * seconds) / period + shift);
// Starts quickly and comes to rest slowly, like a head that turns.
const settle = (x) => (x > 0 ? 1 - (1 + 6 * x) * Math.exp(-6 * x) : 0);
// Rises at `from`, stays, and has gone again at `to`.
const hold = (t, from, to, fade = 0.4) => smooth((t - from) / fade) * smooth((to - t) / fade);
const bump = (t, length) => (t > 0 && t < length ? Math.sin((Math.PI * t) / length) : 0);

const sideOf = (n, salt) => (chance(n, salt) < 0.5 ? -1 : 1);

// Nobody blinks to a beat. A blink starts somewhere in the first part of each
// slot, and now and then a second one follows at once.
const BLINK_SPREAD = 0.55;
const DOUBLE_BLINKS = 0.27;
export function blinkAt(seconds, { slot = 4.1, length = 0.2, isBusy = () => false } = {}) {
  const n = Math.floor(seconds / slot);
  const start = (n + BLINK_SPREAD * chance(n)) * slot,
    t = seconds - start;
  if (t <= 0 || t >= length * 2.4 || isBusy(start) || isBusy(start + length * 2.4)) return 0;
  const again = chance(n, 1) < DOUBLE_BLINKS ? bump(t - length * 1.5, length * 0.9) : 0;
  return Math.max(bump(t, length), again);
}

function breathing(seconds, period) {
  const cycle = (seconds % period) / period;
  return smooth(cycle < 0.42 ? cycle / 0.42 : (1 - cycle) / 0.58);
}

// The head is never quite still. `size` and `pace` make it calmer or livelier.
function sway(seconds, { size = 1, pace = 1, breath = 4 } = {}) {
  const s = seconds * pace,
    inhale = breathing(seconds, breath);
  return {
    yaw: size * (3.4 * wave(s, 11) + 1.1 * wave(s, 5.5)),
    pitch: 2.2 * inhale + size * 1.2 * wave(s, 9, 0.8),
    roll: size * 1.7 * wave(s, 7.5, 0.3),
    gaze: 0.16 * wave(s, 8.5, 0.4),
    gazeY: 0.05 * wave(s, 10, 1.2),
    breath: inhale * 0.85,
  };
}

// Turns to something new in every slot. The eyes jump there, the head follows
// and the eyes come back to the middle of it.
const HEAD_LAG = 0.12;
function lookAround(seconds, { slot, turn, aim }) {
  const start = (n) => (n + 0.4 * chance(n, 2)) * slot;
  let n = Math.floor(seconds / slot);
  if (seconds < start(n)) n--;
  const t = seconds - start(n),
    [from, to] = [aim(n - 1), aim(n)];
  const eyes = smooth(t / 0.2),
    head = settle((t - HEAD_LAG) / turn);
  const [yaw, pitch, roll] = from.map((value, i) => mix(value, to[i], head));
  return {
    n,
    // Since the head has arrived.
    rest: t - HEAD_LAG - turn,
    pose: {
      yaw,
      pitch,
      roll,
      gaze: clamp((mix(from[0], to[0], eyes) * 1.25 - yaw) / 26, -0.9, 0.9),
      gazeY: clamp((mix(from[1], to[1], eyes) * 1.25 - pitch) / 22, -0.8, 0.8),
      // People blink when they look somewhere else.
      blink: chance(n, 3) < 0.55 ? bump(t, 0.24) : 0,
    },
  };
}

// Plays one short scene per slot, at a moment that nobody can foresee. The order
// shifts with every round, so that no scene comes twice in a row.
function sceneAt(seconds, slot, scenes) {
  const n = Math.floor(seconds / slot),
    round = Math.floor(n / scenes.length);
  const { length, play } = scenes[(n + round) % scenes.length];
  const t = seconds - (n + chance(n, 4) * (1 - length / slot)) * slot;
  return t > 0 && t < length ? play(t, sideOf(n, 5)) : {};
}

// Whoever talks does not doze off or hum a tune. These pick one of two drawings, so they stay until the rest has gone.
const DRAWN = ['happyEye', 'round'];
const quieter = (scene, share) =>
  Object.fromEntries(Object.entries(scene).map(([key, value]) => [key, share && DRAWN.includes(key) ? value : value * share]));

const CALM = [
  // Closes the eyes for a breath.
  { length: 2, play: (t) => ({ blink: hold(t, 0, 2, 0.45), pitch: -3 * hold(t, 0, 2, 0.8) }) },
  {
    length: 4.5,
    play(t, side) {
      const gone = hold(t, 0.15, 4.5, 1.1);
      return { yaw: 7 * side * gone, roll: 1.5 * side * gone, gaze: 0.34 * side * hold(t, 0, 4.2, 0.5) };
    },
  },
  {
    length: 4.5,
    play(t) {
      const down = hold(t, 0.15, 4.5, 1.1);
      return { pitch: -7 * down, gazeY: -0.4 * hold(t, 0, 4.2, 0.5), blink: 0.16 * down };
    },
  },
];

const LIVELY = [
  {
    // ^ ^
    length: 1.9,
    play(t) {
      const joy = hold(t, 0, 1.9, 0.28);
      return {
        blink: joy, happyEye: 1, open: 0.5 * joy, blush: 0.35 * joy, brow: 0.2 * joy,
        pitch: 4 * joy, roll: 3.5 * joy * wave(t, 0.95),
      };
    },
  },
  { length: 1.2, play: (t) => ({ pitch: -8 * (bump(t, 0.55) + 0.8 * bump(t - 0.6, 0.55)) }) },
  {
    length: 1.1,
    play(t, side) {
      const joy = hold(t, 0, 1.1, 0.24);
      return { [side < 0 ? 'wink' : 'winkL']: joy, happyEye: 1, open: 0.24 * joy, blush: 0.2 * joy, roll: 4 * side * joy };
    },
  },
  {
    // Hums a tune with closed eyes.
    length: 4,
    play(t) {
      const tune = hold(t, 0, 4, 0.5);
      return { blink: tune, happyEye: 1, blush: 0.15 * tune, roll: 6 * tune * wave(t, 1.6), pitch: 2.5 * tune };
    },
  },
];

const SLEEPY = [
  {
    // Drops off and wakes with a start.
    length: 5.4,
    play(t) {
      const drop = smooth(t / 3.2) ** 1.6 * (1 - smooth((t - 3.2) / 0.3)),
        start = smooth((t - 3.2) / 0.25) * smooth((5.4 - t) / 1.5);
      return {
        pitch: -15 * drop + 3 * start, roll: 5 * drop, blink: 0.6 * drop - 0.34 * start,
        eyeWide: 0.4 * start, brow: 0.35 * start,
      };
    },
  },
  {
    length: 3.8,
    play(t) {
      const yawn = hold(t, 0, 3.8, 1.1);
      return { open: 0.9 * hold(t, 0.1, 3.7, 0.9), round: 1, blink: 0.6 * yawn, pitch: 9 * yawn, brow: 0.55 * yawn };
    },
  },
  {
    length: 6,
    play(t, side) {
      const lean = hold(t, 0, 6, 1.8);
      return { roll: 6.5 * side * lean, yaw: 4 * side * lean, blink: 0.45 * lean };
    },
  },
];

// Goes back to whoever is watching with every fourth look.
function curiousAim(n) {
  if ((n & 3) === 0) return [0, 1, 0];
  const side = (n & 1) === ((n >> 2) & 1) ? 1 : -1;
  return [side * (10 + 13 * chance(n, 6)), -8 + 17 * chance(n, 7), side * (4 * chance(n, 8) - 1)];
}
function livelyAim(n) {
  const side = n & 1 ? 1 : -1;
  return [side * (3 + 9 * chance(n, 6)), -3 + 8 * chance(n, 7), side * (2.5 + 5 * chance(n, 8))];
}

// Open and closed eyes are two drawings that fade into each other. Heavy lids
// hang above that range or fall through it quickly.
const droop = (lids) => (lids < 0.5 ? lids : mix(0.5, 1, smooth((lids - 0.5) / 0.25)));

// The parts of a motion are added up. `stage` tells how much of a scene is played.
const MOTIONS = {
  natural: (s) => [sway(s), { mouthForm: 0.08, blink: blinkAt(s) }],
  calm: (s, stage) => [
    sway(s, { size: 0.5, pace: 0.75, breath: 5.4 }),
    quieter(sceneAt(s, 11, CALM), stage),
    { mouthForm: 0.16, blink: blinkAt(s, { slot: 5.3, length: 0.28 }) },
  ],
  lively(s, stage) {
    const { pose } = lookAround(s, { slot: 2.7, turn: 0.6, aim: livelyAim });
    const scene = (at) => sceneAt(at, 7, LIVELY);
    // Laughing eyes are another drawing, which must not cut into a blink.
    const blink = blinkAt(s, { slot: 3.4, isBusy: (at) => !!scene(at).happyEye });
    return [
      sway(s, { size: 0.5, breath: 3 }),
      { ...pose, blink },
      quieter(scene(s), stage),
      { mouthForm: 0.35, pitch: 0.9 * wave(s, 0.9) },
    ];
  },
  curious(s) {
    const { n, rest, pose } = lookAround(s, { slot: 3.6, turn: 0.72, aim: curiousAim });
    const found = n & 3 && chance(n, 9) < 0.5 ? hold(rest, 0, 1.2, 0.25) : 0;
    return [
      sway(s, { size: 0.35 }),
      { ...pose, blink: Math.max(pose.blink, blinkAt(s, { slot: 6.1 })) },
      { eyeWide: 0.5 * found, brow: 0.4 * found, open: 0.14 * found, round: found ? 1 : 0 },
      { mouthForm: 0.08 },
    ];
  },
  sleepy(s, stage) {
    const scene = quieter(sceneAt(s, 12, SLEEPY), stage);
    const lids = 0.42 + 0.07 * wave(s, 7.3) + 0.5 * blinkAt(s, { slot: 5.2, length: 0.65 }) + (scene.blink ?? 0);
    return [
      sway(s, { size: 0.7, pace: 0.7, breath: 5.6 }),
      { ...scene, blink: droop(lids) },
      { pitch: -3, brow: 0.22 },
    ];
  },
};

export const IDLE_STYLES = [...Object.keys(MOTIONS), 'timeline'];

function addUp(layers) {
  const pose = { ...neutral };
  for (const layer of layers) for (const [key, value] of Object.entries(layer)) pose[key] += value;
  for (const [key, min, max] of [...controls, ...places]) pose[key] = clamp(pose[key], min, max);
  return pose;
}

// The last moment leads back to the first one, because few timelines end where
// they started.
const RETURN = 0.6;
function playTimeline(seconds, tracks, base) {
  const t = seconds % duration,
    back = smooth((t - duration + RETURN) / RETURN);
  const pose = sampleTracks(tracks, t, base);
  if (!back) return pose;
  const first = sampleTracks(tracks, 0, base);
  return Object.fromEntries(Object.keys(pose).map((key) => [key, mixValue(key, pose[key], first[key], back)]));
}

export function idlePose(seconds, style = 'natural', tracks, stage = 1) {
  const s = Math.max(0, seconds),
    parts = Object.hasOwn(MOTIONS, style) ? MOTIONS[style] : MOTIONS.natural;
  const pose = addUp(parts(s, stage));
  return style === 'timeline' && hasKeys(tracks) ? playTimeline(s, tracks, pose) : pose;
}

// Leads from the pose on screen into the idle motion.
const ENTER = 6;
const EYES_OPEN = 0.1;
// A scene leaves in so long (s) when the character begins to speak.
const LEAVE = 0.35;
export function createIdler() {
  let gap = null,
    before = null,
    left = 0,
    stage = 1;
  return {
    // The motion has changed, or the pose comes from somewhere else.
    cut() {
      gap = null;
    },
    step(pose, dt, seconds, style, tracks, isSpeaking = false) {
      stage = clamp(stage + (isSpeaking ? -dt : dt) / LEAVE, 0, 1);
      const target = idlePose(seconds, style, tracks, smooth(stage));
      if (gap) left *= Math.exp(-dt * ENTER);
      else {
        gap = Object.fromEntries(Object.keys(neutral).map((key) => [key, (pose[key] ?? 0) - target[key]]));
        before = pose;
        left = 1;
      }
      if (left < 1e-3) return target;
      const next = Object.fromEntries(Object.keys(neutral).map((key) => [key, target[key] + gap[key] * left]));
      // This one has no values in between. It waits until the lids are open.
      next.happyEye = left > EYES_OPEN ? Math.max(target.happyEye, target.happyEye + gap.happyEye) : target.happyEye;
      for (const key of picked) next[key] = mixValue(key, target[key], before[key] ?? 0, left);
      return next;
    },
  };
}

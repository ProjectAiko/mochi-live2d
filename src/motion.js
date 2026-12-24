import { readFaces } from './faces.js';
import { IDLE_STYLES } from './idle.js';
import { readTracks } from './keyframes.js';
import { readWind, windAt } from './wind.js';
import { ARMS, readRig } from './skeleton.js';
import { readWarps } from './warp.js';
// Simulation time is independent of the display refresh rate. Angles in the UI are degrees.
export const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
export const mix = (a, b, share) => a + (b - a) * share;
// How far a value is on its way between two limits, from 0 to 1.
export const ramp = (value, from, to) => clamp((value - from) / (to - from), 0, 1);
export const groupNames = {
  back: '後ろ髪',
  bangs: '前髪',
  sideR: '右サイド髪',
  sideL: '左サイド髪',
  ears: 'ケモ耳',
  tail: 'しっぽ',
  skirt: 'スカート',
  belt: '腰飾り・房',
  flower: '髪飾り',
  bust: '胸',
};
export const limits = [
  [0, 2],
  [0.2, 2],
  [0.2, 1.5],
  [0, 2],
];
export const neutral = {
  yaw: 0,
  pitch: 0,
  roll: 0,
  gaze: 0,
  gazeY: 0,
  blink: 0,
  wink: 0,
  winkL: 0,
  open: 0,
  round: 0,
  mouthForm: 0,
  mouthW: 0,
  mouthX: 0,
  cheekPuff: 0,
  eyeWide: 0,
  bodyX: 0,
  bodyY: 0,
  bodyZ: 0,
  happyEye: 0,
  blush: 0,
  brow: 0,
  browR: 0,
  browL: 0,
  lean: 0,
  armR: 0,
  armL: 0,
  elbowR: 0,
  elbowL: 0,
  shrugR: 0,
  shrugL: 0,
  breath: 0,
  wind: 0,
};
const smooth = (x) => {
  const t = clamp(x, 0, 1);
  return t * t * (3 - 2 * t);
};
export const DEMO_DURATION = 24;
export function performancePose(seconds) {
  const t = ((seconds % DEMO_DURATION) + DEMO_DURATION) % DEMO_DURATION;
  const wave = (a, b) =>
    t < a || t > b ? 0 : Math.sin((Math.PI * (t - a)) / (b - a)) ** 2;
  const hold = (a, b, fade = 0.5) =>
    t <= a || t >= b
      ? 0
      : smooth((t - a) / fade) * smooth((b - t) / fade);

  // Continuous living idle sway & breathing (seamless at t = 0 and 24).
  const cycle = (t % 4) / 4;
  const inhale = smooth(cycle < 0.42 ? cycle / 0.42 : (1 - cycle) / 0.58);
  const idleYaw =
    3.2 * Math.sin((Math.PI * 2 * t) / 12) +
    1.3 * Math.sin((Math.PI * 2 * t) / 6);
  const idleRoll = 1.7 * Math.sin((Math.PI * 2 * t) / 8);

  // 1) 4-8s: 9-axis head turn showcase (gaze leads slightly before the head).
  const turnR = wave(4.0, 5.8);
  const turnL = wave(5.6, 7.45);
  const turnRebound = wave(7.2, 8.1);

  // 2) 8-12s: Shy glance with blush, gentle brows & clean pout mouth.
  const shy = hold(8.35, 11.75, 0.55);

  // 3) 12-16s: Breeze & playful happy-eye wink.
  const windGust =
    1.85 * wave(12.1, 14.5) +
    1.45 * wave(13.8, 15.8) +
    0.55 * wave(16.0, 19.2);
  const winkWave = hold(13.3, 14.55, 0.24);

  // 4) 16-20s: Lively speaking rhythm with natural nods & head tilts.
  const talkYaw =
    11 * wave(16.1, 17.5) - 12 * wave(17.3, 18.8) + 8 * wave(18.6, 19.9);
  const talkPitch =
    5 * wave(16.2, 16.9) -
    4 * wave(17.0, 17.7) +
    6 * wave(17.8, 18.6) -
    3 * wave(18.7, 19.5);
  const talkOpen =
    0.56 * wave(16.15, 16.65) +
    0.78 * wave(16.68, 17.22) +
    0.45 * wave(17.28, 17.72) +
    0.85 * wave(17.85, 18.55) +
    0.68 * wave(18.65, 19.25) +
    0.52 * wave(19.3, 19.8);
  const talkRound = hold(17.88, 18.52, 0.12);

  // 5) 20-24s: Big happy-eye laugh (^ ^) then settle smoothly to neutral.
  const happy = hold(20.35, 23.15, 0.45);
  const happyNod = wave(20.2, 21.8) + 0.55 * wave(21.7, 23.3);

  // Natural blinks (including a double-blink in idle).
  const naturalBlink =
    wave(1.45, 1.72) +
    wave(1.85, 2.12) +
    wave(5.45, 5.75) +
    wave(11.6, 11.9) +
    wave(17.6, 17.88);

  const yaw = clamp(
    idleYaw +
      25 * turnR -
      26 * turnL +
      7 * turnRebound -
      14 * shy +
      8 * winkWave +
      talkYaw +
      5 * wave(20.3, 21.9) -
      4 * wave(21.8, 23.3),
    -30,
    30,
  );
  const pitch = clamp(
    2.6 * inhale +
      11 * turnR -
      10 * turnL +
      4 * turnRebound -
      9 * shy +
      5 * wave(12.2, 14.8) +
      talkPitch +
      8 * happyNod,
    -30,
    30,
  );
  const roll = clamp(
    idleRoll +
      5.5 * turnR -
      5.5 * turnL -
      6 * shy +
      5.5 * winkWave +
      0.28 * talkYaw +
      5.5 * happy * Math.sin(((t - 20.35) / 2.8) * Math.PI),
    -12,
    12,
  );

  // Eyes lead head turns slightly for lifelike responsiveness.
  const gaze = clamp(
    0.52 * wave(0.4, 1.8) -
      0.48 * wave(2.1, 3.6) +
      0.65 * wave(3.85, 5.55) -
      0.65 * wave(5.45, 7.25) +
      0.58 * shy +
      0.25 * wave(12.4, 14.4) +
      0.018 * talkYaw,
    -1,
    1,
  );

  const blink = clamp(naturalBlink + happy, 0, 1);
  const wink = clamp(winkWave, 0, 1);
  const happyEye = happy > 0.15 || winkWave > 0.15 ? 1 : 0;
  const open = clamp(
    0.22 * shy + 0.24 * winkWave + talkOpen + 0.68 * happy,
    0,
    1,
  );
  const round = clamp(
    (shy > 0.15 ? 1 : 0) + talkRound,
    0,
    1,
  );
  const blush = clamp(0.95 * shy + 0.22 * winkWave + 0.42 * happy, 0, 1);
  const brow = clamp(
    0.45 * shy + 0.25 * wave(16.5, 18.4) + 0.15 * happy,
    -1,
    1,
  );

  return {
    ...neutral,
    yaw,
    pitch,
    roll,
    gaze,
    blink,
    wink,
    open,
    round,
    happyEye,
    blush,
    brow,
    breath: clamp(inhale * 0.85 + 0.15 * happy, 0, 1),
    wind: clamp(windGust, 0, 2),
  };
}
export function mouth(p) {
  const open = smooth((p.open - 0.02) / 0.075),
    round = smooth((p.round - 0.38) / 0.24);
  return [1 - open, open * (1 - round), open * round];
}
// Hair and soft-body groups that also swing vertically when the head nods.
export const LIFT_GROUPS = ['back', 'bangs', 'sideR', 'sideL', 'bust'];
// Vertical tip lag per degree/second of pitch, before the group gain.
const NOD_INERTIA = 0.1;
// Soft limits in bind pixels. Vertical swing compresses a lock along its
// length, so it saturates early enough that the shortest (bangs) cannot fold.
const SWING_LIMIT = 95;
export const LIFT_LIMIT = 18;
// Short locks settle first. Longer locks transfer more movement through
// the preceding joint instead of driving all three joints simultaneously.
const sideLock = { frequency: 20, follow: 0.75 };
const hairProfiles = {
  bangs: { frequency: 24, follow: 0.62 },
  sideL: sideLock,
  sideR: sideLock,
  back: { frequency: 19, follow: 0.86 },
};
const skirtProfile = { follow: 0.91 };
// Anchored hair and fabric resist bending at the root. Keep the static
// tip gain near 0.84 across lengths for existing amplitude settings.
const flexibleRate = [1.48, 1.04, 0.74];
const deflection = [0.17, 0.47, 0.84];

// Tail joints track the previous joint's angle. The stored values are
// displacements, so scale by distance from the fixed base before blending.
const tailReach = [0.2, 0.52, 0.96];
const tailRate = [1.95, 1.4, 1.02];
function swingTail(chain, input, frequency, damping, dt) {
  let angle = input;
  for (let i = 0; i < chain.length; i++) {
    const target = tailReach[i] * (0.82 * angle + 0.18 * input);
    // Extra proximal damping keeps a resonant tip from amplifying each link.
    spring(chain[i], target, frequency * tailRate[i], damping + 0.09 * (2 - i), dt);
    angle = chain[i].x / tailReach[i];
  }
}

function spring(q, target, omega, drag, h) {
  q.v = (q.v + (target - q.x) * omega * omega * h) / (1 + 2 * omega * drag * h);
  q.x += h * q.v;
}

// Semi-implicit damped spring chain; each joint follows its parent.
function integrate(chain, input, stiffness, damping, h, profile) {
  let parent = 0;
  for (let n = 0; n < chain.length; n++) {
    const q = chain[n],
      omega = stiffness * (profile ? flexibleRate[n] : 1 / (1 + n * 0.16));
    const drag = profile ? damping + 0.06 * (2 - n) : damping;
    const target = profile
      ? input * deflection[n] +
        profile.follow * (parent - input * (deflection[n - 1] ?? 0))
      : 0.48 * parent + input * (0.27 + 0.15 * n);
    spring(q, target, omega, drag, h);
    parent = q.x;
  }
}
const PHYSICS_STEP = 1 / 180;
const inputs = ['yaw', 'pitch', 'roll', 'bodyX', 'bodyY', 'lean', 'breath', 'wind'];

// Each group integrates a chain of three damped joints. A fixed anchor keeps the roots at rest.
export class Dynamics {
  constructor() {
    this.reset();
  }
  reset() {
    this.clock = 0;
    this.remainder = 0;
    this.previousTick = null;
    this.turnLag = 0;
    this.nodLag = 0;
    this.last = null;
    const chain = () => Array.from({ length: 3 }, () => ({ x: 0, v: 0 }));
    this.links = Object.fromEntries(
      Object.keys(groupNames).map((k) => [k, chain()]),
    );
    this.earSpread = chain();
    this.lifts = Object.fromEntries(LIFT_GROUPS.map((k) => [k, chain()]));
  }
  step(p, groups, dt, enabled = true, windSettings) {
    if (!enabled || dt > 0.25) {
      this.reset();
      this.last = { ...p };
      return this.positions();
    }
    if (dt <= 0) return this.positions();
    const start = this.last ?? p;
    this.last = { ...p };
    this.previousTick ??= start;
    // Sample the pose at tick boundaries, even when a tick spans several frames.
    const elapsed = this.remainder + dt;
    const ticks = Math.floor(elapsed / PHYSICS_STEP + 1e-10);
    for (let i = 1; i <= ticks; i++) {
      const fraction = Math.min(1, (i * PHYSICS_STEP - this.remainder) / dt);
      const sample = {};
      for (const key of inputs) {
        const from = start[key] ?? 0;
        sample[key] = from + ((p[key] ?? 0) - from) * fraction;
      }
      this.tick(sample, this.previousTick, groups, windSettings);
      this.previousTick = sample;
    }
    this.remainder = Math.max(0, elapsed - ticks * PHYSICS_STEP);
    return this.positions();
  }
  tick(p, old, groups, windSettings) {
    const dt = PHYSICS_STEP;
    // Carry unconsumed degrees across frames. Clipping just the velocity
    // would make the impulse of an instant pose change proportional to dt.
    // A lean and a step to the side count by how far they move the head.
    this.turnLag += p.yaw - old.yaw + 1.65 * (p.roll - old.roll) +
      28 * ((p.bodyX ?? 0) - (old.bodyX ?? 0)) + 1.5 * ((p.lean ?? 0) - (old.lean ?? 0));
    this.nodLag += p.pitch - old.pitch + 24 * ((p.bodyY ?? 0) - (old.bodyY ?? 0));
    const turn = clamp(this.turnLag, -270 * dt, 270 * dt);
    const tilt = clamp(this.nodLag, -270 * dt, 270 * dt);
    this.turnLag -= turn;
    this.nodLag -= tilt;
    const speed = turn / dt;
    const nod = tilt / dt;
    const breathVel = clamp((p.breath - old.breath) / dt, -10, 10);
    this.clock += dt;
    const t = this.clock;
    const airflow = windAt(t, p.wind, windSettings);
    for (const [key, chain] of Object.entries(this.links)) {
      const [gain, stiffness, damping, wind] = groups[key];
      const tail = key === 'tail',
        ear = key === 'ears',
        bust = key === 'bust';
      const air = airflow * wind;
      if (key === 'skirt') {
        // The waistband follows the hips. The lower fabric catches the wind.
        const force = -0.35 * p.yaw - 14 * (p.bodyX ?? 0) - speed * 0.055 + air * 11;
        integrate(chain, gain * force, 14 * Math.sqrt(stiffness), damping, dt, skirtProfile);
        continue;
      }
      if (key === 'belt' || key === 'flower') {
        const tassel = key === 'belt';
        const force = tassel
          ? -0.09 * speed - 0.22 * p.yaw + air * 8
          : -0.042 * speed + 0.028 * nod - 0.25 * p.roll + air * 5;
        const frequency = (tassel ? 15 : 28) * Math.sqrt(stiffness);
        integrate(chain, gain * force, frequency, damping, dt);
        continue;
      }
      const inertia = -speed * (ear ? 0.043 : tail || bust ? 0.045 : 0.12);
      const drive = tail
        ? Math.sin(t * 2.55) * 32 - 0.65 * p.yaw - 18 * (p.bodyX ?? 0)
        : ear
          ? 1.6 * p.breath * Math.sin(t * 3.1)
          : bust
            ? 0.22 * p.roll - 0.12 * p.yaw
            : 0.65 * p.roll;
      const input = gain * (drive + inertia + air * (ear ? 4 : bust ? 4.5 : 17));
      const hair = hairProfiles[key];
      const base = hair?.frequency ?? (ear ? 29 : tail ? 9 : 16);
      const frequency = base * Math.sqrt(stiffness);
      if (tail) {
        swingTail(chain, input, frequency, damping, dt);
        continue;
      }
      // Pitch opens the ears in opposite directions, independent of yaw.
      if (ear) integrate(this.earSpread, gain * nod * 0.045, frequency, damping, dt);
      integrate(chain, input, frequency, damping, dt, hair);
      // Raising the head leaves the tips behind, below their rest place.
      const lift = this.lifts[key];
      if (lift) {
        const liftInput = bust
          ? gain * (nod * 0.09 + breathVel * 10)
          : gain * nod * NOD_INERTIA;
        integrate(lift, liftInput, frequency, damping, dt, hair);
      }
    }
  }
  positions() {
    const shape = (chains, limit) =>
      Object.fromEntries(
        Object.entries(chains).map(([k, c]) => [
          k,
          [0, ...c.map((q) => limit * Math.tanh(q.x / limit))],
        ]),
      );
    return {
      ...shape(this.links, SWING_LIMIT),
      earSpread: [0, ...this.earSpread.map((joint) => joint.x)],
      lift: shape(this.lifts, LIFT_LIMIT),
    };
  }
}
export function readSettings(doc, raw, onWarpLimit) {
  const obj = typeof raw === 'string' ? JSON.parse(raw) : raw;
  if (
    !obj ||
    !obj.layers ||
    typeof obj.layers !== 'object' ||
    Array.isArray(obj.layers) ||
    obj.format !== 'mochi-project/1' ||
    obj.id !== doc.id
  )
    throw Error('error.model');
  const groups = {},
    layers = {};
  for (const key of Object.keys(doc.groups)) {
    const rawValues = obj.groups?.[key];
    const values =
      rawValues === undefined && ['bust', 'belt', 'flower'].includes(key)
        ? [...doc.groups[key]]
        : rawValues;
    if (
      !Array.isArray(values) ||
      values.length !== 4 ||
      values.some(
        (x, i) => !Number.isFinite(x) || x < limits[i][0] || x > limits[i][1],
      )
    )
      throw Error('error.physics');
    groups[key] = values;
  }
  for (const { id } of doc.parts) {
    const layer = obj.layers?.[id];
    if (!layer) continue;
    const { x, y, visible, scale, rotation, pivotX, pivotY, opacity, locked, elbow } =
      layer;
    if (
      !Number.isFinite(x) ||
      !Number.isFinite(y) ||
      Math.max(Math.abs(x), Math.abs(y)) > 150 ||
      typeof visible !== 'boolean'
    )
      throw Error('error.layer');
    const clean = { x, y, visible };
    if (scale !== undefined) {
      if (!Number.isFinite(scale) || scale < 0.25 || scale > 2.5)
        throw Error('error.layer');
      if (scale !== 1) clean.scale = scale;
    }
    if (rotation !== undefined) {
      if (!Number.isFinite(rotation) || rotation < -180 || rotation > 180)
        throw Error('error.layer');
      if (rotation !== 0) clean.rotation = rotation;
    }
    if (pivotX !== undefined) {
      if (!Number.isFinite(pivotX) || pivotX < 0 || pivotX > 1)
        throw Error('error.layer');
      if (pivotX !== 0.5) clean.pivotX = pivotX;
    }
    if (pivotY !== undefined) {
      if (!Number.isFinite(pivotY) || pivotY < 0 || pivotY > 1)
        throw Error('error.layer');
      if (pivotY !== 0.5) clean.pivotY = pivotY;
    }
    if (opacity !== undefined) {
      if (!Number.isFinite(opacity) || opacity < 0 || opacity > 1)
        throw Error('error.layer');
      if (opacity !== 1) clean.opacity = opacity;
    }
    if (locked !== undefined) {
      if (typeof locked !== 'boolean') throw Error('error.layer');
      if (locked) clean.locked = true;
    }
    if (elbow !== undefined && ARMS.includes(id)) {
      const isInside = (value, n) => Number.isFinite(value) && value >= 0 && value <= [doc.w, doc.h][n];
      if (!Array.isArray(elbow) || elbow.length !== 2 || !elbow.every(isInside)) throw Error('error.layer');
      clean.elbow = [...elbow];
    }
    layers[id] = clean;
  }
  const out = { groups, layers };
  if (obj.keyframes !== undefined) out.keyframes = readTracks(obj.keyframes);
  if (obj.expressions !== undefined) out.expressions = readFaces(obj.expressions);
  if (IDLE_STYLES.includes(obj.idle)) out.idle = obj.idle;
  if (obj.wind !== undefined) out.wind = readWind(obj.wind);
  if (obj.layerOrder !== undefined) {
    const baseIds = doc.parts.filter((p) => !p.mask).map((p) => p.id);
    const valid = new Set(baseIds);
    if (
      !Array.isArray(obj.layerOrder) ||
      obj.layerOrder.length !== baseIds.length
    )
      throw Error('error.layer');
    const seen = new Set();
    for (const id of obj.layerOrder) {
      if (typeof id !== 'string' || !valid.has(id) || seen.has(id))
        throw Error('error.layer');
      seen.add(id);
    }
    if (obj.layerOrder.some((id, idx) => id !== baseIds[idx]))
      out.layerOrder = [...obj.layerOrder];
  }
  if (obj.rig !== undefined) out.rig = readRig(obj.rig);
  if (obj.warps != null) out.warps = readWarps(obj.warps, onWarpLimit);
  return out;
}

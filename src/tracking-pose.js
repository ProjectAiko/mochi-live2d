import { clamp, mix, ramp } from './motion.js';

const mean = (a, b) => (a + b) / 2;

// Lids that touch are still this share of the usual distance apart, and this
// score belongs to an eye that is shut. The surer of both signs counts for more.
const SHUT_LIDS = 0.15;
const SHUT_SCORE = 0.62;
const SURER = 0.65;
// Up to here an eye looks open, and from there on shut. In between are those
// who look down or are tired.
const STILL_OPEN = 0.22;
const QUITE_SHUT = 0.84;
// How many degrees the head is turned when the far eye or brow begins to follow the
// near one, and when it does nothing else.
const FAR_EYE = [20, 30];
const FAR_BROW = [8, 20];
// Eyes at rest that are open are at least this far open, and an eye that is open
// less than this share of the other one does not really open.
const LEAST_LIDS = 0.1;
const HARDLY_OPEN = 0.5;
// Lids that open wider than usual by these shares.
const WIDER = 0.22;
const WIDEST = 0.5;

// How far an eye is closed, compared with how it usually is.
function closing(face, normal, side) {
  const usual = normal['blink' + side],
    rest = normal['lid' + side],
    lids = ramp((rest - face['lid' + side]) / Math.max(LEAST_LIDS, rest), 0, 1 - SHUT_LIDS),
    score = ramp(face['blink' + side], usual, Math.max(usual + 0.2, SHUT_SCORE));
  return mix(Math.min(lids, score), Math.max(lids, score), SURER);
}

// Seen from the side, the far half of a face tells little. It follows the near one.
function followNear(face, [left, right], linked) {
  const near = face.yaw > 0 ? right : left;
  return [mix(left, near, linked), mix(right, near, linked)];
}

// An eye that never opens tells nothing. It follows the other one.
function bothEyes(face, normal) {
  const left = closing(face, normal, 'Left'),
    right = closing(face, normal, 'Right');
  if (normal.lidLeft < normal.lidRight * HARDLY_OPEN) return [right, right];
  if (normal.lidRight < normal.lidLeft * HARDLY_OPEN) return [left, left];
  return followNear(face, [left, right], ramp(Math.abs(face.yaw), ...FAR_EYE));
}

// Tells a wink from a blink of two eyes that are not equally quick.
function createWinks() {
  // Seconds. A closing that began with both eyes is a blink for a while.
  const BLINK = 0.35,
    SURE = 0.12;
  let blinking = 0,
    held = 0,
    isOpen = true;

  function isBlink(more, less, seconds) {
    if (more < 0.3) {
      isOpen = true;
      blinking = 0;
    } else if (less > 0.5 && (isOpen || more - less < more * 0.3)) {
      isOpen = false;
      blinking = BLINK;
    } else blinking = Math.max(0, blinking - seconds);
    return blinking > 0;
  }

  // How far the eyes go their own ways, and how sure it is that one winks.
  return function look(more, less, sunk, isWanted, seconds) {
    const isBoth = isBlink(more, less, seconds);
    // An eye that sinks along with its lid looks down.
    const apart = isWanted && !isBoth && more > 0.3
      ? ramp((more - less) / Math.max(more, 0.5), 0.3, 0.5) * (1 - ramp(sunk, 0.03, 0.055))
      : 0;
    held = clamp(held + (apart > 0.5 && more > 0.42 ? seconds : -seconds) / SURE, 0, 1.5);
    return { apart, wink: clamp(held - 0.5, 0, 1) };
  };
}

// The lids of both eyes. Few people can close one eye without the other one
// narrowing, so a wink shuts the one and opens the other.
function createLids() {
  const winks = createWinks();
  return function lids(face, normal, { blinkSens, wink: isWanted }, seconds) {
    const [left, right] = bothEyes(face, normal),
      more = Math.max(left, right),
      less = Math.min(left, right),
      opener = left < right ? 'Left' : 'Right',
      sunk = normal['irisY' + opener] - face['irisY' + opener];
    const { apart, wink } = winks(more, less, sunk, isWanted, seconds);
    const lid = (value) => ramp(value, STILL_OPEN / blinkSens, QUITE_SHUT / blinkSens),
      middle = mean(more, less),
      shut = mix(lid(mix(middle, more, apart)), ramp(more, 0.15, 0.5), wink),
      open = mix(lid(mix(middle, less, apart)), ramp(less, 0.55, 0.9), wink);
    return {
      // The left eye of the person is on the left of the screen, as in a mirror.
      onLeft: left < right ? open : shut,
      onRight: left < right ? shut : open,
      more, less, apart, opener,
    };
  };
}

// Where the eyes look. While they are shut they stay where they looked.
function createGaze() {
  let gaze = 0,
    gazeY = 0;
  const across = (face, normal, side) => clamp((normal['irisX' + side] - face['irisX' + side]) * 8.5, -1, 1),
    upward = (face, normal, side) => clamp((face['irisY' + side] - normal['irisY' + side]) * 11, -1, 1);
  const together = (score, iris) => clamp(clamp(score, -1, 1) * 0.65 + iris * 0.55, -1, 1);
  return function look(face, normal, { less, apart, opener }) {
    const both = [
      together((normal.lookX - face.lookX) * 2.4, mean(across(face, normal, 'Left'), across(face, normal, 'Right'))),
      together((face.lookY - normal.lookY) * 2.6, mean(upward(face, normal, 'Left'), upward(face, normal, 'Right'))),
    ];
    // A wink pulls the scores of both eyes down. The open eye itself is right.
    const single = [across, upward].map((of) => clamp(of(face, normal, opener) * 1.2, -1, 1)),
      trust = 1 - ramp(less, 0.35, 0.65);
    gaze = mix(gaze, mix(both[0], single[0], apart), trust);
    gazeY = mix(gazeY, mix(both[1], single[1], apart), trust);
    return { gaze, gazeY };
  };
}

// The far brow seems to sink as the head turns. With a camera that stands at the
// side the head is always turned, but there the normal face makes up for it.
function browsOf(face, normal) {
  const turned = Math.min(Math.abs(face.yaw), Math.abs(face.yaw - normal.yaw));
  const mood = (side) => {
    const usual = normal['frown' + side],
      raised = face['brow' + side] - normal['brow' + side],
      frown = ramp(face['frown' + side], usual, Math.max(usual + 0.25, 1));
    return clamp(raised / (raised > 0 ? 0.09 : 0.045) - frown * 1.1, -1, 1);
  };
  const [left, right] = followNear(face, ['Left', 'Right'].map(mood), ramp(turned, ...FAR_BROW)),
    brow = mean(left, right);
  return {
    brow,
    browR: clamp((left - brow) * 1.45, -1, 1),
    browL: clamp((right - brow) * 1.45, -1, 1),
  };
}

// The mouth, from the lips themselves. How the jaw scores differs too much from
// one person to the next.
function createMouth() {
  // A gap of the lips that opens the mouth all the way.
  const FULL = 0.2;
  let isOpen = false,
    isRound = false;

  function roundness(face, normal, wider) {
    const pucker = Math.max(0, face.pucker - normal.pucker * 0.5);
    return clamp(
      ramp(-wider, 0.03, 0.15) * 0.45 + ramp(-wider, 0.13, 0.22) * 0.3 +
        ramp(pucker, 0.2, 0.8) * 0.55 + ramp(face.funnel, 0.1, 0.4) * 0.3,
      0,
      1,
    );
  }

  return function mouth(face, normal, { mouthSens }) {
    const gap = Math.max(0, face.gap - normal.gap),
      // The corners give way when the jaw drops.
      wider = face.width / normal.width - 1 + gap * 0.2,
      turned = ramp(Math.hypot(face.yaw - normal.yaw, face.pitch - normal.pitch), 12, 35),
      least = (0.022 + 0.03 * turned) / mouthSens;
    isOpen = gap > (isOpen ? least * 0.6 : least);
    isRound = roundness(face, normal, wider) > (isRound ? 0.4 : 0.6);
    const wide = clamp(wider / (wider > 0 ? 0.2 : 0.15), -1, 1);
    if (!isOpen) return { open: 0, round: 0, mouthW: wide };
    // Lips that are drawn apart show the teeth rather than an open mouth.
    const spread = ramp(wider, 0.08, 0.18) * (1 - ramp(gap, 0.13, FULL)),
      open = clamp(((gap * mouthSens) / FULL) ** 0.85 * (1 - 0.35 * spread), 0.12, 1);
    // A small round mouth is an "u", a large one an "o".
    return { open, round: isRound ? 1 : 0, mouthW: isRound ? ramp(open, 0.25, 0.6) - 1 : wide };
  };
}

const smileOf = (face, normal) => Math.max(0, face.smile - normal.smile * 0.5);

// What else the mouth does, whether it is open or not.
function lipsOf(face, normal, mouthW) {
  const curve = clamp((face.curve - normal.curve) / 0.08, -1, 1),
    sulk = Math.max(0, face.sulk - normal.sulk);
  return {
    mouthForm: clamp(
      smileOf(face, normal) * 1.2 + curve * 0.5 + Math.max(0, mouthW) * 0.25 - sulk * 1.85, -1, 1,
    ),
    mouthX: clamp((face.shift - normal.shift) * 1.8, -1, 1),
  };
}

function extrasOf(face, normal, { expr }) {
  if (!expr) return { cheekPuff: 0, eyeWide: 0 };
  const usual = Math.max(LEAST_LIDS, normal.lidLeft + normal.lidRight),
    opened = (face.lidLeft + face.lidRight) / usual - 1;
  return {
    cheekPuff: clamp((face.puff - normal.puff - 0.16) * 2.2, 0, 1),
    eyeWide: Math.max(clamp((face.wide - normal.wide - 0.15) * 1.9, 0, 1), ramp(opened, WIDER, WIDEST)),
  };
}

// The head is about this many centimetres above the hips.
const TO_HIPS = 70;

// How far somebody has stepped to the side. A lean takes the head there as well,
// and the character shows that by leaning.
function stepOf(moved, leaning) {
  const leant = TO_HIPS * Math.sin((leaning * Math.PI) / 180);
  return moved * leant > 0 ? moved - clamp(leant, -Math.abs(moved), Math.abs(moved)) : moved;
}

function headOf(face, normal, { headGain, bodyGain, move, zoom, leaning = 0 }) {
  const from = (key) => face[key] - normal[key];
  return {
    yaw: clamp(-from('yaw') * 1.15 * headGain, -30, 30),
    pitch: clamp(from('pitch') * 1.25 * headGain, -30, 30),
    roll: clamp(-from('roll') * 0.7 * headGain, -12, 12),
    bodyX: move ? clamp((stepOf(-from('x'), leaning) / 14) * bodyGain, -1, 1) : 0,
    bodyY: move ? clamp((from('y') / 10) * bodyGain, -1, 1) : 0,
    bodyZ: zoom ? clamp((from('z') / 18) * bodyGain, -1, 1) : 0,
  };
}

// A warm smile, full cheeks or a shy look to the side.
function blushOf(smile, { cheekPuff, pitch, gaze }) {
  const shy = pitch < -7 && Math.abs(gaze) > 0.35 ? 0.55 : 0;
  return clamp(Math.max(0, smile - 0.32) * 1.15 + cheekPuff * 0.65 + shy, 0, 0.85);
}

/**
 * Turns the numbers of a face into the pose of the character. It remembers a
 * little, because a wink, a blink and an open mouth take more than one picture.
 *
 * @returns {(
 *   face: Record<string, number>,
 *   normal: Record<string, number>,
 *   options: Record<string, number | boolean>,
 *   seconds: number,
 * ) => Record<string, number>}
 */
export function createPoseTracker() {
  const lids = createLids(),
    look = createGaze(),
    mouth = createMouth();
  return function step(face, normal, options, seconds) {
    const eyes = lids(face, normal, options, seconds),
      blink = Math.min(eyes.onLeft, eyes.onRight),
      lips = mouth(face, normal, options),
      smile = smileOf(face, normal);
    const pose = {
      ...headOf(face, normal, options),
      ...look(face, normal, eyes),
      blink,
      wink: eyes.onLeft - blink,
      winkL: eyes.onRight - blink,
      ...browsOf(face, normal),
      ...lips,
      ...lipsOf(face, normal, lips.mouthW),
      ...extrasOf(face, normal, options),
      happyEye: smile > 0.38 && eyes.more > 0.42 ? 1 : 0,
    };
    return { ...pose, blush: options.blush ? blushOf(smile, pose) : 0 };
  };
}

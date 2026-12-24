// A preset replaces every control of the face, so nothing is left from the last.
export const EXPR_BASE = {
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
  wristR: 0,
  wristL: 0,
  signR: 0,
  signL: 0,
  shrugR: 0,
  shrugL: 0,
};

// Takes the expression away again. OBS drops null from what it passes on.
export const NO_EXPRESSION = 'none';

// Over tracking, brows or a mouth that a face leaves out go on moving.
export const EXPRESSIONS = {
  smile: { yaw: 0, pitch: 2, roll: 0, open: 0, round: 0, brow: 0 },
  happy: { yaw: 4, pitch: 6, roll: 5, blink: 1, happyEye: 1, open: 0.55, round: 0, blush: 0.35, brow: 0 },
  closed: { yaw: 0, pitch: 2, roll: 2, blink: 1, happyEye: 0, open: 0, round: 0, brow: 0 },
  wink: { yaw: 8, pitch: 4, roll: 6, wink: 1, happyEye: 1, open: 0.25, round: 0, blush: 0.2, brow: 0 },
  shy: { yaw: -12, pitch: -8, roll: -6, gaze: 0.55, blink: 0.12, open: 0.22, round: 1, blush: 1, brow: 0.45 },
  surprised: { yaw: 0, pitch: 10, roll: -3, open: 0.72, round: 1, brow: 0.35, eyeWide: 0.85 },
  genki: { yaw: -6, pitch: 8, roll: 8, open: 0.78, round: 0, blush: 0.25, brow: 0 },
  laugh: { yaw: 0, pitch: 8, roll: -5, blink: 1, happyEye: 1, open: 0.92, round: 0, blush: 0.45, brow: 0 },
  angry: { yaw: 4, pitch: -4, roll: -4, blink: 0.14, open: 0, round: 0, brow: -1, blush: 0.25 },
  sad: { yaw: -6, pitch: -10, roll: 6, blink: 0.22, open: 0.2, round: 1, brow: 0.95, blush: 0.4 },
  tsun: { yaw: 16, pitch: 4, roll: -7, gaze: -0.75, blink: 0.08, open: 0.25, round: 1, brow: -0.65, blush: 0.85 },
  sleepy: { yaw: 5, pitch: -6, roll: 9, blink: 0.65, happyEye: 0, open: 0.2, round: 1, brow: 0.35 },
};

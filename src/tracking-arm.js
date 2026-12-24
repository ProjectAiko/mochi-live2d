import { clamp, mix, ramp } from './motion.js';
import { createKeeper } from './tracking-keeper.js';

const DEGREES = 180 / Math.PI;
// A joint counts more and more between these scores. A hand that goes up while
// nobody moves is worse than one that misses a wave, so that takes more.
const SURE = [0.3, 0.6];
const SURE_RAISED = [0.6, 0.85];
// An arm that points to the camera is too short to have a direction. Most of
// those belong to somebody whose elbows hang down at about this angle, and then
// they are here. Lengths are by the width of the shoulders.
export const HANGING = 12;
const HANGING_ELBOW = [0.15, 0.7];
const UPPER_ARM = [0.15, 0.4];
const FOREARM = [0.3, 0.55];

// The arms of the character already stand off by 19 degrees.
const LEVEL = 90 - 19;
// Its elbow bends by this much. For a hand that is higher the shoulder helps, but
// not beyond this angle.
const MOST_BEND = 130;
const REACH = 70;
// The forearm turns inwards once the elbow is so many degrees off the body, as it
// is with the hands on the hips.
const OFF_THE_BODY = [10, 30];
// A hand in front of the body could be on its way up or down. Halfway up the
// forearm would point to the side, where nobody has it, so it is either raised or
// not. This is how sure it has to be to get there, and to stay.
const RAISED = 0.5;
const LOWERED = 0.25;
// Seconds until that counts. A wave passes in front of the neck, so it gets more.
const TO_RAISE = 0.05;
const TO_LOWER = 0.1;
const WAVING = 0.7;
// Seconds that the forearm takes to go all the way.
const RISE = 0.15;
const FALL = 0.4;
// While a raised hand is next to the head, the shoulder sinks this slowly. It helps
// more on one side of a wave than on the other.
const SINK = 0.8;

const smooth = (x) => x * x * (3 - 2 * x);

// From an arm that hangs down to the side: 90 is level and 180 points up. One
// that goes beyond upright counts on instead of starting from the other end.
function angleOf([out, down]) {
  const angle = Math.atan2(out, down) * DEGREES;
  return angle < -120 ? angle + 360 : angle;
}

// How far the elbow is bent, and how clear it is to which side. A forearm that
// points inwards may have come from above or from below, so both sides of that
// direction fade into each other.
function bendOf(lift, forearm) {
  const inwards = 270 + (lift - HANGING) / 2,
    angle = angleOf(forearm),
    fore = angle < inwards - 360 ? angle + 360 : angle,
    clear = ramp(Math.min(inwards - fore, fore - inwards + 360), 5, 30);
  return { fore, clear, bend: (fore - lift) * clear };
}

// Where a hand is raised and not just in front of the body: next to the shoulder
// or the head, far out at the side, and everywhere once the elbow is up.
const placeOf = (lift, [x, y]) =>
  Math.max(
    smooth(ramp(x, -0.15, 0.05)) * ramp(y, 0.5, 0.15),
    ramp(x, 0.4, 0.6),
    smooth(ramp(lift, 35, 55)),
  );

/** What is known about an arm that cannot be seen. */
export const HIDDEN = Object.freeze({ lift: null, bend: null, trust: 0, hand: null });

/**
 * The angles of one arm in a picture. What cannot be seen is null.
 *
 * @typedef {{ x: number, y: number, score: number }} Joint
 * @param {Joint} shoulder
 * @param {Joint} elbow
 * @param {Joint} wrist
 * @param {1 | -1} out the direction away from the body
 * @param {number} unit the width of the shoulders
 * @returns {{ lift: number | null, bend: number | null, trust: number, hand: number | null }}
 *   `lift` is how far the upper arm is raised to the side. `bend` turns the forearm
 *   from there, further up or, below 0, inwards, and `trust` tells how much that
 *   counts. `hand` is 1 for a hand next to the head.
 */
export function measureArm(shoulder, elbow, wrist, out, unit) {
  const [elbowSeen, handSeen] = [elbow, wrist].map(({ score }) => ramp(score, ...SURE));
  if (!elbowSeen && !handSeen) return HIDDEN;
  const from = ({ x, y }) => [((x - shoulder.x) * out) / unit, (y - shoulder.y) / unit],
    [upperArm, hand] = [elbow, wrist].map(from),
    lift = mix(HANGING, angleOf(upperArm), elbowSeen * ramp(Math.hypot(...upperArm), ...UPPER_ARM)),
    joint = upperArm.map((place, i) => mix(HANGING_ELBOW[i], place, elbowSeen)),
    forearm = hand.map((place, i) => place - joint[i]),
    length = ramp(Math.hypot(...forearm), ...FOREARM);
  if (!handSeen || !length) return { ...HIDDEN, lift };

  const { fore, clear, bend } = bendOf(lift, forearm),
    [x, y] = hand,
    raised = ramp(wrist.score, ...SURE_RAISED) * placeOf(lift, hand) * ramp(fore, 30, 70) * clear;
  return {
    lift,
    bend,
    trust: length * (bend > 0 ? raised : handSeen),
    // Where a wave goes back and forth.
    hand: handSeen * ramp(y, 0.6, 0.3) * ramp(x, 0.8, 0.4),
  };
}

/**
 * Lets an arm of the character follow one of a person.
 *
 * @returns {(seen: ReturnType<typeof measureArm>, rest: number, seconds: number) => { lift: number, bend: number }}
 *   how far the character raises its arm and bends its elbow, in degrees and without
 *   any limits, for somebody whose upper arm usually is at `rest`
 */
export function createArm() {
  const [keepLift, keepBend, keepHand] = [createKeeper(), createKeeper(), createKeeper()];
  let shown = -Infinity,
    isUp = false,
    turning = null,
    share = 0;

  // The first picture of a forearm that is up or down only starts the clock, so one
  // alone changes nothing. A slow computer may get no other for a while.
  function decide(trust, near, seconds) {
    const isTurning = isUp ? trust < LOWERED : trust > RAISED;
    turning = isTurning ? (turning === null ? 0 : turning + seconds) : null;
    if (turning > (isUp ? mix(TO_LOWER, WAVING, near) : TO_RAISE)) {
      isUp = !isUp;
      turning = null;
    }
    share = clamp(share + (isUp ? seconds / RISE : -seconds / FALL), 0, 1);
  }

  return function follow({ lift, bend, trust, hand }, rest, seconds) {
    const near = keepHand(hand, seconds);
    decide(bend > 0 ? trust : 0, near, seconds);
    // A forearm on its way down starts from where it was. The hand may have left the
    // picture, and then the model only guesses that it hangs at the side.
    const isGuess = bend > 0 && share > 0 && trust < LOWERED,
      up = rest + keepLift(lift === null ? null : lift - rest, seconds),
      turn = keepBend(isGuess ? null : bend < 0 ? bend * trust : bend, seconds),
      fore = up + turn * (turn > 0 ? share : ramp(up - rest, ...OFF_THE_BODY)),
      needed = Math.max(up, Math.min(REACH, fore - MOST_BEND)),
      sinking = SINK * near * share;
    shown = needed >= shown ? needed : mix(needed, shown, sinking && Math.exp(-seconds / sinking));
    // An elbow does not fold in to make up for a shoulder that is still too high.
    return { lift: ((shown - rest) * LEVEL) / (90 - rest), bend: Math.max(fore - shown, Math.min(0, fore - up)) };
  };
}

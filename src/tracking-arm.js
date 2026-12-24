import { mix, ramp } from './motion.js';
import { createKeeper } from './tracking-keeper.js';

const DEGREES = 180 / Math.PI;
// A joint counts more and more between these scores. A hand that goes up while
// nobody moves is worse than one that misses a wave, so that takes more.
const SURE = [0.3, 0.6];
const SURE_RAISED = [0.6, 0.85];
// A hand that is hidden below the picture also gets a place from the model, usually a
// little above the lower edge, between these shares of the height of the picture. The
// model is surer than this if one really is there.
const GUESSED = [[0.03, 0.08], [0.3, 0.2]];
const SURE_THERE = [0.85, 0.95];
// An arm that points to the camera is too short to have a direction. Most of
// those belong to somebody whose elbows hang down at about this angle, and then
// they are here. Lengths are by the width of the shoulders.
export const HANGING = 12;
const HANGING_ELBOW = [0.15, 0.7];
const UPPER_ARM = [0.15, 0.4];
const FOREARM = [0.3, 0.55];
// Whoever shows a hand to the camera holds the forearm towards it. Then the elbow hangs
// down behind the hand, although it seems to be next to it. That is so the further up
// the hand and the further down the elbow is, from the shoulder on.
const HAND_UP = [0.6, 0.3];
const ELBOW_DOWN = [0.15, 0.3];

// The arms of the character already stand off by 19 degrees.
const LEVEL = 90 - 19;
// How its forearms are painted, if nobody knows better. 0 is straight down.
const PAINTED = 35;
/** How far its elbow bends, inwards and outwards. */
export const ELBOW = [-60, 130];
// For a hand that is higher the shoulder helps, but not beyond this angle.
const REACH = 53;
// The forearm turns inwards once the elbow is so many degrees off the body, as it
// is with the hands on the hips.
const OFF_THE_BODY = [10, 30];
// A forearm that is up points no further over the head than this. In front of the neck
// it seems to turn towards the other side, and the hand stays next to the head then.
const HIGHEST = 225;
// A hand in front of the body could be on its way up or down. Halfway up the
// forearm would point to the side, where nobody has it, so it is either raised or
// not. This is how sure it has to be to get there. It stays until its forearm turns so many
// degrees inwards from the upper arm, unless that is too short to tell, or until it is this
// far below the shoulder and also less sure.
const RAISED = 0.5;
const DOWNWARDS = -20;
const LONG_ENOUGH = 0.5;
const LOWERED = 0.7;
const STILL_RAISED = 0.25;
// Seconds until that counts.
const TO_RAISE = 0.05;
const TO_LOWER = 0.1;
// A hand that is quick or passes the edge of the picture gets lost, and is back soon. So
// it gets so many more, unless it was already this far down when it was last seen, twice.
const LOST = 0.6;
const ON_ITS_WAY = [0.45, 0.2];
// One that is seen where it could be up or down may just pass there, too. If it is not
// clearly raised again after this many, it rests there, and the forearm comes down.
const UNCLEAR = 2;
// This is how clear it has to be. It takes more to get there, or a hand on the edge of that
// would go up and down for minutes.
const STILL_CLEAR = 0.35;
// Seconds that the forearm takes to go all the way.
const RISE = 0.25;
const FALL = 0.4;
// While a raised hand is next to the head, the shoulder sinks this slowly. It helps
// more on one side of a wave than on the other.
const SINK = 0.8;

const smooth = (x) => x * x * (3 - 2 * x);
const apart = ([ax, ay], [bx, by]) => Math.hypot(ax - bx, ay - by);

// From an arm that hangs down to the side: 90 is level and 180 points up. One
// that goes beyond upright counts on instead of starting from the other end.
function angleOf([out, down]) {
  const angle = Math.atan2(out, down) * DEGREES;
  return angle < -120 ? angle + 360 : angle;
}

// How far the elbow is bent, and how clear it is to which side. A forearm that
// points inwards may have come from above or from below. It bends less the closer it is to
// that, but one that is raised keeps its angle, as it only comes down when it counts as low.
function bendOf(lift, forearm) {
  const inwards = 270 + (lift - HANGING) / 2,
    angle = angleOf(forearm),
    fore = angle < inwards - 360 ? angle + 360 : angle,
    clear = ramp(Math.min(inwards - fore, fore - inwards + 360), 5, 30);
  return { fore, clear, bend: fore > lift ? Math.min(fore, HIGHEST) - lift : Math.max(ELBOW[0], fore - lift) * clear };
}

// How sure it is that a hand is raised where it seems to be, and not only a guess.
function sureOf({ score, above }) {
  const guessed = Math.min(...GUESSED.map((between) => ramp(above, ...between)));
  return ramp(score, ...SURE_RAISED.map((usual, i) => mix(usual, SURE_THERE[i], guessed)));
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
export const HIDDEN = Object.freeze({
  lift: null, bend: null, trust: 0, hand: null, isSeen: false, isLow: false, high: 0,
});

/**
 * The angles of one arm in a picture. What cannot be seen is null.
 *
 * @typedef {{ x: number, y: number, score: number, above: number }} Joint how sure the model is
 *   about it, and how far it is above the lower edge of the picture, by the height of that
 * @param {Joint} shoulder
 * @param {Joint} elbow
 * @param {Joint} wrist
 * @param {1 | -1} out the direction away from the body
 * @param {number} unit the width of the shoulders
 * @returns {{
 *   lift: number | null, bend: number | null, trust: number, hand: number | null,
 *   isSeen: boolean, isLow: boolean, high: number,
 * }} `lift` is how far the upper arm is raised to the side. `bend` turns the forearm
 *   from there, further up or, below 0, inwards, and `trust` tells how much that
 *   counts. `hand` is 1 for a hand next to the head. `isSeen` is false for one that may be
 *   somewhere else, `isLow` true for one that has come down if it was raised, and `high`
 *   is 1 for one that has not even begun to.
 */
export function measureArm(shoulder, elbow, wrist, out, unit) {
  const [elbowSeen, handSeen] = [elbow, wrist].map(({ score }) => ramp(score, ...SURE));
  if (!elbowSeen && !handSeen) return HIDDEN;
  const from = ({ x, y }) => [((x - shoulder.x) * out) / unit, (y - shoulder.y) / unit],
    [upperArm, hand] = [elbow, wrist].map(from),
    [x, y] = hand,
    short = 1 - ramp(apart(upperArm, hand), ...FOREARM),
    behind = handSeen * short * ramp(y, ...HAND_UP) * ramp(upperArm[1], ...ELBOW_DOWN),
    known = elbowSeen * (1 - behind),
    lift = mix(HANGING, angleOf(upperArm), known * ramp(Math.hypot(...upperArm), ...UPPER_ARM));
  if (!handSeen) return { ...HIDDEN, lift };

  const joint = upperArm.map((place, i) => mix(HANGING_ELBOW[i], place, known)),
    length = ramp(apart(joint, hand), ...FOREARM),
    { fore, clear, bend } = bendOf(lift, hand.map((place, i) => place - joint[i])),
    raised = length * placeOf(lift, hand) * ramp(fore, 30, 70) * clear,
    sure = sureOf(wrist),
    isSeen = sure > 0,
    isDown = (length > LONG_ENOUGH && fore - lift < DOWNWARDS) || (y > LOWERED && raised < STILL_RAISED),
    seen = { lift, isSeen, isLow: isSeen && isDown, high: ramp(y, ...ON_ITS_WAY) };
  if (!length) return { ...HIDDEN, ...seen };
  return {
    ...seen,
    bend,
    trust: bend > 0 ? sure * raised : length * handSeen,
    // Where a wave goes back and forth.
    hand: handSeen * ramp(y, 0.6, 0.3) * ramp(x, 0.8, 0.4),
  };
}

// Whether a raised hand still is, for sure. One picture of that is enough, as a slow camera
// may not get more of a quick wave.
const isClear = ({ trust, isSeen, isLow }) => isSeen && !isLow && trust > STILL_CLEAR;

/**
 * Lets an arm of the character follow one of a person, whose upper arm usually is at `rest`.
 * The forearm of the character is `painted` in some direction, and a raised one points where
 * that of the person does.
 *
 * @returns {(
 *   seen: ReturnType<typeof measureArm>, rest: number, seconds: number, painted?: number,
 * ) => { lift: number, bend: number }} how far the character raises its arm and bends its
 *   elbow, in degrees and without any limits
 */
export function createArm() {
  const [keepLift, keepBend, keepHand] = [createKeeper(), createKeeper(), createKeeper()];
  let shown = -Infinity,
    isUp = false,
    // The forearm turns the other way at 1.
    doubt = 0,
    limit = Infinity,
    // For a hand that gets lost.
    patience = 0,
    wasHigh = 0,
    // It is up at 1, straight at 0 and may turn inwards at -1.
    share = -1,
    // The last picture that counts, and how many seconds ago that was.
    last = HIDDEN,
    age = 0;

  // How many seconds of such pictures it takes.
  function limitOf({ bend, trust, isSeen, isLow }) {
    if (!isUp) return bend > 0 && trust > RAISED ? TO_RAISE : Infinity;
    if (isLow) return TO_LOWER;
    return isSeen ? Infinity : TO_LOWER + patience;
  }

  // The time between two pictures only counts as much as it does for both of them, so one
  // alone changes nothing. A slow computer may get no other for a while.
  function decide(seen, seconds) {
    if (seen.isSeen) {
      patience = LOST * Math.max(seen.high, wasHigh);
      wasHigh = seen.high;
    }
    const next = limitOf(seen),
      isResting = isUp && !isClear(seen) && age - seconds > UNCLEAR;
    doubt = next === Infinity ? 0 : doubt + seconds / Math.max(limit, next);
    limit = next;
    if (doubt >= 1 || isResting) {
      isUp = !isUp;
      doubt = 0;
      limit = Infinity;
    }
    share = isUp ? Math.min(1, Math.max(0, share) + seconds / RISE) : Math.max(-1, share - seconds / FALL);
  }

  // A raised forearm goes on pointing where it did while it is not clear where that is, or
  // whether it still is up. Only the shoulder follows then.
  function remember(seen) {
    if (!isUp || isClear(seen)) {
      last = seen;
      age = 0;
    } else if (seen.isSeen) {
      last = { ...last, lift: seen.lift, bend: last.lift + last.bend - seen.lift };
    }
  }

  return function follow(seen, rest, seconds, painted = PAINTED) {
    age += seconds;
    decide(seen, seconds);
    remember(seen);
    const { lift, bend, trust, hand } = last,
      near = keepHand(hand, seconds),
      up = rest + keepLift(lift === null ? null : lift - rest, seconds),
      // Then its forearm goes down from there, wherever the hand is by now.
      isFalling = !isUp && share > 0,
      turn = keepBend(isFalling ? null : bend < 0 ? bend * trust : bend, seconds),
      raised = Math.max(0, share),
      inwards = Math.max(0, -share) * ramp(up - rest, ...OFF_THE_BODY),
      arm = ((up - rest) * LEVEL) / (90 - rest),
      // How far the forearm turns from where it is painted.
      turned = arm + raised * Math.max(0, up + turn - painted - arm),
      needed = Math.max(arm, Math.min(REACH, turned - ELBOW[1])),
      sinking = SINK * near * raised;
    shown = needed >= shown ? needed : mix(needed, shown, sinking && Math.exp(-seconds / sinking));
    // An elbow does not fold in to make up for a shoulder that is still too high.
    return { lift: shown, bend: Math.max(0, turned - shown) + Math.min(0, turn) * inwards };
  };
}

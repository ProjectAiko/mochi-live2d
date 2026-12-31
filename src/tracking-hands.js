import { SIGNS, SIMILAR } from './hands.js';
import { clamp, mix } from './motion.js';
import { measureHand } from './tracking-hand.js';

// The joints of the body that tell whose hand it is. The left hand of the person moves the right one of the
// character, as in a mirror.
const SIDES = {
  Left: { shoulder: 11, wrist: 15, out: 1, letter: 'R' },
  Right: { shoulder: 12, wrist: 16, out: -1, letter: 'L' },
};
const TINY = 1e-4;
// The body model is sure of a wrist between these scores.
const SURE = [0.3, 0.7];
// How much further away a hand counts that is only near its shoulder, or near where it was before. Lengths
// are by the width of the shoulders.
const BY_SHOULDER = { share: 0.5, more: 0.6 };
const BY_MEMORY = 0.1;
const UNSURE = 0.5;
// Beyond this it belongs to nobody that is known.
const TOO_FAR = 1.6;
// The model often mixes up the sides, so its word only decides between places that are about as good.
const OTHER_SIDE = 0.2;

// Seconds in which a new sign takes over most of what is known. One wrong picture does not change it.
const STEADY = 0.15;
const TAKES_OVER = 0.6;
// A hand that opens or closes looks like one of the later signs on the way. They have to last for longer, and until then the hand
// makes the sign that they look like.
const LASTS = 0.9;
const firstOf = (sign) => SIGNS.indexOf(SIMILAR[SIGNS[sign - 1]] ?? SIGNS[sign - 1]) + 1;
// The palm or the back shows clearly beyond this. In between a hand is seen from its edge.
const CLEAR = 0.2;
// Seconds that a hand may be out of sight before the arm decides again.
const LOST = 0.8;
// The hand of the character follows if its forearm is turned up by so many degrees, and stops below the other
// limit. One that hangs down looks best as it is painted.
const RAISED = 40;
const LOWERED = 25;
// How far a wrist bends without looking broken.
const MOST_BENT = 30;
const PAINTED = 35;
const THUMB = SIGNS.indexOf('thumb') + 1;

const apart = (a, b) => Math.hypot(a.x - b.x, a.y - b.y);
const turnTo = (degrees) => ((((degrees + 180) % 360) + 360) % 360) - 180;

/**
 * Whose hands these are.
 * @param {(import('./tracking-hand.js').Hand & { side?: string })[]} hands
 * @param {{ x: number, y: number, visibility?: number }[]} body the 33 points of the body
 * @param {number} aspect the height of the picture by its width
 * @param {{ Left?: { x: number, y: number } | null, Right?: { x: number, y: number } | null }} before where they were
 * @returns {{ Left: object | null, Right: object | null }} each with its hand and where its wrist is
 */
export function pairHands(hands, body, aspect, before = {}) {
  const level = ({ x, y }) => ({ x, y: y * aspect }),
    joint = (id) => level(body[id]),
    unit = Math.max(TINY, apart(joint(SIDES.Left.shoulder), joint(SIDES.Right.shoulder)));
  const costOf = (hand, at, side) => {
    const { shoulder, wrist } = SIDES[side],
      sure = clamp(((body[wrist].visibility ?? 1) - SURE[0]) / (SURE[1] - SURE[0]), 0, 1),
      far = (place) => apart(at, place) / unit;
    return Math.min(
      sure ? far(joint(wrist)) + (1 - sure) * UNSURE : Infinity,
      before[side] ? far(before[side]) + BY_MEMORY : Infinity,
      far(joint(shoulder)) * BY_SHOULDER.share + BY_SHOULDER.more,
    ) + (hand.side && hand.side !== side ? OTHER_SIDE : 0);
  };
  const pairs = hands
    .flatMap((hand) => {
      const at = level(hand.points[0]);
      return Object.keys(SIDES).map((side) => ({ side, hand, at, cost: costOf(hand, at, side) }));
    })
    .filter(({ cost }) => cost < TOO_FAR)
    .sort((a, b) => a.cost - b.cost);
  return pairs.reduce(
    (found, { side, hand, at }) =>
      found[side] || Object.values(found).some((other) => other?.hand === hand) ? found : { ...found, [side]: { hand, at } },
    { Left: null, Right: null },
  );
}

const mostOf = (shares) => shares.indexOf(Math.max(...shares)) + 1;
/** The sign to show, by how much of each was seen lately. A hand may flicker between signs that are alike, which count together. */
function chooseSign(shares, shown) {
  const sums = shares.map((_, i) => shares.reduce((sum, share, k) => sum + (firstOf(k + 1) === i + 1 ? share : 0), 0)),
    first = mostOf(sums),
    best = mostOf(shares.map((share, i) => (firstOf(i + 1) === first ? share : 0)));
  if (sums[first - 1] <= TAKES_OVER) return shown;
  return best === shown || shares[best - 1] > LASTS ? best : first;
}

// What one hand shows, without the pictures in which it seems to do something else for a moment.
function createSteadyHand() {
  let signs, back, direction, flat, unseen;
  function forget() {
    signs = { shares: Array(SIGNS.length).fill(0), chosen: 0 };
    back = { share: 0.5, isShown: false };
    direction = null;
    flat = 0;
    unseen = 0;
  }
  forget();

  // The first sign after a while counts at once.
  function seeSign(given, share) {
    if (!given) return;
    const isFirst = !signs.chosen,
      sign = isFirst ? firstOf(given) : given,
      shares = signs.shares.map((value, i) => mix(value, Number(i === sign - 1), isFirst ? 1 : share));
    signs = { shares, chosen: chooseSign(shares, signs.chosen) };
  }
  function seeSide(palm, share) {
    if (Math.abs(palm) < CLEAR) return;
    const now = mix(back.share, Number(palm < 0), share);
    back = { share: now, isShown: back.isShown ? now > 1 - TAKES_OVER : now > TAKES_OVER };
  }

  return {
    get known() {
      return { sign: signs.chosen, isBack: back.isShown, direction, flat };
    },
    see(seen, seconds) {
      if (!seen) {
        unseen += seconds;
        if (unseen > LOST) forget();
        return;
      }
      unseen = 0;
      const share = 1 - Math.exp(-seconds / STEADY);
      seeSign(seen.sign, share);
      seeSide(seen.palm, share);
      ({ direction, flat } = seen);
    },
  };
}

/** Lets the hands of the character do what those of a person do. */
export function createHandTracker() {
  let steady, places, raised;
  function restart() {
    steady = { Left: createSteadyHand(), Right: createSteadyHand() };
    places = {};
    raised = {};
  }
  restart();

  function showOf(side, arm, elbow, painted) {
    const { letter } = SIDES[side],
      turned = arm + elbow;
    raised = { ...raised, [side]: turned > (raised[side] ? LOWERED : RAISED) };
    const { sign, isBack, direction, flat } = steady[side].known;
    if (!raised[side] || !sign) return { ['sign' + letter]: 0, ['wrist' + letter]: 0 };
    // A thumb that is up already leans its hand, see leanOf.
    const bend = sign === THUMB ? 0 : clamp(turnTo(direction - painted - turned), -MOST_BENT, MOST_BENT) * flat;
    return { ['sign' + letter]: isBack ? -sign : sign, ['wrist' + letter]: bend };
  }

  return {
    restart,
    /**
     * @param {(import('./tracking-hand.js').Hand & { side?: string })[]} hands in a picture
     * @param {{ x: number, y: number, visibility?: number }[] | null} body
     * @param {number} aspect the height of the picture by its width
     * @param {number} seconds since the picture before
     */
    see(hands, body, aspect, seconds) {
      const found = body ? pairHands(hands, body, aspect, places) : {};
      places = Object.fromEntries(Object.keys(SIDES).map((side) => [side, found[side]?.at ?? null]));
      for (const [side, { out }] of Object.entries(SIDES))
        steady[side].see(found[side] ? measureHand(found[side].hand, out, aspect) : null, seconds);
    },
    /**
     * @param {{ armR: number, elbowR: number, armL: number, elbowL: number }} arms of the character
     * @param {{ armR: number, armL: number }} [painted] in which directions its forearms are painted
     * @returns {{ signR: number, wristR: number, signL: number, wristL: number }} what its hands do
     */
    follow: (arms, painted) =>
      Object.assign({}, ...Object.entries(SIDES).map(([side, { letter }]) =>
        showOf(side, arms['arm' + letter], arms['elbow' + letter], painted?.['arm' + letter] ?? PAINTED))),
  };
}

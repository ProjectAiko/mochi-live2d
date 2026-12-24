import { ascending, towards } from './arm-line.js';
import { alphaIn } from './arm-picture.js';

// A wrist is where the forearm ends and the hand begins to get wide.

// The hand is looked at on lines across the forearm, so many pixels from each other, wherever its alpha is at least this high.
const STEP = 4;
const SOLID = 128;
// The palm is the widest place in this share of the hand. Fingers that are spread may be wider.
const PALM = 0.65;
// The hand may have been cut off at a slant. It begins where it is at least this share of the palm wide, and so many lines of it
// may still be too short.
const BEGUN = 0.4;
const SHORT = 2;
// So many times wider than the narrowest place in front of the palm is still the wrist.
const NARROW = 1.15;

const meanOf = (places) => [0, 1].map((n) => places.reduce((sum, place) => sum + place[n], 0) / places.length);

// The longest stretch of a line that is solid, as its middle and its width.
function stretchOf(isSolid, reach) {
  let best = { middle: 0, width: 0 },
    from = null;
  for (let s = -reach; s <= reach + 1; s++) {
    if (s <= reach && isSolid(s)) from ??= s;
    else if (from !== null) {
      if (s - from > best.width) best = { middle: (from + s) / 2, width: s - from };
      from = null;
    }
  }
  return best;
}

/**
 * Finds the wrist in the picture of a hand.
 * @param {ReturnType<import('./arm-picture.js').readPicture>} picture
 * @param {[number, number]} elbow where its forearm comes from
 * @param {[number, number] | null} [chosen] where somebody wants the wrist to be
 * @returns where the wrist is `at`, `half` of its width, and the `tip` of the fingers
 */
export function findWrist(picture, elbow, chosen = null) {
  const { samples } = picture;
  if (!samples.length) return { at: chosen ?? elbow, half: 0, tip: chosen ?? elbow };
  const [ex, ey] = elbow,
    [dx, dy] = towards(elbow, meanOf(samples)),
    ways = samples.map(([x, y]) => (x - ex) * dx + (y - ey) * dy),
    reach = Math.ceil(samples.reduce((most, [x, y]) => Math.max(most, Math.abs((x - ex) * dy - (y - ey) * dx)), 0)) + STEP,
    [first, last] = [ways.reduce((a, b) => Math.min(a, b)), ways.reduce((a, b) => Math.max(a, b))],
    alphaAt = alphaIn(picture),
    placeAt = (way, aside) => [ex + way * dx + aside * dy, ey + way * dy - aside * dx];
  const lines = Array.from({ length: Math.floor((last - first) / STEP) + 1 }, (_, n) => {
    const way = first + n * STEP;
    return { way, ...stretchOf((aside) => alphaAt(...placeAt(way, aside)) >= SOLID, reach) };
  });
  const widest = lines.filter(({ way }) => way <= first + PALM * (last - first)).reduce((a, b) => (b.width > a.width ? b : a)),
    arm = lines.filter(({ way, width }) => way <= widest.way && width >= BEGUN * widest.width),
    least = ascending(arm.map(({ width }) => width))[Math.min(SHORT, arm.length - 1)],
    { way, middle, width } = arm.findLast((line) => line.width <= NARROW * least) ?? widest;
  return { at: chosen ?? placeAt(way, middle), half: width / 2, tip: placeAt(last, 0) };
}

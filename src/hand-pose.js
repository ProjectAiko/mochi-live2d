import { towards } from './arm-line.js';
import { SIGNS } from './hands.js';
import { ramp } from './motion.js';

// Which picture of a hand can be seen. An arm turns its hand over by itself: a forearm that points further away from the body
// than it is painted shows the palm, and one that lies in front of the body shows the back of the hand. Only its direction
// decides, so that a pose always looks the same.

// These are the directions in degrees at which it turns over, compared with how the forearm is painted. In between is the hand of
// the picture.
const INWARDS = -12;
const OUTWARDS = 12;
// A forearm that points up by more than this lies over the head and shows the back of the hand again. 0 is straight down.
const OVER_HEAD = 225;
// A hand gets narrow while it turns over, down to this share, and does so within so many degrees on both sides.
const EDGE_ON = 0.35;
const TURNING = 10;

// A thumb that is up sticks out to the side of its hand. It points up if the forearm goes in this direction, or in the same one
// on the other side, where the back of the hand shows. In all others, the hand leans that way, as far as a wrist can bend.
const THUMB_UP = { thumb: 102, thumbBack: -102 };
const LEAN = 35;

/** How far a hand has turned over at a direction: whether it is past the middle, and how wide it looks. */
function turnOver(value, middle) {
  const t = ramp(value, middle - TURNING, middle + TURNING);
  return { isOver: t >= 0.5, width: Math.max(EDGE_ON, Math.abs(Math.cos(Math.PI * t))) };
}

/**
 * @param {number} sign that the hand should make, as its number in SIGNS. 0 leaves the choice to the arm.
 * @param {number} turned by how many degrees the forearm points further outwards than it is painted
 * @param {number} up its direction in degrees: 0 is down, 90 outwards and 180 up
 * @param {(id: string) => boolean} canShow whether there is a picture
 * @returns the picture as `id`, or null for the hand of the arm, and how `wide` it looks from 0 to 1
 */
export function handShown(sign, turned, up, canShow) {
  const name = SIGNS[sign - 1] ?? SIGNS[0],
    first = (...ids) => ids.find(canShow) ?? null,
    // One side of a sign is better than another hand.
    palm = sign ? first(name, name + 'Back') : first(name),
    back = sign ? first(name + 'Back', name) : first(name + 'Back'),
    rest = sign ? back : null;
  const [inwards, outwards, overHead] = [turnOver(turned, INWARDS), turnOver(turned, OUTWARDS), turnOver(up, OVER_HEAD)],
    before = inwards.isOver ? rest : back,
    below = outwards.isOver ? palm : before;
  const wide = Math.min(
    back === rest ? 1 : inwards.width,
    // The hand of the picture shows its palm as well, so it has nothing to turn over.
    rest === palm || !rest ? 1 : outwards.width,
    below === back ? 1 : overHead.width,
  );
  return { id: overHead.isOver ? back : below, wide };
}

/**
 * How many degrees a hand leans outwards because of what it shows, so that a thumb that is up points up.
 * @param {{ id: string | null, wide: number }} shown
 * @param {number} up the direction of its forearm
 */
export function leanOf({ id, wide }, up) {
  const wanted = THUMB_UP[id];
  if (!wanted) return 0;
  // Both ways are equally far if the thumb points down, so the hand is straight then.
  const off = ((((wanted - up) % 360) + 540) % 360) - 180,
    lean = Math.sign(off) * Math.min(Math.abs(off), LEAN, 180 - Math.abs(off));
  // The other side of a hand leans the other way. So it is straight for a moment while it turns over.
  return (lean * (wide - EDGE_ON)) / (1 - EDGE_ON);
}

/**
 * How a sign that is painted for one hand becomes one of the other: mirrored, with its wrist and its forearm in the right place.
 * @param {{ at: [number, number], elbow: [number, number] }} from the wrist and the elbow of the painted hand
 * @param {{ at: [number, number], elbow: [number, number] }} to the ones of the other hand
 */
export function mirrorOf(from, to) {
  const [ax, ay] = towards(from.elbow, from.at),
    [bx, by] = towards(to.elbow, to.at),
    [along, across] = [bx * ax - by * ay, bx * ay + by * ax],
    [x, y] = from.at;
  return [along, across, across, -along, to.at[0] - along * x - across * y, to.at[1] - across * x + along * y];
}

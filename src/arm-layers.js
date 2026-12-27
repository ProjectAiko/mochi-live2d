import { alphaIn, readPicture, SAMPLE, VISIBLE } from './arm-picture.js';
import { edgeOfShared, findElbow } from './elbow.js';
import { LIMBS } from './hands.js';
import { remember } from './remember.js';
import { between, layerMatrix, point, pointBefore, rad } from './skeleton.js';
import { createFrame, measureSleeve } from './sleeve.js';
import { findWrist } from './wrist.js';

// An arm may have one layer or several: the arm with the outer side of its sleeve, and whatever is in there. Where its joints are
// only shows when all of them are seen together.

// The cloth of a sleeve is wherever its alpha is at least this high.
const SOLID = 128;
// The settings can make a hand huge. Around such an arm, no more places than this are looked at, or the page would stand still.
const MOST_PLACES = 40_000;

/** The layers of an arm by their names without a side. Only the arm itself is always there. */
export function readLimbs(side, partOf, textures, makeCanvas) {
  const read = (name) => {
    const part = partOf(name + side),
      texture = part && textures[part.id];
    return texture && { name, id: part.id, part, texture, picture: readPicture(part, texture, makeCanvas) };
  };
  const others = LIMBS.filter((name) => partOf(name + side) && !partOf(name + side).missing).map(read);
  return Object.fromEntries(
    [read('arm'), ...others.filter(({ picture }) => picture.samples.length)].map((limb) => [limb.name, limb]),
  );
}

const cornersOf = ({ x, y, width, height }) => [[x, y], [x + width, y], [x, y + height], [x + width, y + height]];

// How far something reaches in both directions, and how far all of it does.
const boundsOf = (places) => [0, 1].map((n) => {
  const all = places.map((place) => place[n]);
  return [Math.min(...all), Math.max(...all)];
});
const aroundAll = (bounds) => boundsOf(bounds.flatMap(([[left, right], [top, bottom]]) => [[left, top], [right, bottom]]));

/**
 * Looks where an arm can be seen.
 * @param {ReturnType<typeof readLimbs>} limbs
 * @param {Record<string, number[]>} placed where the settings of its layers put them
 * @returns the `places` in the picture of its sleeve, every so many pixels, which is the `step`
 */
export function placesOf(limbs, placed) {
  const all = Object.values(limbs),
    { left, top: above, samples } = limbs.arm.picture;
  if (all.length === 1 && samples.length <= MOST_PLACES) return { places: samples, step: SAMPLE };
  const origin = [left, above],
    bounds = all.map(({ name, part }) => boundsOf(cornersOf(part).map((corner) => {
      const place = point(between(placed[name], placed.arm), ...corner);
      return place.map((value, n) => value - origin[n]);
    }))),
    [width, height] = aroundAll(bounds).map(([from, to]) => to - from),
    step = Math.max(SAMPLE, Math.ceil(Math.sqrt((width * height) / MOST_PLACES))),
    // The columns and the rows that a layer can reach
    reaches = bounds.map((both) => both.map(([from, to]) => [Math.floor(from / step), Math.ceil(to / step)])),
    [[first, last], [top, bottom]] = aroundAll(reaches),
    wide = last - first + 1,
    seen = new Uint8Array(wide * (bottom - top + 1));
  for (const [i, { name, picture }] of all.entries()) {
    const [a, b, c, d, e, f] = between(placed.arm, placed[name]),
      alphaAt = alphaIn(picture),
      [columns, rows] = reaches[i];
    for (let row = rows[0]; row <= rows[1]; row++)
      for (let column = columns[0]; column <= columns[1]; column++) {
        // The middle of a pixel, so that it is the same one for every layer.
        const [x, y] = [origin[0] + column * step + 0.5, origin[1] + row * step + 0.5];
        if (alphaAt(a * x + c * y + e, b * x + d * y + f) >= VISIBLE) seen[(row - top) * wide + column - first] = 1;
      }
  }
  const places = [];
  for (const [i, isSeen] of seen.entries())
    if (isSeen) places.push([origin[0] + (first + (i % wide)) * step, origin[1] + (top + Math.floor(i / wide)) * step]);
  return { places, step };
}

// An elbow is found by lengths that were measured on the template, so the arm is looked at in that size.
function findElbowOf(places, step, shoulder, chosen, size) {
  if (size === 1) return findElbow(places, step, shoulder, chosen);
  const smaller = (place) => place && place.map((value) => value / size), larger = (place) => place.map((value) => value * size),
    found = findElbow(places.map(smaller), step / size, smaller(shoulder), smaller(chosen));
  return { ...found, at: chosen ?? larger(found.at), hand: larger(found.hand), half: found.half * size };
}

// The hand with its wrist, if it has a layer.
function handOf(limb, placed, elbow, chosen) {
  if (!limb) return null;
  const from = pointBefore(placed, ...elbow),
    { at, half, tip } = findWrist(limb.picture, from, chosen);
  return {
    at, elbow: from, half: half * Math.hypot(placed[0], placed[1]), wrist: point(placed, ...at), tip: point(placed, ...tip),
  };
}

/**
 * Finds the joints of an arm wherever the settings of its layers have put them.
 * @param {ReturnType<typeof readLimbs>} limbs
 * @param {[number, number, number?]} shoulder and how large the arm is, compared with the one of the template
 * @param {number} side in which the arm is raised, -1 or 1
 * @returns a function of these settings. It returns the same object as long as they stay the same. In there, `elbow` is what
 *   findElbow has found in the picture of the arm. `at`, `wrist` and `tip` are the joints and the end of the hand on the stage at
 *   rest, and `painted` is the direction of the forearm there. `hand` has the wrist and the elbow in the picture of the hand.
 */
export function createJoints(limbs, shoulder, side) {
  const all = Object.values(limbs);
  const find = remember((placed, chosenElbow, chosenWrist) => {
    const { places, step } = placesOf(limbs, placed),
      elbow = findElbowOf(places, step, pointBefore(placed.arm, ...shoulder), chosenElbow, shoulder[2] ?? 1),
      [at, tip] = [elbow.at, elbow.hand].map((place) => point(placed.arm, ...place)),
      hand = handOf(limbs.hand, placed.hand, at, chosenWrist),
      [x, y] = hand?.wrist ?? tip;
    return {
      placed, elbow, at, hand,
      wrist: hand?.wrist ?? null,
      tip: hand?.tip ?? tip,
      painted: Math.atan2(side * (x - at[0]), y - at[1]) / rad,
      isWhole: elbow.isWhole,
    };
  });
  return (layers) => {
    const placed = Object.fromEntries(all.map(({ name, id, part }) => [name, layerMatrix(part, layers[id])])),
      chosenOf = (name, joint) => (limbs[name] ? layers[limbs[name].id]?.[joint] ?? null : null);
    return find(placed, chosenOf('arm', 'elbow'), chosenOf('hand', 'wrist'));
  };
}

// Goes from a place in a direction as long as there is some cloth.
function endOf(isCloth, [x, y], [dx, dy], most) {
  let far = 0;
  while (far < most && isCloth(x + (far + 1) * dx, y + (far + 1) * dy)) far++;
  return [x + far * dx, y + far * dy];
}

/**
 * How the sleeve of an arm lies around its forearm.
 * @returns nothing if it moves in one piece with the hand, as it cannot hang then
 */
export function sleeveOf(limbs, { placed, elbow, at, hand, isWhole }, side) {
  if (!hand || isWhole) return null;
  const frame = createFrame(at, hand.wrist, side),
    alphaAt = alphaIn(limbs.arm.picture),
    isCloth = (x, y) => alphaAt(x, y) >= SOLID,
    // The places around the forearm in the picture of the sleeve
    [origin, down, inwards] = [[0, 0], [1, 0], [0, 1]].map((place) => pointBefore(placed.arm, ...frame.placeAt(...place))),
    along = (n, s, t) => origin[n] + s * (down[n] - origin[n]) + t * (inwards[n] - origin[n]),
    isSolid = (s, t) => isCloth(along(0, s, t), along(1, s, t)),
    // Where both pieces of the arm stop to show the same cloth, on each side of the forearm
    ends = [1, -1].map((way) =>
      frame.seen(point(placed.arm, ...endOf(isCloth, elbow.at, edgeOfShared(elbow, way), frame.length)))),
    heldOn = (inner) => Math.max(0, ...ends.filter(([, inwards]) => inwards * inner > 0).map(([down]) => down));
  if (!(frame.length > 1)) return null;
  return { frame, half: hand.half, isLined: !!limbs.fore, ...measureSleeve(isSolid, frame.length, heldOn) };
}

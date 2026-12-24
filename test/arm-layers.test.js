import test from 'node:test';
import assert from 'node:assert/strict';
import { createCanvas } from '@napi-rs/canvas';
import { createJoints, placesOf, readLimbs, sleeveOf } from '../src/arm-layers.js';
import { SAMPLE } from '../src/arm-picture.js';
import { layerMatrix } from '../src/skeleton.js';
import { apart, doc, partOf, sides, textures } from './arm-stage.js';

const letters = ['R', 'L'];
const arms = Object.fromEntries(letters.map((letter) => {
  const side = sides['arm' + letter],
    limbs = readLimbs(letter, partOf, textures, createCanvas);
  return [letter, { side, limbs, jointsOf: createJoints(limbs, doc.pivots['arm' + letter], side) }];
}));
const near = (value, wanted, slack, text = '') =>
  assert.ok(Math.abs(value - wanted) <= slack, `${text} ${value} is not near ${wanted}`);

test('An arm has a sleeve with its inner side, a forearm and a hand, and does without those that are missing', () => {
  for (const letter of letters) {
    const { limbs } = arms[letter];
    assert.deepEqual(Object.keys(limbs), ['arm', 'cuff', 'fore', 'hand']);
    for (const [name, { id, picture }] of Object.entries(limbs)) {
      assert.equal(id, name + letter);
      assert.ok(picture.samples.length > 100, id);
    }
  }
  const without = readLimbs('R', (id) => ({ ...partOf(id), missing: id === 'foreR' }), textures, createCanvas);
  assert.deepEqual(Object.keys(without), ['arm', 'cuff', 'hand']);
  // A picture that nobody has painted on is as good as none, except for the arm itself.
  const empty = createCanvas(40, 40),
    blank = readLimbs('R', partOf, { ...textures, armR: empty, handR: empty }, createCanvas);
  assert.deepEqual(Object.keys(blank), ['arm', 'cuff', 'fore']);
});

test('The joints of an arm are found once, wherever its layers are and whether they can be seen', () => {
  const { jointsOf } = arms.R,
    rest = jointsOf({});
  assert.equal(jointsOf({}), rest);
  assert.equal(jointsOf({ handR: { visible: false }, armR: { visible: false, opacity: 0 }, bangs: { x: 40 } }), rest);
  assert.equal(rest.isWhole, false);
  assert.ok(rest.painted > 30 && rest.painted < 40, `the forearm is painted at ${rest.painted} degrees`);
  // The left arm is painted like the right one.
  near(arms.L.jointsOf({}).painted, rest.painted, 3);
});

test('A huge arm is not looked at as closely, or that would take seconds', () => {
  const size = 600,
    solid = createCanvas(size, size);
  solid.getContext('2d').fillRect(0, 0, size, size);
  const changed = (id) => (id === 'handR' ? { ...partOf(id), width: size, height: size } : partOf(id)),
    limbs = readLimbs('R', changed, { ...textures, handR: solid }, createCanvas),
    look = (some, layers) => placesOf(some, Object.fromEntries(
      Object.values(some).map(({ name, id, part }) => [name, layerMatrix(part, layers[id])])));
  assert.equal(look(limbs, {}).step, SAMPLE);
  // The hand is ten times as large as its arm, so there would be a million places.
  const { places, step } = look(limbs, { armR: { scale: 0.25 }, handR: { scale: 2.5 } }),
    span = (n) => places.reduce((most, place) => Math.max(most, place[n]), -Infinity) -
      places.reduce((least, place) => Math.min(least, place[n]), Infinity);
  assert.ok(places.length > 25_000 && places.length < 42_000, `${places.length} places`);
  for (const n of [0, 1]) near(span(n), 10 * size, 2 * step);
  assert.ok(places.every(([x, y]) => (x - places[0][0]) % step === 0 && (y - places[0][1]) % step === 0));
  // A single layer is as large as somebody has painted it.
  const huge = createCanvas(1500, 2100);
  huge.getContext('2d').fillRect(0, 0, 1500, 2100);
  const one = readLimbs('R', () => ({ ...partOf('armR'), width: 1500, height: 2100 }), { armR: huge }, createCanvas);
  assert.ok(look({ arm: one.arm }, {}).places.length < 42_000);
  assert.equal(look({ arm: arms.R.limbs.arm }, {}).places, arms.R.limbs.arm.picture.samples);
});

test('A hand that is moved by its settings takes its wrist along', () => {
  const { jointsOf } = arms.R,
    [rest, moved] = [{}, { handR: { x: 0, y: 30 } }].map(jointsOf);
  near(moved.wrist[0], rest.wrist[0], 4);
  near(moved.wrist[1], rest.wrist[1] + 30, 8);
  assert.ok(apart(moved.at, rest.at) < 12, 'the elbow hardly moves');
  near(jointsOf({ handR: { scale: 1.5 } }).hand.half, 1.5 * rest.hand.half, 1.5, 'the width of its wrist');
});

test('Joints that somebody has chosen stay in their pictures', () => {
  const { jointsOf } = arms.L,
    chosen = jointsOf({ armL: { elbow: [1100, 900] }, handL: { wrist: [1230, 1120] } });
  assert.ok(apart(chosen.at, [1100, 900]) < 1e-9);
  assert.ok(apart(chosen.wrist, [1230, 1120]) < 1e-9);
  const moved = jointsOf({ armL: { elbow: [1100, 900] }, handL: { wrist: [1230, 1120], x: 25, y: -10 } });
  assert.ok(apart(moved.wrist, [1255, 1110]) < 1e-9);
  assert.ok(apart(moved.hand.at, [1230, 1120]) < 1e-9);
});

test('The sleeves of Aiko are wider on the side of the body, and there is an arm in them', () => {
  for (const letter of letters) {
    const { side, limbs, jointsOf } = arms[letter],
      sleeve = sleeveOf(limbs, jointsOf({}), side);
    assert.equal(sleeve.side, 1);
    assert.equal(sleeve.isLined, true);
    assert.ok(sleeve.reach > 3 * sleeve.half, `${letter} reaches ${sleeve.reach} pixels, and the arm ${sleeve.half}`);
    near(sleeve.frame.length, apart(jointsOf({}).at, jointsOf({}).wrist), 1e-9);
    // A glow around the sleeve is no cloth.
    const glow = createCanvas(textures['arm' + letter].width, textures['arm' + letter].height).getContext('2d');
    Object.assign(glow, { shadowColor: 'rgba(255, 255, 255, 0.3)', shadowBlur: 60 });
    glow.drawImage(textures['arm' + letter], 0, 0);
    const glowing = readLimbs(letter, partOf, { ...textures, ['arm' + letter]: glow.canvas }, createCanvas);
    near(sleeveOf(glowing, jointsOf({}), side).reach, sleeve.reach, 4, 'with a glow');
  }
});

test('A sleeve only hangs on an arm with a hand of its own, and without a forearm it cannot slip', () => {
  const { side, limbs, jointsOf } = arms.R,
    { arm, cuff, hand } = limbs,
    sleeveWith = (some) => sleeveOf(some, createJoints(some, doc.pivots.armR, side)({}), side);
  assert.equal(sleeveWith({ arm }), null);
  assert.equal(sleeveWith({ arm, cuff, hand }).isLined, false);
  assert.equal(sleeveOf(limbs, { ...jointsOf({}), isWhole: true }, side), null, 'it turns in one piece');
  // The settings have put the hand on top of the elbow.
  const [x, y] = jointsOf({}).at;
  assert.equal(sleeveOf(limbs, { ...jointsOf({}), hand: { half: 20, wrist: [x, y] } }, side), null);
});

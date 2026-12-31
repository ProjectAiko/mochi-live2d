import test from 'node:test';
import assert from 'node:assert/strict';
import { SIGNS } from '../src/hands.js';
import { measureHand } from '../src/tracking-hand.js';
import { handSeen } from './fake-hand.js';

const outOf = (side) => (side === 'Left' ? 1 : -1);
const measure = (hand) => measureHand(handSeen(hand), outOf(hand.side ?? 'Left'), hand.aspect ?? 0.75);
const signOf = (hand) => SIGNS[measure(hand).sign - 1] ?? null;
// A thumb is up when the fist lies on its side.
const THUMB = { sign: 'thumb', direction: 90 };

test('The fingers show the sign, whichever hand it is and whichever side of it shows', () => {
  for (const side of ['Left', 'Right'])
    for (const isBack of [false, true])
      for (const sign of ['palm', 'fist', 'point', 'peace', 'ok', 'three', 'four', 'foxSign'])
        assert.equal(signOf({ sign, side, isBack }), sign, `${side} ${isBack}`);
});

test('A sign that the model takes for a similar one is still seen', () => {
  for (const [sign, name] of [['ok', 'Open_Palm'], ['three', 'Open_Palm'], ['four', 'Open_Palm'], ['three', 'Victory']])
    assert.equal(signOf({ sign, name }), sign);
  // The others are no such signs, whatever the fingers look like.
  assert.equal(signOf({ sign: 'point', name: 'Open_Palm' }), 'palm');
});

test('A thumb next to an open hand does not make a four', () => {
  const hand = handSeen(),
    moved = (across) => hand.world.map((point, i) => (i === 4 ? { ...point, x: -across * 0.09 } : point));
  // At the side of the index finger, whose knuckle is at 0.32.
  assert.equal(SIGNS[measureHand({ ...hand, world: moved(0.36) }, 1, 0.75).sign - 1], 'palm');
  assert.equal(SIGNS[measureHand({ ...hand, world: moved(0) }, 1, 0.75).sign - 1], 'four');
});

test('A thumb counts only if it is up', () => {
  // It is on top of a hand that points away from the body with its palm to the camera.
  assert.equal(signOf(THUMB), 'thumb');
  assert.equal(signOf({ ...THUMB, side: 'Right' }), 'thumb');
  assert.equal(signOf({ ...THUMB, direction: -90 }), 'fist', 'down');
  assert.equal(signOf({ ...THUMB, direction: 180 }), 'fist', 'to the side');
});

test('The word of the model counts if it is sure and the page knows the sign', () => {
  assert.equal(signOf({ sign: 'palm', name: 'Victory', score: 0.8 }), 'peace');
  assert.equal(signOf({ sign: 'palm', name: 'Victory', score: 0.4 }), 'palm');
  assert.equal(signOf({ sign: 'fist', name: 'Thumb_Down', score: 0.9 }), 'fist');
});

test('Fingers that are half open make no sign', () => {
  const hand = handSeen({ sign: 'point' });
  // Only the middle finger is stretched.
  const swapped = (points) => points.map((_, i) => (i >= 5 && i <= 8 ? points[i + 4] : i >= 9 && i <= 12 ? points[i - 4] : points[i]));
  assert.equal(measureHand({ ...hand, points: swapped(hand.points), world: swapped(hand.world) }, 1, 0.75).sign, 0);
});

test('The palm and the back differ by the side of the thumb, in every direction', () => {
  for (const side of ['Left', 'Right'])
    for (const direction of [0, 60, 90, 150, 180, 220]) {
      assert.ok(measure({ side, direction }).palm > 0.2, `${side} ${direction}`);
      assert.ok(measure({ side, direction, isBack: true }).palm < -0.2, `${side} ${direction}`);
    }
  // A right hand that waves is on the left of the picture, and its thumb is on the right.
  const { points } = handSeen({ side: 'Right' });
  assert.ok(points[4].x > points[20].x);
});

test('The direction counts from down to the side and up, by the shape of the picture', () => {
  for (const side of ['Left', 'Right'])
    for (const aspect of [0.75, 9 / 16])
      for (const direction of [20, 90, 150]) {
        const seen = measure({ side, direction, aspect });
        // The knuckle of the middle finger is a little on the side of the thumb.
        assert.ok(Math.abs(seen.direction - direction) < 6, `${side} ${seen.direction} ${direction}`);
        assert.equal(seen.flat, 1);
      }
});

test('A hand that points to the camera has no direction', () => {
  const hand = handSeen(),
    world = hand.world.map(({ x, y, z }) => ({ x, y: z, z: y }));
  assert.ok(measureHand({ ...hand, world }, 1, 0.75).flat < 0.01);
});

test('Something that is no whole hand is none', () => {
  const hand = handSeen();
  assert.equal(measureHand({ ...hand, points: hand.points.slice(1) }, 1, 0.75), null);
  assert.equal(measureHand({ ...hand, world: undefined }, 1, 0.75), null);
});

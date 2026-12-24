import test from 'node:test';
import assert from 'node:assert/strict';
import { measureBody } from '../src/tracking-body.js';
import { HANGING, bodySeen } from './fake-body.js';

const near = (value, wanted, slack, text = '') =>
  assert.ok(Math.abs(value - wanted) <= slack, `${text} ${value} is not near ${wanted}`);
const measured = (body) => measureBody(bodySeen(body), body?.aspect);

test('The numbers of a body are those that it was made of', () => {
  const body = measured({ lean: 8, arms: { Left: { upper: 90 }, Right: { upper: 40 } } });
  near(body.axis, 8, 1e-6, 'lean by the hips');
  near(body.tilt, 8, 1e-6, 'lean by the shoulders');
  assert.equal(body.hips, 1);
  near(body.liftLeft, 90, 1e-6, 'left arm');
  near(body.liftRight, 40, 1e-6, 'right arm');
  near(measured({ lean: -5 }).axis, -5, 1e-6);
});

test('Neither the distance nor the shape of the picture makes a difference', () => {
  const doing = { lean: 6, arms: { Left: { upper: 30, fore: 150 }, Right: { upper: 20, fore: -60 } }, shrug: { Left: 0.1 } };
  const rest = measured(doing);
  for (const place of [{ size: 0.08, x: 0.3 }, { aspect: 9 / 16 }, { aspect: 4 / 3, y: 0.5 }]) {
    const there = measured({ ...doing, ...place });
    for (const [key, value] of Object.entries(rest))
      if (!['size', 'headX', 'headY'].includes(key)) near(there[key], value, 1e-6, key);
  }
});

test('It is known where the head is and how large somebody is in the picture', () => {
  const there = measured({ size: 0.1, x: 0.3, y: 0.9, aspect: 9 / 16 });
  near(there.size, 0.1, 1e-6);
  near(there.headX, 0.3, 1e-6);
  // By the width of the picture, as everything else. The hips are at 0.9.
  near(there.headY, (0.9 * 9) / 16 - 0.1 * (1.25 + 0.62), 0.01);
});

test('A raised hand is not a raised arm, and an arm beyond upright counts on', () => {
  const lift = (upper, fore) => measured({ arms: { Left: { upper, fore } } }).liftLeft;
  near(lift(35, 175), 35, 1e-6, 'waving, with the elbow at the side');
  near(lift(50, -40), 50, 1e-6, 'on the hip');
  near(lift(185, 185), 185, 1e-6, 'beyond upright');
});

test('It is known whether a hand is up next to the head', () => {
  const hand = (upper, fore) => measured({ arms: { Left: { upper, fore } } }).handLeft;
  assert.equal(hand(20, 190), 1);
  assert.equal(hand(HANGING, HANGING), 0);
  assert.equal(hand(90, 90), 0, 'an arm that points to the side');
});

test('Joints that cannot be seen are left out', () => {
  const without = (...unseen) => measured({ arms: { Left: { upper: 80 } }, unseen });
  near(without('Left wrist').liftLeft, 80, 1e-6, 'without a hand');
  // Below the picture an elbow hangs at the side.
  near(without('Left elbow').liftLeft, HANGING, 1e-6, 'without an elbow');
  const none = without('Left wrist', 'Left elbow');
  assert.deepEqual([none.liftLeft, none.bendLeft, none.trustLeft, none.handLeft], [null, null, 0, null]);
  near(none.liftRight, HANGING, 1e-6, 'the other arm');
  // Most people sit at a desk.
  const seated = measured({ lean: 5, hasHips: false });
  assert.equal(seated.hips, 0);
  near(seated.tilt, 5, 1e-6, 'lean by the shoulders');
});

test('Shoulders come closer to the ears in a shrug, and not in a nod', () => {
  const rest = measured({}),
    shrug = measured({ shrug: { Left: 0.12, Right: 0.12 } }),
    nod = measured({ nod: 0.1 });
  for (const side of ['Left', 'Right']) {
    near(rest['neck' + side] - shrug['neck' + side], 0.12, 0.01, side);
    // A nodding head comes down a little with its ears, which the nose tells.
    assert.ok(nod['neck' + side] > rest['neck' + side], side);
  }
  const single = measured({ shrug: { Left: 0.12 } });
  assert.ok(rest.neckLeft - single.neckLeft > 2 * Math.abs(rest.neckRight - single.neckRight));
  assert.equal(measured({ unseen: ['Left ear'] }).neckLeft, null);
});

test('Without shoulders there is nobody', () => {
  assert.equal(measureBody(null), null);
  assert.equal(measureBody([]), null);
  assert.equal(measured({ unseen: ['Left shoulder'] }), null);
  assert.equal(measured({ size: 0 }), null, 'all points in one place');
});

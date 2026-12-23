import test from 'node:test';
import assert from 'node:assert/strict';
import { measureBody } from '../src/tracking-body.js';
import { createHeadBox, toWhole } from '../src/tracking-crop.js';
import { measureFace } from '../src/tracking-measure.js';
import { bodySeen } from './fake-body.js';
import { seenOf } from './fake-camera.js';

const near = (value, wanted, slack, text = '') =>
  assert.ok(Math.abs(value - wanted) <= slack, `${text} ${value} is not near ${wanted}`);
const ASPECT = 9 / 16;
const standing = (size, x = 0.5) => measureBody(bodySeen({ size, x, aspect: ASPECT }), ASPECT);

test('Only a head that is far away gets a box of its own', () => {
  const boxOf = createHeadBox();
  assert.equal(boxOf(null, ASPECT), null);
  assert.equal(boxOf(standing(0.4), ASPECT), null, 'somebody at a desk');
  const box = boxOf(standing(0.1, 0.3), ASPECT);
  near(box.size, 0.115, 1e-6);
  near(box.x + box.size / 2, 0.3, 1e-6);
  assert.equal(boxOf(null, ASPECT), null, 'nobody is there any more');
  // Next to the limit it does not change with every picture.
  const sizes = [0.4, 0.28, 0.25, 0.28, 0.4];
  assert.deepEqual(sizes.map((size) => !!boxOf(standing(size), ASPECT)), [false, false, true, true, false]);
});

test('A phone that stands upright counts by its longer side', () => {
  const tall = (size) => createHeadBox()(measureBody(bodySeen({ size, aspect: 16 / 9 }), 16 / 9), 16 / 9);
  assert.equal(tall(0.6), null);
  assert.ok(tall(0.4));
});

test('The box waits for the head to move, because the model follows a face from picture to picture', () => {
  const boxOf = createHeadBox();
  const first = boxOf(standing(0.1, 0.5), ASPECT);
  assert.equal(boxOf(standing(0.101, 0.505), ASPECT), first);
  const second = boxOf(standing(0.1, 0.53), ASPECT);
  near(second.x - first.x, 0.03, 1e-6);
  assert.notEqual(boxOf(standing(0.13, 0.53), ASPECT).size, second.size);
});

test('What is found in the box is put back to where it is in the whole picture', () => {
  const box = { x: 0.6, y: 0.1, size: 0.2 };
  const seen = { points: [{ x: 0.5, y: 0.25, z: -0.1 }], scores: { jawOpen: 0.4 } };
  const whole = toWhole(seen, box, ASPECT);
  near(whole.points[0].x, 0.7, 1e-9);
  near(whole.points[0].y, 0.15 / ASPECT, 1e-9);
  near(whole.points[0].z, -0.02, 1e-9);
  assert.equal(whole.scores, seen.scores);
  assert.equal(whole.matrix, undefined);
  assert.equal(seen.points[0].x, 0.5, 'what was found stays as it was');
});

// What the real model made of a 3D head that was close enough to be found both
// ways: the place of the box, and the matrix from it and from the whole picture.
const FOUND = [
  {
    box: { x: 0.3847, y: 0.0666, size: 0.2322 },
    close: [1, 0.007, 0.003, 0, -0.007, 0.998, 0.057, 0, -0.003, -0.057, 0.998, 0, -0.031, -0.051, -26.744, 1],
    whole: [1, 0.008, 0.004, 0, -0.009, 0.991, 0.137, 0, -0.003, -0.137, 0.991, 0, 0.082, 12.877, -62.302, 1],
  },
  {
    box: { x: 0.4987, y: 0.056, size: 0.2357 },
    close: [0.99, 0.042, 0.138, 0, -0.015, 0.981, -0.193, 0, -0.144, 0.189, 0.971, 0, -0.018, -0.013, -27.195, 1],
    whole: [0.979, 0.023, 0.202, 0, 0.005, 0.99, -0.138, 0, -0.203, 0.136, 0.97, 0, 15.031, 13.843, -61.946, 1],
  },
  {
    box: { x: 0.652, y: 0.048, size: 0.251 },
    close: [0.924, -0.022, -0.382, 0, -0.037, 0.988, -0.149, 0, 0.381, 0.152, 0.912, 0, -1.327, 0.202, -27.525, 1],
    whole: [0.966, 0.029, -0.257, 0, -0.056, 0.994, -0.097, 0, 0.253, 0.108, 0.962, 0, 29.608, 12.166, -54.091, 1],
  },
  {
    box: { x: 0.1197, y: 0.0459, size: 0.2497 },
    close: [0.998, -0.035, 0.056, 0, 0.045, 0.979, -0.199, 0, -0.048, 0.201, 0.978, 0, 0.731, -0.431, -27.749, 1],
    whole: [0.998, -0.04, -0.053, 0, 0.032, 0.988, -0.149, 0, 0.058, 0.147, 0.987, 0, -30.095, 12.947, -58.449, 1],
  },
];

test('The head points and stands about where the whole picture would have it', () => {
  for (const { box, close, whole } of FOUND) {
    const seen = { points: seenOf().points, matrix: close },
      [was, is, wanted] = [seen, toWhole(seen, box, ASPECT), { ...seen, matrix: whole }].map((s) => measureFace(s, ASPECT));
    for (const [key, slack] of [['yaw', 2], ['pitch', 2], ['x', 2], ['y', 1], ['z', 4]])
      near(is[key], wanted[key], slack, `${key} at ${box.x}:`);
    near(is.roll, was.roll, 1, 'a tilt is the same everywhere:');
    const { matrix } = toWhole(seen, box, ASPECT);
    for (const at of [0, 4, 8]) near(Math.hypot(...matrix.slice(at, at + 3)), 1, 2e-3);
    assert.equal(close[12], seen.matrix[12]);
  }
});

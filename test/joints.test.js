import test from 'node:test';
import assert from 'node:assert/strict';
import { createCanvas } from '@napi-rs/canvas';
import { findJoints, isElsewhere, readJoints } from '../src/joints.js';
import { doc, resized } from './other-character.js';

const near = (a, b, far, what) => assert.ok(Math.hypot(a[0] - b[0], a[1] - b[1]) <= far, `${what}: ${a} is not at ${b}`);
const block = (id, x, y, width, height) => {
  const canvas = createCanvas(width, height);
  canvas.getContext('2d').fillRect(0, 0, width, height);
  return { id, x, y, width, height, canvas };
};
const FACE = [block('face', 400, 300, 250, 260), block('whiteR', 440, 400, 50, 40), block('whiteL', 560, 400, 50, 40)];

test('The joints of a character are found wherever it stands and however large it is', () => {
  for (const [size, left, top] of [[1, 0, 0], [0.6, 500, 300], [0.4, 100, 40]]) {
    const { joints, at } = resized(size, left, top), { pivots } = doc, far = 14 * size + 2;
    assert.ok(Math.abs(joints.scale / size - 1) < 0.02, `scale ${joints.scale} of ${size}`);
    near([joints.middle, joints.chin], at([874, 523]), far, 'chin');
    near([joints.middle, joints.crown], at([874, 206]), far, 'crown');
    near(joints.mouth, at(pivots.mouth), far, 'mouth');
    for (const side of ['R', 'L']) {
      near(joints.eyes[side].at, at(pivots[side]), far, 'eye ' + side);
      near(joints.shoulders[side], at(pivots['arm' + side]), far, 'shoulder ' + side);
      near(joints.ears[side].at, at(pivots['ear' + side]), 2 * far, 'ear ' + side);
      assert.equal(joints.ears[side].isHuman, false);
    }
  }
});

test('Whoever was drawn over the template moves by its numbers, and somebody else does not', () => {
  assert.equal(isElsewhere(resized(1, 0, 0).joints, false), false);
  assert.equal(isElsewhere(resized(0.6, 500, 300).joints, true), true);
  const higher = resized(1, 0, -30).joints;
  assert.deepEqual([isElsewhere(higher, false), isElsewhere(higher, true)], [true, false]);
});

test('A character without arms has the shoulders of its head, and one with a single arm has a pair of them', () => {
  const bare = findJoints(FACE), { R, L } = bare.shoulders;
  assert.ok(R[0] < 440 && L[0] > 610 && R[1] === L[1] && R[1] > bare.chin);
  const { shoulders } = findJoints([...FACE, block('neck', 505, 540, 40, 80), block('armL', 640, 600, 60, 300)]);
  assert.ok(shoulders.L[0] > 640);
  assert.ok(Math.abs(shoulders.R[0] + shoulders.L[0] - 2 * 525) < 1);
});

test('Hands that are folded over the neck do not make a body as thin as a line', () => {
  const { shoulders, scale } = findJoints([...FACE, block('armR', 520, 570, 20, 300), block('armL', 522, 570, 20, 300)]);
  assert.ok(shoulders.L[0] - shoulders.R[0] > 250 * scale);
});

test('Without a face there are no joints, and without eyes they are where eyes usually are', () => {
  assert.equal(findJoints([block('body', 400, 500, 200, 300)]), null);
  const { eyes, middle, row, chin } = findJoints([FACE[0]]);
  assert.ok(eyes.R.at[0] < middle && eyes.L.at[0] > middle && row > 300 && row < chin);
});

test('An ear beside the eyes is one of a human, and one above them is not', () => {
  const { ears } = findJoints([...FACE, block('earR', 370, 400, 40, 60), block('earL', 600, 180, 60, 110)]);
  assert.deepEqual([ears.R.isHuman, ears.L.isHuman], [true, false]);
});

test('A chin above the neck is found on a face that has its neck on the same layer', () => {
  const { chin } = findJoints([block('face', 400, 300, 250, 500), ...FACE.slice(1), block('smile', 510, 480, 40, 10)]);
  assert.ok(chin > 500 && chin < 560, chin);
});

test('A body under a skirt bends where both are', () => {
  const body = block('body', 430, 560, 190, 300), { waist } = findJoints([...FACE, body, block('skirt', 400, 800, 250, 200)]);
  assert.ok(waist >= 800 && waist <= 860, waist);
});

test('Whatever is found comes back from a file, and nothing is found that would not', () => {
  for (const size of [0.12, 0.6, 1.9]) {
    const { joints } = resized(size, 20, 20);
    assert.deepEqual(readJoints(JSON.parse(JSON.stringify(joints))), joints, String(size));
  }
  const tiny = [block('face', 500, 500, 14, 14), block('whiteR', 503, 505, 2, 2), block('whiteL', 507, 505, 2, 2)];
  assert.equal(findJoints(tiny), null);
});

test('Joints come back from a file as they were, and a damaged file is refused', () => {
  const { joints } = resized(0.6, 500, 300), copy = () => structuredClone(joints);
  assert.deepEqual(readJoints(JSON.parse(JSON.stringify(joints))), joints);
  assert.equal(readJoints(undefined), null);
  assert.equal(readJoints({ ...copy(), more: 1 }).more, undefined);
  for (const damage of [
    { scale: 0 }, { scale: NaN }, { chin: 1 }, { waist: 0 }, { mouth: [1] }, { mouth: ['1', 2] }, { eyes: { R: joints.eyes.R } },
    { shoulders: { R: joints.shoulders.L, L: joints.shoulders.R } }, { ears: null }, { middle: 1e9 }, { crown: joints.row },
    { scale: 250 }, { scale: 0.02 }, { middle: 9000 }, { shoulders: { R: [-2000, 500], L: [4000, 500] } },
  ])
    assert.throws(() => readJoints({ ...copy(), ...damage }), /edit\.invalid/, JSON.stringify(damage));
  for (const raw of [7, 'x', []]) assert.throws(() => readJoints(raw), /edit\.invalid/);
});

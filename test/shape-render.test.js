import assert from 'node:assert/strict';
import test from 'node:test';
import { createCanvas } from '@napi-rs/canvas';
import { doc, render, showing, still } from './arm-stage.js';
import { neutral } from '../src/motion.js';
import { GROUPS } from '../src/shape-points.js';
import { shapedParts } from '../src/part-points.js';
import { defaults } from '../src/skeleton.js';

const [WIDTH, HEIGHT] = [doc.w / 2, doc.h / 2];
const c = createCanvas(WIDTH, HEIGHT).getContext('2d', { willReadFrequently: true });

// What the stage shows of some layers, in half the size.
function look(ids, shapes, pose = {}) {
  c.clearRect(0, 0, WIDTH, HEIGHT);
  c.save();
  c.scale(0.5, 0.5);
  render(c, { ...neutral, ...pose }, still, showing(ids), defaults, {}, null, null, shapes);
  c.restore();
  return c.getImageData(0, 0, WIDTH, HEIGHT).data;
}
// The middle of what is there.
function middleOf(data) {
  let [sum, across, down] = [0, 0, 0];
  for (let i = 3; i < data.length; i += 4) {
    if (!data[i]) continue;
    const at = (i - 3) / 4;
    sum += data[i];
    across += data[i] * (at % WIDTH);
    down += data[i] * Math.floor(at / WIDTH);
  }
  assert.ok(sum, 'Nothing is there');
  return [2 * across / sum, 2 * down / sum];
}
const pushed = (id, by) => ({ [id]: { points: [[875, 900]], links: [], keys: { always: [by] } } });
const partsOf = (id) => GROUPS[id] ?? [id];
// The iris is only seen in the white of the eye, and what is in the mouth only in the open mouth.
const pose = { mouth: 0.5 };

test('Every part that somebody can choose moves with its points', () => {
  for (const id of shapedParts(doc.parts)) {
    const before = middleOf(look(partsOf(id), {}, pose)), after = middleOf(look(partsOf(id), pushed(id, [24, -16]), pose));
    const by = after.map((value, n) => value - before[n]);
    assert.ok(Math.hypot(by[0] - 24, by[1] + 16) < 5, `${id} moves by ${by}`);
  }
});

test('Points that have not moved change nothing at all', () => {
  const all = doc.parts.map(({ id }) => id), before = look(all, undefined),
    points = Object.fromEntries(shapedParts(doc.parts).map((id) => [id, { points: [[875, 900]], links: [], keys: {} }]));

  assert.deepEqual(look(all, points), before);
});

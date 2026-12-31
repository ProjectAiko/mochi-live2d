import assert from 'node:assert/strict';
import test from 'node:test';
import { createCanvas } from '@napi-rs/canvas';
import { isSign, poseOfSign, sideOfSign } from '../src/hands.js';
import { controls, picked } from '../src/keyframes.js';
import { neutral } from '../src/motion.js';
import { shapedParts } from '../src/part-points.js';
import { POSES, shapeKeys, SLIDERS, weigher } from '../src/shape-keys.js';
import { readShapes } from '../src/shape-points.js';
import { createShaper } from '../src/shaper.js';
import { doc, partOf, render, stiff, still, textures } from './arm-stage.js';

const weightAt = (key, pose, id = 'skirt') => weigher({ ...neutral, ...pose })(key, id);

test('Every slider has a shape at each of its ends, other than those with something of their own', () => {
  assert.deepEqual(SLIDERS.map(({ control }) => control),
    controls.map(([control]) => control).filter((control) => !['yaw', 'pitch', 'wind', ...picked].includes(control)));
  for (const { control, min, max, low, high } of SLIDERS) {
    assert.equal(!!low, min < 0, control);
    assert.equal(high.value, max);
    for (const end of [low, high].filter(Boolean)) {
      assert.equal(weightAt(end.key, end.pose), 1, end.key);
      assert.ok(Math.abs(weightAt(end.key, { [control]: end.value / 2 }) - 0.5) < 1e-9, end.key);
      assert.equal(weightAt(end.key, {}), 0, end.key);
      assert.equal(weightAt(end.key, { [control]: -end.value }), 0, `${end.key} is only for its own side`);
    }
  }
});

test('The shapes of earlier files keep their names, and new ones survive a file', () => {
  for (const key of ['blink', 'open', 'leanLeft', 'leanRight', 'raiseR', 'raiseL']) assert.ok(POSES[key], key);
  assert.equal(new Set(shapeKeys()).size, shapeKeys().length);
  const skirt = { points: [[850, 1000]], links: [], keys: Object.fromEntries(shapeKeys().map((key, i) => [key, [[i + 1, 0]]])) };
  assert.deepEqual(readShapes(JSON.parse(JSON.stringify({ skirt })), ['skirt']).skirt, skirt);
});

test('The shapes of several sliders add up', () => {
  const shapes = { skirt: { points: [[850, 1000]], links: [], keys: { 'elbowR-': [[10, 0]], 'shrugL+': [[0, 6]] } } };
  assert.deepEqual(createShaper(shapes, { ...neutral, elbowR: -70, shrugL: 1 }).movesOf('skirt'), [[5, 6]]);
});

test('Every part of the character changes on the stage', () => {
  const SIZE = 1 / 4, c = createCanvas(doc.w * SIZE, doc.h * SIZE).getContext('2d'), parts = shapedParts(doc.parts);
  c.scale(SIZE, SIZE);
  const look = (pose, shapes) => {
    c.clearRect(0, 0, doc.w, doc.h);
    render(c, pose, still, {}, stiff, {}, null, null, shapes);
    return c.getImageData(0, 0, c.canvas.width, c.canvas.height).data;
  };
  assert.ok(parts.length > 30, `${parts.length}`);
  assert.ok(Object.keys(textures).length >= parts.length);
  for (const id of parts) {
    const pose = { ...neutral, ...(isSign(id) ? poseOfSign(id, sideOfSign(partOf(id), doc.w)) : {}), breath: 1 },
      shapes = { [id]: { points: [[875, 900]], links: [], keys: { 'breath+': [[30, 20]] } } },
      [before, after] = [look(pose, {}), look(pose, shapes)];
    assert.ok(before.some((value, i) => Math.abs(value - after[i]) > 20), id);
  }
});

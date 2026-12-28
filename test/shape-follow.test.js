import assert from 'node:assert/strict';
import test from 'node:test';
import { followLayers } from '../src/shape-follow.js';
import { readShapes } from '../src/shape-points.js';
import { layerMatrix, point } from '../src/skeleton.js';

const part = (id, x, y, width = 100, height = 80) => ({ id, x, y, width, height });
const EYE = ['browR', 'whiteR', 'irisR', 'glintR', 'lowerR', 'upperR', 'shutR'];
const PARTS = [part('face', 700, 300), part('blush', 720, 340, 60, 20), part('skirt', 600, 900),
  ...EYE.map((id) => part(id, 710, 310, 30, 20)), part('smile', 740, 360, 20, 10),
  { ...part('round', 740, 360, 20, 10), missing: true }];
const shape = Object.freeze({
  points: [[705, 305], [790, 370], [750, 340]], links: [[0, 1]], keys: { always: [[10, 0], [0, 0], [0, -4]] },
});
const all = Object.freeze({ face: shape, eyeR: shape, mouth: shape, skirt: shape });
const moved = (by, ids) => Object.fromEntries(ids.map((id) => [id, { x: by[0], y: by[1], visible: true }]));
const shifted = ([dx, dy]) => shape.points.map(([x, y]) => [x + dx, y + dy]);
const near = (a, b, far = 0.01) =>
  a.flat().forEach((value, i) => assert.ok(Math.abs(value - b.flat()[i]) < far, `${a} is not ${b}`));

test('The points of a face go wherever its layer goes', () => {
  const after = followLayers(all, PARTS, {}, moved([12, -7], ['face']));

  assert.deepEqual(after.face, { ...shape, points: shifted([12, -7]) });
  assert.deepEqual([after.eyeR, after.mouth, after.skirt], [shape, shape, shape]);
  assert.deepEqual(followLayers(after, PARTS, moved([12, -7], ['face']), {}), all);
});

test('They also turn and grow with it, and so do their moves', () => {
  const settings = { face: { x: 5, y: 0, scale: 0.5, rotation: 90, pivotX: 0, pivotY: 1 } },
    { face } = followLayers(all, PARTS, {}, settings);

  near(face.points, shape.points.map((place) => point(layerMatrix(PARTS[0], settings.face), ...place)));
  near(face.keys.always, [[0, 5], [0, 0], [2, 0]]);
  assert.deepEqual(face.links, shape.links);
});

test('Nothing is lost when a layer turns little by little and comes back', () => {
  const steps = [...Array.from({ length: 180 }, (_, i) => i + 1), ...Array.from({ length: 180 }, (_, i) => 179 - i)];
  let [shapes, before] = [all, {}];
  for (const rotation of steps) {
    const after = { face: { x: 0, y: 0, scale: 0.25 + (rotation / 180) * 0.75, rotation } };
    shapes = followLayers(shapes, PARTS, before, after);
    before = after;
  }

  near(followLayers(shapes, PARTS, before, {}).face.points, shape.points, 0.2);
});

test('The points of an eye come along once most of its layers have moved', () => {
  let [shapes, before] = [all, {}];
  const firstAfter = EYE.map((_, i) => {
    const after = moved([9, 4], EYE.slice(0, i + 1));
    shapes = followLayers(shapes, PARTS, before, after);
    before = after;
    return shapes.eyeR.points[0];
  });

  assert.deepEqual(firstAfter, [...Array(3).fill([705, 305]), ...Array(4).fill([714, 309])]);
  assert.deepEqual(shapes.eyeR.keys, shape.keys);
});

test('A layer that a character does without has no say', () => {
  assert.deepEqual(followLayers(all, PARTS, {}, moved([3, 3], ['smile'])).mouth.points, shifted([3, 3]));
  assert.equal(followLayers(all, PARTS, {}, moved([3, 3], ['round'])), all);
});

test('Everything stays the same object as long as no such layer moves', () => {
  assert.equal(followLayers(all, PARTS, {}, moved([3, 3], ['skirt', 'blush'])), all);
  assert.equal(followLayers(all, PARTS, moved([3, 3], ['face']), { face: { x: 3, y: 3, visible: false } }), all);
});

test('A file can keep the points of a layer that has become small', () => {
  const close = { ...shape, points: [[705, 305], [709, 305], [705, 309]], links: [] },
    small = followLayers({ face: close }, PARTS, { face: { x: 0, y: 0, scale: 2.5 } }, { face: { x: 0, y: 0, scale: 0.25 } });

  assert.deepEqual(readShapes(JSON.parse(JSON.stringify(small)), ['face']), small);
});

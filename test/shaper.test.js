import assert from 'node:assert/strict';
import test from 'node:test';
import { deform, grid } from '../src/mesh.js';
import { neutral } from '../src/motion.js';
import { createShaper, onPicture, onStage, stretched, unstretched } from '../src/shaper.js';

const MESH = grid({ xs: [0, 50, 100], ys: [0, 50, 100] });
const shapes = (points, keys) => ({ skirt: { points, links: [], keys } });
const near = (actual, expected, message) =>
  actual.forEach((value, i) => assert.ok(Math.abs(value - expected[i]) < 1e-6, `${message ?? ''} ${actual} is not ${expected}`));
// Where a mesh shows a place of its picture.
const placeOf = ({ uv, vertices }, place) => vertices[uv.findIndex(([x, y]) => Math.hypot(x - place[0], y - place[1]) < 1e-9)];

test('A mesh stays as it is as long as nothing has moved', () => {
  const mesh = deform(MESH, (x, y) => [x + 7, y]);

  for (const shaper of [createShaper(undefined, neutral), createShaper({}, { ...neutral, yaw: 9, pitch: 9 }), createShaper(shapes([[0, 0]], {}), neutral)]) {
    assert.equal(shaper.shape('skirt', mesh), mesh);
    assert.equal(shaper.isSoft('skirt'), false);
    assert.equal(shaper.at('skirt', [1, 1]), null);
  }
});

test('One point moves all of a part, and only that part', () => {
  const mesh = deform(MESH, (x, y) => [x, y]), shaper = createShaper(shapes([[50, 50]], { always: [[10, -5]] }), neutral);

  near(placeOf(shaper.shape('skirt', mesh), [100, 0]), [110, -5]);
  assert.equal(shaper.shape('tail', mesh), mesh);
  near(shaper.at('skirt', [3, 3]), [10, -5]);
});

test('Between points, a finer mesh bends smoothly', () => {
  const mesh = deform(MESH, (x, y) => [x, y]),
    shaped = createShaper(shapes([[0, 0], [100, 0], [0, 100], [100, 100]], { always: [[20, 0], [0, 0], [20, 0], [0, 0]] }), neutral)
      .shape('skirt', mesh);

  assert.ok(shaped.uv.length > mesh.uv.length);
  for (const [x, dx] of [[0, 20], [25, 15], [50, 10], [100, 0]]) near(placeOf(shaped, [x, 50]), [x + dx, 50]);
});

test('A part that has turned takes its shape along', () => {
  const turned = deform(MESH, (x, y) => [-2 * y, 2 * x]),
    shaped = createShaper(shapes([[50, 50]], { always: [[10, 0]] }), neutral).shape('skirt', turned);

  near(placeOf(shaped, [50, 50]), [-100, 120]);
});

test('The shape of a direction comes with the head', () => {
  const mesh = deform(MESH, (x, y) => [x, y]), keys = { always: [[4, 0]], right: [[10, 0]] },
    at = (yaw) => placeOf(createShaper(shapes([[50, 50]], keys), { ...neutral, yaw }).shape('skirt', mesh), [50, 50])[0] - 50;

  assert.equal(at(0), 4);
  assert.ok(at(8) > 4 && at(8) < 14, String(at(8)));
  assert.ok(Math.abs(at(30) - 14) < 1e-6, String(at(30)));
});

test('A pose brings its own shape, the more the closer the character is to it', () => {
  const mesh = deform(MESH, (x, y) => [x, y]), at = (key, pose, id = 'skirt') => {
    const all = { [id]: { points: [[50, 50]], links: [], keys: { always: [[1, 0]], [key]: [[10, 0]] } } };
    return placeOf(createShaper(all, { ...neutral, ...pose }).shape(id, mesh), [50, 50])[0] - 51;
  };

  for (const [key, pose] of [['open', { open: 0.5 }], ['leanLeft', { lean: -5 }], ['leanRight', { lean: 5 }],
    ['raiseR', { armR: 45 }], ['raiseL', { armL: 45 }], ['blink', { blink: 0.5 }]]) {
    assert.ok(Math.abs(at(key, pose) - 5) < 1e-6, `${key} ${at(key, pose)}`);
    assert.equal(at(key, {}), 0, key);
  }
  assert.equal(at('raiseR', { armR: -10 }), 0);
  assert.equal(at('leanLeft', { lean: 10 }), 0);
  assert.equal(at('blink', { blink: 0.8, wink: 0.8 }, 'eyeR'), 10);
  assert.equal(at('blink', { wink: 1 }, 'eyeR'), 10);
  assert.equal(at('blink', { wink: 1 }, 'eyeL'), 0);
  assert.equal(at('blink', { winkL: 1 }, 'eyeL'), 10);
  assert.equal(at('blink', { wink: 1 }, 'bangs'), 0);
});

test('The shadow of the fringe has the shape of the fringe', () => {
  const mesh = deform(MESH, (x, y) => [x, y]),
    shaper = createShaper({ bangs: { points: [[50, 50]], links: [], keys: { always: [[0, 9]] } } }, neutral);

  near(placeOf(shaper.shape('shadow', mesh), [50, 50]), [50, 59]);
  assert.equal(shaper.isSoft('shadow'), true);
});

test('The stage shows a point where the picture has it, and the other way round', () => {
  const mesh = deform(MESH, (x, y) => [300 + 2 * x, 100 + y]), shaper = createShaper({}, neutral, 'skirt');
  shaper.shape('skirt', mesh);
  const [{ at, stretch }] = onStage(shaper.shown.skirt, [[30, 70]]);

  near(at, [360, 170]);
  near(onPicture(shaper.shown.skirt, [360, 170]), [30, 70]);
  near(stretched(stretch, [5, 5]), [10, 5]);
  near(unstretched(stretch, [10, 5]), [5, 5]);
  near(onPicture(shaper.shown.skirt, [900, 170]), [300, 70], 'Beyond the picture');
});

test('A mesh that nobody sees does not get the handles', () => {
  const shaper = createShaper({}, neutral, 'skirt');
  shaper.shape('skirt', deform(MESH, (x, y) => [x, y]), false);

  assert.equal(shaper.shown.skirt, undefined);
});

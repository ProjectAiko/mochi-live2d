import test from 'node:test';
import assert from 'node:assert/strict';
import { createSight } from '../src/tracking-sight.js';
import { bodySeen } from './fake-body.js';

const LEFT_WRIST = 15,
  NOSE = 0;
const near = (value, wanted, slack, text = '') =>
  assert.ok(Math.abs(value - wanted) <= slack, `${text} ${value} is not near ${wanted}`);

// The model as it is: every picture changes its scores by a tenth, and a picture
// without a body lets it forget them. `see` takes how sure it really is.
function openModel() {
  const sight = createSight();
  let smoothed = null;
  return function see(sure) {
    if (sure === null) return sight((smoothed = null));
    smoothed = smoothed === null ? sure : smoothed + (sure - smoothed) * 0.1;
    return sight(bodySeen().map((point) => ({ ...point, visibility: smoothed })));
  };
}
const repeat = (count, look) => Array.from({ length: count }, look).at(-1);

test('A hand counts as soon as it comes into the picture, and no longer than it is there', () => {
  const see = openModel(),
    scoreOf = (points) => points[LEFT_WRIST].visibility;
  near(scoreOf(repeat(20, () => see(0.1))), 0.1, 1e-6);
  assert.ok(scoreOf(repeat(2, () => see(1))) > 0.85, 'two pictures are enough');
  assert.ok(scoreOf(repeat(2, () => see(0.1))) < 0.25, 'and two are to let go of it');
});

test('One picture alone does not change everything', () => {
  const see = openModel();
  repeat(20, () => see(0.1));
  assert.ok(see(1)[LEFT_WRIST].visibility < 0.8);
  repeat(20, () => see(1));
  assert.ok(see(0.1)[LEFT_WRIST].visibility > 0.3);
});

test('Whatever does not come and go keeps the score of the model', () => {
  const see = openModel();
  repeat(20, () => see(1));
  near(see(0)[NOSE].visibility, 0.9, 1e-6);
});

test('After a picture without a body the model starts again, and so does this', () => {
  const see = openModel();
  repeat(20, () => see(1));
  assert.equal(see(null), null);
  near(see(0.2)[LEFT_WRIST].visibility, 0.2, 1e-6);
});

test('Scores stay between nothing and all, and the points stay where they are', () => {
  const sight = createSight(),
    points = (visibility) => bodySeen().map((point) => ({ ...point, visibility }));
  for (const visibility of [0, 1, 0, 0.5, 1]) {
    const given = points(visibility),
      seen = sight(given);
    assert.ok(seen.every((point) => point.visibility >= 0 && point.visibility <= 1));
    assert.deepEqual(seen.map(({ x, y }) => [x, y]), given.map(({ x, y }) => [x, y]));
    assert.ok(given.every((point) => point.visibility === visibility), 'what was given is not changed');
  }
});

test('Points without a score are there, and anything but a body is passed on', () => {
  const sight = createSight();
  const seen = sight(bodySeen().map(({ x, y }) => ({ x, y })));
  assert.equal(seen[LEFT_WRIST].visibility, 1);
  assert.equal(sight(undefined), undefined);
  assert.deepEqual(sight([]), []);
});

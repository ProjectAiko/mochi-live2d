import assert from 'node:assert/strict';
import test from 'node:test';
import { ALWAYS } from '../src/shape-keys.js';
import {
  addPoint, dragPoint, EMPTY, followPictures, MOST_POINTS, movesAt, placePoint, readShapes, removePoint, resetKey, scatter,
  spreadAnew, toggleLink,
} from '../src/shape-points.js';

const SQUARE = { points: [[0, 0], [100, 0], [100, 100], [0, 100]], links: [], keys: {} };
const pull = (shape, index, by, reach, key = ALWAYS) => dragPoint(shape, key, index, movesAt(shape, key), by, reach);
const freeze = (value) => {
  if (value && typeof value === 'object') Object.values(Object.freeze(value)).forEach(freeze);
  return value;
};
freeze(SQUARE);

test('A dragged point moves alone, or takes those that are close along', () => {
  assert.deepEqual(pull(SQUARE, 0, [10, 20]).keys, { always: [[10, 20], [0, 0], [0, 0], [0, 0]] });

  const { always } = pull(SQUARE, 0, [10, 20], 120).keys;
  assert.deepEqual(always[0], [10, 20]);
  assert.ok(always[1][0] > 0 && always[1][0] < 5);
  assert.deepEqual(always[2], [0, 0]);
});

test('Every direction has moves of its own, and a key without any is left out', () => {
  const both = pull(pull(SQUARE, 0, [10, 0]), 1, [0, 7], 0, 'left');

  assert.deepEqual(Object.keys(both.keys), ['always', 'left']);
  assert.deepEqual(resetKey(both, 'left').keys, pull(SQUARE, 0, [10, 0]).keys);
  assert.deepEqual(pull(both, 0, [-10, 0]).keys, { left: both.keys.left });
});

test('Another point does not change the shape', () => {
  const bent = freeze(pull(SQUARE, 0, [40, 0])), more = addPoint(bent, [50, 0]);

  assert.deepEqual(more.keys.always, [...bent.keys.always, [20, 0]]);
  assert.equal(addPoint(bent, [101, 1]), bent, 'There is one already');
});

test('No point goes where a file could not have one', () => {
  for (const place of [[-2600, 0], [0, 9000], [NaN, 0]]) {
    assert.equal(addPoint(SQUARE, place), SQUARE);
    assert.equal(placePoint(SQUARE, 1, place), SQUARE);
  }
  const far = addPoint(SQUARE, [-2399, 4799]);
  assert.deepEqual(readShapes({ skirt: far }, ['skirt']).skirt, far);
});

test('Points go along with a picture that is somewhere else in a new file', () => {
  const part = (id, x, y, width = 100) => ({ id, x, y, width, height: 100 }), layers = { skirt: { x: 7, y: -3 }, face: { x: 5, y: 0 } },
    shapes = freeze({ skirt: SQUARE, face: SQUARE, mouth: SQUARE, tail: SQUARE }), ids = ['skirt', 'face', 'mouth'];
  const first = (after) => Object.fromEntries(Object.entries(followPictures(shapes, ids,
    [part('skirt', 0, 0), part('face', 0, 0), part('tail', 0, 0)], after, layers)).map(([id, { points }]) => [id, points[0]]));

  assert.deepEqual(first([part('skirt', 27, -3), part('face', 5, 0), part('tail', 50, 0)]),
    { skirt: [27, -3], face: [0, 0], mouth: [0, 0], tail: [0, 0] });
  assert.deepEqual(first([part('skirt', -40, 0, 300), part('face', 9, 0)]),
    { skirt: [7, -3], face: [4, 0], mouth: [0, 0], tail: [0, 0] });
});

test('A point that goes somewhere else moves as that place did', () => {
  const bent = freeze(addPoint(pull(SQUARE, 0, [40, 0]), [50, 0])), placed = placePoint(bent, 4, [75, 0]);

  assert.deepEqual(placed.points[4], [75, 0]);
  assert.deepEqual(placed.keys.always[4], [10, 0]);
  assert.equal(placePoint(bent, 4, [99, 0]), bent);
});

test('Without a point, its lines are gone and the others stay', () => {
  const linked = freeze(toggleLink(pull(addPoint(SQUARE, [30, 60]), 2, [5, 5]), 2, 3)), left = removePoint(linked, 0);

  assert.deepEqual(left.links, [[1, 2]]);
  assert.deepEqual(left.points, linked.points.slice(1));
  assert.deepEqual(left.keys.always, linked.keys.always.slice(1));
  assert.deepEqual(removePoint(linked, 3).links, []);
});

test('Two points are connected and let go of again, unless something is in the way', () => {
  const linked = freeze(toggleLink(SQUARE, 0, 2));

  assert.deepEqual(linked.links, [[0, 2]]);
  assert.deepEqual(toggleLink(linked, 2, 0).links, []);
  assert.equal(toggleLink(linked, 1, 3), linked);
});

test('A part keeps its shape with other points', () => {
  const bent = freeze(pull(SQUARE, 0, [40, 0])), anew = spreadAnew(bent, [[0, 0], [50, 0], [100, 0], [0, 100]]);

  assert.deepEqual(anew.keys.always, [[40, 0], [20, 0], [0, 0], [0, 0]]);
  assert.deepEqual(spreadAnew(EMPTY, SQUARE.points), SQUARE);
});

test('Scattered points are only where a picture has something', () => {
  const points = scatter({ x: 10, y: 20, width: 200, height: 100 }, 40, (x) => x < 100);

  assert.ok(points.length > 6);
  assert.ok(points.every(([x]) => x < 100));
  assert.ok(points.every(([x, y], i) => points.slice(0, i).every(([u, v]) => Math.hypot(u - x, v - y) > 39)));
});

test('A file brings the points of the parts that a character has', () => {
  const shape = toggleLink(pull(SQUARE, 0, [4, 4]), 0, 2),
    raw = JSON.parse(JSON.stringify({ bangs: shape, mouth: shape, wing: shape, skirt: EMPTY }));

  assert.deepEqual(readShapes(raw, ['bangs', 'skirt']), { bangs: shape, mouth: shape });
  assert.equal(readShapes(undefined, []), undefined);
});

test('A file keeps the shapes of all directions and poses, and nothing that is unknown', () => {
  const keys = ['always', 'left', 'blink', 'open', 'leanLeft', 'leanRight', 'raiseR', 'raiseL'],
    skirt = { points: [[1, 2]], links: [], keys: Object.fromEntries(keys.map((key) => [key, [[3, 4]]])) };

  assert.deepEqual(readShapes({ skirt: { ...skirt, keys: { ...skirt.keys, dance: 'x' } } }, ['skirt']), { skirt });
});

test('A file whose points make no sense is refused', () => {
  const wrong = [
    [], 'points', { points: 'a' }, { points: [[0]] }, { points: [[0, null]] }, { points: [[0, 1e9]] }, { points: [[0, 0], [0, 0.05]] },
    { points: Array.from({ length: MOST_POINTS + 1 }, (_, i) => [5 * i, 0]) },
    { points: [[0, 0]], links: 7 }, { points: [[0, 0]], links: [[0, 0.5]] }, { points: [[0, 0]], keys: [] },
    { points: [[0, 0]], keys: { always: [] } }, { points: [[0, 0]], keys: { left: [[0, 'x']] } },
    { points: [[0, 0]], keys: { left: [[0, 1e6]] } },
  ];

  for (const shape of wrong) assert.throws(() => readShapes({ bangs: shape }, ['bangs']), /error\.points/, JSON.stringify(shape));
  assert.throws(() => readShapes([], []), /error\.points/);
});

test('Lines of a file that lead nowhere are left out', () => {
  const { bangs } = readShapes({ bangs: { points: SQUARE.points, links: [[0, 9], [-1, 2], [0, 2], [1, 3]] } }, ['bangs']);

  assert.deepEqual(bangs.links, [[0, 2]]);
});

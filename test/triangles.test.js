import assert from 'node:assert/strict';
import test from 'node:test';
import { canLink, influence, linksOf, triangulate } from '../src/triangles.js';

const SQUARE = [[0, 0], [100, 0], [100, 100], [0, 100]];
const linesOf = ({ triangles }) =>
  new Set(triangles.flatMap(([a, b, c]) => [[a, b], [b, c], [c, a]]).map((line) => line.sort((a, b) => a - b).join(' ')));

test('Points become triangles that cover everything between them', () => {
  const { triangles, rim } = triangulate([...SQUARE, [50, 40]]);

  assert.equal(triangles.length, 4);
  assert.ok(triangles.every((corners) => corners.includes(4)));
  assert.equal(rim.length, 4);
});

test('A line that somebody asks for is there, whichever way the triangles would go by themselves', () => {
  for (const link of [[0, 2], [1, 3]]) assert.ok(linesOf(triangulate(SQUARE, [link])).has(link.join(' ')));
});

test('Lines do not cross each other, and do not pass through a point', () => {
  assert.equal(canLink(SQUARE, [[0, 2]], [1, 3]), false);
  assert.equal(canLink(SQUARE, [[0, 2]], [2, 0]), false);
  assert.equal(canLink(SQUARE, [], [1, 1]), false);
  assert.equal(canLink(SQUARE, [], [1, 9]), false);
  assert.equal(canLink([...SQUARE, [50, 50]], [], [0, 2]), false);
  assert.equal(canLink(SQUARE, [[0, 2]], [2, 3]), true);
  assert.deepEqual(linksOf(SQUARE, [[0, 2], [1, 3], [2, 3]]), [[0, 2], [2, 3]]);
});

test('A place between points follows the closest ones, and one outside follows the edge', () => {
  const net = triangulate(SQUARE, [[0, 2]]), at = (place) => {
    const shares = influence(SQUARE, net, place);
    return [0, 1].map((n) => Math.round(shares.reduce((sum, [i, share]) => sum + share * SQUARE[i][n], 0)));
  };

  assert.deepEqual(at([30, 60]), [30, 60]);
  assert.deepEqual(at([150, 60]), [100, 60]);
  assert.deepEqual(at([-50, -50]), [0, 0]);
});

test('Few points or points on one line work without triangles', () => {
  const line = [[0, 0], [100, 0], [40, 0]];

  assert.deepEqual(influence([], triangulate([]), [5, 5]), []);
  assert.deepEqual(influence([[9, 9]], triangulate([[9, 9]]), [500, 5]), [[0, 1]]);
  assert.deepEqual(triangulate(line), { triangles: [], rim: [[0, 2], [2, 1]] });
  assert.deepEqual(influence(line, triangulate(line), [70, 30]), [[2, 0.5], [1, 0.5]]);
});

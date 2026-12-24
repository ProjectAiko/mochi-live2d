import test from 'node:test';
import assert from 'node:assert/strict';
import { createMap } from '../src/ways.js';

const STEP = 6;
// A picture that is written down with one letter for every place.
const read = (...rows) =>
  rows.flatMap((row, y) => [...row].flatMap((letter, x) => (letter === '.' ? [] : [{ letter, place: [x * STEP, y * STEP] }])));
const placesOf = (...rows) => read(...rows).map(({ place }) => place);
// How many steps it is from somewhere to all places of a picture.
const stepsFrom = (from, ...rows) =>
  createMap(placesOf(...rows), STEP).waysFrom(from.map((n) => n * STEP)).map((way) => way / STEP);
const assertNear = (values, wanted, text) => {
  assert.equal(values.length, wanted.length, text);
  for (const [i, value] of values.entries())
    assert.ok(Math.abs(value - wanted[i]) < 1e-9, `${text}: ${value} instead of ${wanted[i]} at ${i}`);
};

test('A way goes along the picture, and a diagonal step is a little longer than a straight one', () => {
  assertNear(stepsFrom([0, 0], 'xxxx'), [0, 1, 2, 3], 'a line');
  assertNear(stepsFrom([1, 1], 'xxx', 'xxx', 'xxx'), [4 / 3, 1, 4 / 3, 1, 0, 1, 4 / 3, 1, 4 / 3], 'all neighbours');
  // From the end of a hook to its other one, it is much further than straight through the air.
  const hook = ['xxx.x', 'x.x.x', 'x.xxx', 'x....'];
  assertNear([stepsFrom([4, 0], ...hook).at(-1)], [1 + 4 * (4 / 3) + 2], 'a hook');
  assertNear([stepsFrom([0, 3], ...hook)[3]], [1 + 4 * (4 / 3) + 2], 'the same way back');
});

test('A way leads through the air where nothing else goes on, straight to the next part of a picture', () => {
  assertNear(stepsFrom([0, 0], 'xx....xx'), [0, 1, 6, 7], 'a gap');
  assertNear(stepsFrom([0, 0], 'x...', '....', '....', '...x'), [0, 4], 'a gap that is crossed diagonally');
  // It leaves a part where the next one is closest, and not where the way so far would be shortest.
  assertNear([stepsFrom([0, 0], 'xxxxx', '....x', '.....', '....x').at(-1)], [3 + 4 / 3 + 2], 'around a corner');
});

test('A way begins at any place, also between those of the picture and next to it', () => {
  assertNear(stepsFrom([4 / 3, 0], 'xxx'), [1 / 3 + 1, 1 / 3, 2 / 3], 'between two places');
  assertNear(stepsFrom([-2, 5 / 6], 'xxx'), [0, 1, 2].map((n) => Math.hypot(2, 5 / 6) + n), 'on the left');
  assertNear(stepsFrom([1, -4], 'xxx', 'xxx'), [5, 4, 5, 4 + 4 / 3, 5, 4 + 4 / 3], 'above');
  // A place that moves by a pixel does not make any way much longer or shorter.
  const map = createMap(placesOf('.xxxx', 'xxxxx', 'xxx..', 'xxxx.', '.xxxx'), STEP);
  let last = map.waysFrom([-9, 7]);
  for (let x = -8; x < 36; x++) {
    const here = map.waysFrom([x, 7]);
    for (const [i, way] of here.entries()) assert.ok(Math.abs(way - last[i]) < 3, `${way} after ${last[i]} at ${x}`);
    last = here;
  }
});

test('Places with the same label that hang together are one piece', () => {
  const picture = read('aab.a', 'abb..', '..bca', 'b...a'),
    map = createMap(picture.map(({ place }) => place), STEP),
    pieces = map.piecesOf(picture.map(({ letter }) => letter));
  const wordOf = (i) => `${picture[i].letter}${picture[i].place.map((n) => n / STEP).join('')}`,
    wordsOf = (piece) => piece.map(wordOf).sort().join(' ');
  assert.deepEqual(pieces.map(wordsOf), ['a00 a01 a10', 'b11 b20 b21 b22', 'a40', 'c32', 'a42 a43', 'b03']);
});

test('The last place of a row is not next to the first one of another row', () => {
  const rows = ['x...x', '.....', 'x...x', 'x...x'],
    map = createMap(placesOf(...rows), STEP);
  assert.deepEqual(map.piecesOf(rows.join('').replaceAll('.', '').split('')).map((piece) => piece.length), [1, 1, 2, 2]);
  assertNear(stepsFrom([4, 0], ...rows), [4, 0, 2 + 8 / 3, 2, 3 + 8 / 3, 3], 'from the corner');
});

test('A picture may have a single place', () => {
  assertNear(stepsFrom([0, 0], 'x'), [0], 'there');
  assertNear(stepsFrom([3, 4], 'x'), [5], 'somewhere else');
  assert.deepEqual(createMap([[42, 6]], STEP).piecesOf([1]), [[0]]);
});

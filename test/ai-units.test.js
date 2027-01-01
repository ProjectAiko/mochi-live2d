import test from 'node:test';
import assert from 'node:assert/strict';
import { MOST_DRAWINGS, planDrawings, targetsOf, unitOf } from '../src/ai-units.js';

const part = (id, x, width, more) => ({ id, x, y: 0, width, height: 10, ...more });
const PARTS = [
  part('skirt', 0, 100), part('tail', 0, 100), part('back', 0, 100), part('face', 0, 100), part('irisR', 10, 20), part('irisL', 50, 20),
  part('armR', 0, 60), part('armL', 50, 60), part('earR', 0, 10), part('earL', 20, 10, { missing: true }),
];
const draw = (wanted, layers = {}) => planDrawings({ parts: PARTS }, { layers }, wanted.map(([layer, wish = 'red']) => ({ layer, wish })));

test('Both sides are one drawing where they can be cut apart', () => {
  assert.deepEqual(targetsOf(PARTS, 'iris'), [['irisR', 'irisL']]);
  assert.deepEqual(targetsOf(PARTS, 'irisL'), [['irisL']]);
  assert.deepEqual(targetsOf(PARTS, 'arm'), [['armR'], ['armL']], 'one lies over the other');
  assert.deepEqual(targetsOf(PARTS, 'ear'), [['earR']]);
  assert.deepEqual(targetsOf(PARTS, 'earL'), [], 'there is nothing to go on from');
  for (const name of ['', 'nose', '__proto__', 'constructor']) assert.deepEqual(targetsOf(PARTS, name), []);
  assert.equal(unitOf(['irisR', 'irisL']), 'iris');
  assert.equal(unitOf(['armR']), 'armR');
});

test('Both sides with the same wish are drawn together, and with two wishes one by one', () => {
  assert.deepEqual(draw([['irisR'], ['irisL']]).drawings, [{ ids: ['irisR', 'irisL'], wish: 'red' }]);
  assert.deepEqual(draw([['irisR'], ['irisL', 'blue']]).drawings.map(({ ids }) => ids), [['irisR'], ['irisL']]);
});

test('A locked layer, an unknown name and too many at once are told about', () => {
  const locked = { irisL: { x: 0, y: 0, visible: true, locked: true } };
  assert.deepEqual(draw([['iris'], ['nose'], ['skirt']], locked), { drawings: [{ ids: ['skirt'], wish: 'red' }], refused: ['iris', 'nose'] });
  const { drawings, refused } = draw([['skirt'], ['tail'], ['back'], ['face']]);
  assert.equal(drawings.length, MOST_DRAWINGS);
  assert.deepEqual(refused, ['face']);
});

test('A layer is drawn once, with the last wish, and never without one', () => {
  assert.deepEqual(draw([['skirt'], ['skirt', ' blue ']]).drawings, [{ ids: ['skirt'], wish: 'blue' }]);
  assert.deepEqual(draw([['skirt', '  ']]).drawings, []);
  assert.equal(draw([['skirt', 'x'.repeat(5000)]]).drawings[0].wish.length, 1000);
});

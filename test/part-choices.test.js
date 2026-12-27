import test from 'node:test';
import assert from 'node:assert/strict';
import { abandonedParts, choicesFrom, mergeRecords, recordOf } from '../src/part-choices.js';
import { overridesOf, planUpdate } from '../src/psd-import.js';

const FACE = [10, 10, 50, 50], NOSE = [28, 30, 32, 34];
// Layers as "group/name", each of them with the place where it is painted.
const psdOf = (...rows) => ({
  width: 100, height: 100,
  layers: rows.map(([path, [left, top, right, bottom] = FACE]) => (
    { groups: path.split('/').slice(0, -1), name: path.split('/').at(-1), box: { left, top, right, bottom } })),
});
const is = (part, by = 'name', side = null) => ({ part, side, by });
const recorded = (rows, found) => recordOf({ ...psdOf(...rows), found });
const picture = (id) => ({ id, x: 1, y: 2, width: 3, height: 4, url: `data:${id}`, canvas: {} });

test('Only what somebody chose is used again, for the layers that are still there', () => {
  const record = recorded([['a'], ['b'], ['c']], [is('face', 'you'), is('arm', 'name', 'L'), is(null, 'you')]);
  assert.equal(record.length, 3);
  assert.deepEqual([...choicesFrom(record, psdOf(['new'], ['c'], ['a'], ['b']))],
    [[1, { part: null, side: null }], [2, { part: 'face', side: null }]]);
  assert.equal(choicesFrom(undefined, psdOf(['a'])).size, 0);
});

test('A choice is for one picture, and not for everything that has the same name', () => {
  const record = recorded([['Layer 1', FACE]], [is('face', 'you')]);
  assert.equal(choicesFrom(record, psdOf(['Layer 1', NOSE])).size, 0);
  assert.equal(choicesFrom(record, psdOf(['Layer 1', [12, 9, 52, 48]])).size, 1);
  const lashes = recorded([['lash', [10, 10, 20, 14]], ['lash', [40, 10, 50, 14]]], [is('upper', 'you', 'R'), is('upper', 'you', 'L')]);
  assert.deepEqual([...choicesFrom(lashes, psdOf(['lash', [40, 10, 50, 14]]))], [[0, { part: 'upper', side: 'L' }]]);
  // Copies on the same spot stay in their order.
  const twins = recorded([['x'], ['x']], [is('face', 'you'), is('blush', 'you')]);
  assert.deepEqual([...choicesFrom(twins, psdOf(['x'], ['x']))].map(([, { part }]) => part), ['face', 'blush']);
});

test('A part goes away only if its layers now belong to another one, or if somebody leaves them out', () => {
  const record = recorded([['a'], ['b', NOSE]], [is('flower'), is('white', 'name', 'both')]);
  const gone = (rows, found, ids = []) => abandonedParts(record, { ...psdOf(...rows), found }, ids);
  assert.deepEqual(gone([['a']], [is('bangs')], ['bangs']), ['flower']);
  assert.deepEqual(gone([['a']], [is(null, 'you')]), ['flower']);
  assert.deepEqual(gone([['b', NOSE]], [is('white', 'you', 'R')], ['whiteR']), ['whiteL']);
  for (const by of ['hidden', 'spare', 'empty', null]) assert.deepEqual(gone([['a']], [is(null, by)]), [], String(by));
  assert.deepEqual(gone([['x']], [is('bangs')], ['bangs']), []);
  assert.deepEqual(gone([['a', NOSE]], [is('nose')], ['nose']), [], 'another picture of the same name');
});

test('What is known about the other layers stays', () => {
  const record = recorded([['a'], ['b', NOSE], ['c']], [is('flower'), is('nose', 'you'), is('neck')]);
  const psd = { ...psdOf(['a'], ['b', NOSE], ['z']), found: [is('bangs'), is(null, 'hidden'), is('neck')] };
  assert.deepEqual(mergeRecords(record, psd, ['bangs', 'neck']).map(({ path, part }) => [path, part]),
    [['b', 'nose'], ['a', 'bangs'], ['z', 'neck']]);
});

const stored = (ids, more) => ({ partOverrides: overridesOf(ids.map(picture)), ...more });

test('An update keeps what the file does not have, and lent pictures give way to real ones', () => {
  const existing = stored(['face', 'smile', 'round', 'flower'],
    { borrowed: { round: 'smile' }, layerParts: recorded([['bow']], [is('flower')]) });
  const plan = planUpdate(existing, {
    updates: ['cavity', 'smile', 'round', 'bangs'].map((id) => ({ ...picture(id), x: 9 })), borrowed: { smile: 'cavity', round: 'cavity' },
    isKnown: false, ...psdOf(['bow']), found: [is('bangs', 'you')],
  });
  assert.deepEqual(Object.keys(plan.changed), ['cavity', 'round', 'bangs']);
  assert.deepEqual(plan.removed, ['flower']);
  assert.deepEqual(Object.keys(plan.partOverrides).sort(), ['bangs', 'cavity', 'face', 'round', 'smile']);
  assert.equal(plan.partOverrides.smile.x, 1);
  assert.deepEqual(plan.borrowed, { round: 'cavity' });
  assert.deepEqual(plan.partOverrides.face, { x: 1, y: 2, width: 3, height: 4, url: 'data:face' });
});

test('An open mouth that was lent does not become a closed one', () => {
  const existing = stored(['cavity', 'smile', 'round'], { borrowed: { smile: 'cavity', round: 'cavity' } });
  const plan = planUpdate(existing, { updates: ['smile', 'cavity', 'round'].map(picture), borrowed: { cavity: 'smile', round: 'smile' } });
  assert.deepEqual(Object.keys(plan.changed), ['smile']);
  assert.deepEqual(plan.borrowed, { round: 'cavity' });
});

test('A character takes the order of a file only if the file has all of it', () => {
  const existing = stored(['face', 'bangs'], { layerOrder: ['old'] });
  const orderAfter = (...ids) => planUpdate(existing, { updates: ids.map(picture), layerOrder: ['new'] }).layerOrder;
  assert.deepEqual(orderAfter('face'), ['old']);
  assert.deepEqual(orderAfter('face', 'bangs', 'nose'), ['new']);
});

test('A file with the names of the template changes nothing else', () => {
  const plan = planUpdate(stored(['face']), { updates: [picture('nose')], isKnown: true });
  assert.deepEqual([plan.removed, plan.borrowed, plan.layerParts], [[], {}, []]);
  assert.deepEqual(Object.keys(plan.partOverrides), ['face', 'nose']);
});

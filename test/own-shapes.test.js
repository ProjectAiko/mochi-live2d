import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createEditStore, initialEdits, ownEdits, settingsFile } from '../src/edit-state.js';
import { BUILTIN_CHARACTER_ID } from '../src/storage.js';
import { createShaper } from '../src/shaper.js';
import { neutral } from '../src/motion.js';

const doc = JSON.parse(readFileSync('dist/mochi.model.json', 'utf8'));
const SLEEVES = ['armL', 'armR', 'cuffL', 'cuffR'];
const stored = (state, mark = {}) => JSON.stringify({ ...settingsFile(doc, state), ...mark });

test('Aiko comes with sleeves that hang down from a raised arm, and another character does not', () => {
  const store = createEditStore(doc);
  assert.deepEqual(Object.keys(store.load(BUILTIN_CHARACTER_ID).shapes).sort(), SLEEVES);
  assert.deepEqual(Object.keys(ownEdits(doc).shapes).sort(), SLEEVES);
  assert.deepEqual(store.load('somebody-else').shapes, {});
  assert.deepEqual(initialEdits(doc).shapes, {});
  for (const side of ['R', 'L']) {
    const { points, keys } = ownEdits(doc).shapes['arm' + side];
    assert.deepEqual(Object.keys(keys), ['raise' + side]);
    assert.equal(keys['raise' + side].length, points.length);
  }
});

test('The sleeves only hang while the arm is raised and straight', () => {
  const { shapes } = ownEdits(doc), far = (pose) =>
    Math.max(...createShaper(shapes, { ...neutral, ...pose }).movesOf('armR')?.map(([x, y]) => Math.hypot(x, y)) ?? [0]);
  assert.equal(far({}), 0);
  assert.ok(far({ armR: 90 }) > 100, `${far({ armR: 90 })}`);
  assert.ok(Math.abs(far({ armR: 45 }) - far({ armR: 90 }) / 2) < 1e-6);
  assert.equal(far({ armR: 90, elbowR: 30 }), 0);
  assert.equal(far({ armL: 90 }), 0);
});

test('Somebody who has used Aiko before gets her sleeves once, and keeps what was changed since', () => {
  const store = createEditStore(doc), own = { armR: { points: [[600, 900]], links: [], keys: {} } };
  globalThis.localStorage = { items: new Map(), getItem(key) { return this.items.get(key) ?? null; }, setItem(key, value) { this.items.set(key, value); }, removeItem(key) { this.items.delete(key); } };
  try {
    const key = 'mochi-edits-v1:' + doc.id + ':' + BUILTIN_CHARACTER_ID;
    // Saved before there were any: the own points of a part stay, and the others come along.
    const old = JSON.parse(stored({ ...initialEdits(doc), shapes: own }));
    delete old.shaped;
    localStorage.setItem(key, JSON.stringify(old));
    const first = createEditStore(doc).load(BUILTIN_CHARACTER_ID);
    assert.deepEqual(Object.keys(first.shapes).sort(), SLEEVES);
    assert.deepEqual(first.shapes.armR.points, [[600, 900]]);
    // Saved since then: whoever has taken the points away does not get them back.
    store.save(BUILTIN_CHARACTER_ID, { ...initialEdits(doc), shapes: {} });
    assert.deepEqual(createEditStore(doc).load(BUILTIN_CHARACTER_ID).shapes, {});
  } finally {
    delete globalThis.localStorage;
  }
});

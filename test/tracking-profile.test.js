import test from 'node:test';
import assert from 'node:assert/strict';
import { measureFace } from '../src/tracking-measure.js';
import { forgetProfile, hasProfile, readProfile, saveProfile } from '../src/tracking-profile.js';
import { seenOf } from './fake-camera.js';

const KEY = 'mochi-face-v1';
const createStorage = (saved = {}) => ({
  saved,
  getItem: (key) => saved[key] ?? null,
  setItem: (key, text) => void (saved[key] = text),
  removeItem: (key) => void delete saved[key],
});
const blocked = () => {
  throw new Error('SecurityError');
};
const BLOCKED = { getItem: blocked, setItem: blocked, removeItem: blocked };
const face = measureFace(seenOf({ turn: 5, side: 3, scores: { eyeBlinkLeft: 0.2 } }));

test('A saved face comes back, without the place of the head', () => {
  const storage = createStorage();
  assert.deepEqual([readProfile(storage), hasProfile(storage)], [null, false]);
  assert.equal(saveProfile(storage, face), true);
  assert.equal(hasProfile(storage), true);
  const profile = readProfile(storage);
  for (const key of ['lidLeft', 'blinkLeft', 'browRight', 'gap', 'width', 'irisYLeft', 'yaw'])
    assert.ok(Math.abs(profile[key] - face[key]) < 1e-3, `${key}: ${profile[key]}`);
  assert.deepEqual(['x', 'y', 'z'].filter((key) => key in profile), []);
  assert.equal(forgetProfile(storage), true);
  assert.deepEqual([readProfile(storage), hasProfile(storage)], [null, false]);
  assert.deepEqual(storage.saved, {});
});

test('Whatever a face looks like, once it is saved it can be read', () => {
  const storage = createStorage();
  for (const [key, value] of [['lidLeft', 0.001], ['lidRight', 3], ['gap', -2], ['width', 0], ['yaw', 181]]) {
    assert.equal(saveProfile(storage, { ...face, [key]: value }), true);
    assert.ok(readProfile(storage), `${key}: ${value}`);
  }
});

test('A damaged face counts as none', () => {
  const storage = createStorage();
  saveProfile(storage, face);
  const good = JSON.parse(storage.saved[KEY]);
  const { lidLeft, ...withoutLid } = good.face;
  for (const text of [
    '', '{', 'null', '[]', '7', '"face"', '{}',
    JSON.stringify({ ...good, version: 2 }),
    JSON.stringify({ ...good, face: null }),
    JSON.stringify({ ...good, face: [] }),
    JSON.stringify({ ...good, face: withoutLid }),
    JSON.stringify({ ...good, face: { ...good.face, lidLeft: null } }),
    JSON.stringify({ ...good, face: { ...good.face, lidLeft: '0.3' } }),
    JSON.stringify({ ...good, face: { ...good.face, lidLeft: -0.1 } }),
    JSON.stringify({ ...good, face: { ...good.face, width: 1e9 } }),
    JSON.stringify({ ...good, face: { ...good.face, yaw: 400 } }),
  ]) {
    storage.saved[KEY] = text;
    assert.equal(readProfile(storage), null, text);
    // It is still there, so there is something to forget.
    assert.equal(hasProfile(storage), true, text);
  }
  storage.saved[KEY] = JSON.stringify({ ...good, face: { ...good.face, more: 1 } });
  assert.equal('more' in readProfile(storage), false);
});

test('A browser that blocks storage has no saved face and says so', () => {
  assert.equal(readProfile(BLOCKED), null);
  assert.equal(hasProfile(BLOCKED), false);
  assert.equal(saveProfile(BLOCKED, face), false);
  assert.equal(forgetProfile(BLOCKED), false);
});

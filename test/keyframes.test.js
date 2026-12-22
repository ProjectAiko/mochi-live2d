import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import {
  editPoint,
  hasKeys,
  motionFile,
  readMotion,
  readTracks,
  sampleTracks,
} from '../src/keyframes.js';
import { createEditStore, initialEdits } from '../src/edit-state.js';
import { neutral } from '../src/motion.js';

test('Tracks interpolate independently, hold endpoints and leave other controls neutral', () => {
  const data = {
    yaw: [
      [100, -30],
      [300, 30],
    ],
    blink: [
      [200, 1],
      [250, 0],
    ],
  };
  const at = (seconds) => sampleTracks(data, seconds, neutral);
  assert.deepEqual(at(0), { ...neutral, yaw: -30, blink: 1 });
  assert.equal(at(2).yaw, 0);
  assert.equal(at(2.25).blink, 0.5);
  assert.deepEqual(at(10), { ...neutral, yaw: 30 });
  assert.deepEqual(sampleTracks(undefined, 0, neutral), neutral);
});

test('Moving a key never overwrites another key or mutates a prior snapshot', () => {
  const data = {
    yaw: [
      [0, -30],
      [200, 0],
      [300, 30],
    ],
  };
  assert.equal(editPoint(data, 'yaw', 0, 30, 300), data);
  const moved = editPoint(data, 'yaw', 100, 30, 300);
  assert.deepEqual(moved.yaw, [
    [0, -30],
    [100, 30],
    [200, 0],
  ]);
  assert.deepEqual(editPoint(moved, 'yaw', 100, null).yaw, [
    [0, -30],
    [200, 0],
  ]);
  assert.deepEqual(data.yaw.at(-1), [300, 30]);
});

test('Settings keep tracks isolated per character and reject malformed frames', () => {
  const { groups } = JSON.parse(readFileSync('assets/mochi/rig.json', 'utf8'));
  const doc = { id: 'test', parts: [], groups };
  const store = createEditStore(doc);
  const keyframes = {
    yaw: [
      [0, -30],
      [1000, 30],
    ],
  };
  store.save('first', { ...initialEdits(doc), keyframes }, false);
  store.save('second', initialEdits(doc), false);
  assert.equal(store.load('second').keyframes, undefined);
  assert.deepEqual(store.load('first').keyframes, keyframes);
  for (const invalid of [
    null,
    [],
    { wind: [] },
    { blink: [[0, 2]] },
    {
      yaw: [
        [0, 1],
        [0, 2],
      ],
    },
    {
      yaw: [
        [10, 1],
        [1, 2],
      ],
    },
    { yaw: [[1001, 0]] },
    { yaw: [[0.5, 0]] },
    { yaw: [[0, NaN]] },
  ])
    assert.throws(() => readTracks(invalid), /error.frames/);
});

test('Cubic easing inverts time, holds the endpoints and affects only the outgoing segment', () => {
  const track = {
    yaw: [
      [0, -10, [0, 0, 0, 1]],
      [100, 10],
      [200, 0],
    ],
  };
  const at = (t) => sampleTracks(track, t, neutral).yaw;
  assert.equal(at(0), -10);
  // With x(t) = t³, 0.125 seconds corresponds to t = 0.5.
  assert.equal(at(0.125), 0);
  assert.equal(at(1), 10);
  assert.equal(at(1.5), 5);
  assert.equal(at(2), 0);
  const moved = editPoint(track, 'yaw', 20, 5, 0);
  assert.deepEqual(moved.yaw[0], [20, 5, [0, 0, 0, 1]]);
  assert.deepEqual(editPoint(moved, 'yaw', 20, 8).yaw[0], [
    20,
    8,
    [0, 0, 0, 1],
  ]);
  assert.deepEqual(editPoint(moved, 'yaw', 20, 8, 20, null).yaw[0], [20, 8]);
  assert.deepEqual(readTracks(JSON.parse(JSON.stringify(moved))), moved);
});

test('Curve inputs stay bounded and malformed controls are rejected', () => {
  for (const curve of [
    null,
    'smooth',
    [],
    [1, 1, 1],
    [0, 1, 1, 2],
    [0, 0, NaN, 0],
    [0, 0, -1, 0],
  ])
    assert.throws(() => readTracks({ blink: [[0, 0, curve]] }), /error.frames/);
  for (const curve of [
    [1, 1, 0, 0],
    [0, 1, 0, 1],
    [1, 0, 1, 0],
  ]) {
    const data = {
      blink: [
        [0, 1, curve],
        [100, 0],
      ],
    };
    let last = 1;
    for (let i = 0; i <= 100; i++) {
      const v = sampleTracks(data, i / 100, neutral).blink;
      assert.ok(v <= last && v >= 0);
      last = v;
    }
  }
});

test('A motion file holds nothing but the keys and reads back unchanged', () => {
  const keyframes = {
    yaw: [
      [0, -20, [0.42, 0, 0.58, 1]],
      [1000, 20],
    ],
    blink: [[100, 1]],
  };
  const file = JSON.stringify(motionFile(keyframes));
  assert.deepEqual(JSON.parse(file), { format: 'mochi-motion/1', keyframes });
  assert.deepEqual(readMotion(file), keyframes);
});

test('Only a track with a point counts as having keys', () => {
  for (const empty of [undefined, {}, { yaw: [] }])
    assert.equal(hasKeys(empty), false);
  assert.equal(hasKeys({ yaw: [], blink: [[0, 1]] }), true);
});

test('Reading a motion refuses other files and malformed keys', () => {
  const keyframes = { yaw: [[0, 10]] };
  for (const other of [
    '',
    '{',
    'null',
    '[]',
    '"mochi-motion/1"',
    JSON.stringify(keyframes),
    JSON.stringify({ format: 'mochi-project/1', id: 'test', keyframes }),
    JSON.stringify({ format: 'mochi-motion/2', keyframes }),
  ])
    assert.throws(() => readMotion(other), /^Error: error\.motion$/, other);
  for (const bad of [
    undefined,
    null,
    [],
    { wind: [[0, 1]] },
    { yaw: [[0, 31]] },
    { yaw: [[1001, 0]] },
  ])
    assert.throws(
      () =>
        readMotion(
          JSON.stringify({ format: 'mochi-motion/1', keyframes: bad }),
        ),
      /^Error: error\.frames$/,
    );
});

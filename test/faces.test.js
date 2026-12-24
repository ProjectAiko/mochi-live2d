import test from 'node:test';
import assert from 'node:assert/strict';
import { initialEdits, settingsFile } from '../src/edit-state.js';
import { EXPRESSIONS } from '../src/expressions.js';
import {
  MOST_FACES,
  addFace,
  cleanName,
  faceOf,
  findFace,
  isSameFace,
  poseWith,
  readFaces,
  renameFace,
} from '../src/faces.js';
import { neutral, readSettings } from '../src/motion.js';

const crying = { id: 'my-cry1', name: '哭哭', values: { brow: 0.9, blink: 0.3, roll: -4 } };
const smug = { id: 'my-smug', name: 'Smug', values: { gaze: -0.6 } };

test('A face is what the head and the face do, and nothing else', () => {
  const pose = {
    ...neutral, yaw: 12, roll: -3, blush: 0.501, mouthForm: -0.3, blink: 0.004,
    breath: 0.7, wind: 1.5, bodyX: 0.4, bodyZ: -1,
  };
  assert.deepEqual(faceOf(pose), { yaw: 12, roll: -3, blush: 0.5, mouthForm: -0.3 });
  assert.deepEqual(faceOf(neutral), {});
  assert.deepEqual(faceOf({ ...neutral, yaw: 99, open: 7 }), { yaw: 30, open: 1 });
  // A demo that is paused leaves the head a little off the middle.
  assert.deepEqual(faceOf({ ...neutral, yaw: 0.3, roll: -0.09, gaze: 0.01, blush: 0.01 }), { blush: 0.01 });
});

test('Tracking leaves small values everywhere, which are not part of a face', () => {
  const pose = { ...neutral, brow: 0.06, mouthW: -0.09, blink: 0.03, open: 0.4, browL: -0.5 };
  assert.deepEqual(faceOf(pose, { isTracked: true }), { open: 0.4, browL: -0.5 });
  // The head and the eyes look at the button at that moment.
  assert.deepEqual(faceOf({ ...pose, yaw: 20, pitch: 8, roll: 3, gaze: 1, gazeY: -0.5 }, { isTracked: true }), {
    open: 0.4, browL: -0.5,
  });
});

test('A raised arm belongs to a face that is made by hand, and not to one from the camera', () => {
  const pose = { ...neutral, armR: 80, armL: 0.6, elbowR: 100, elbowL: -1, lean: -3, shrugL: 0.5, blush: 0.4 };
  assert.deepEqual(faceOf(pose), { armR: 80, elbowR: 100, lean: -3, shrugL: 0.5, blush: 0.4 });
  assert.deepEqual(faceOf(pose, { isTracked: true }), { blush: 0.4 });
});

test('Putting on a face leaves nothing of the last one', () => {
  const before = {
    ...neutral, yaw: 20, blink: 1, happyEye: 1, blush: 1, breath: 0.4, wind: 0.5, bodyX: 0.3,
    lean: 4, armR: 80, armL: -5, elbowR: 90, elbowL: -20, shrugR: 1, shrugL: 0.5,
  };
  assert.deepEqual(poseWith(before, crying.values), {
    ...neutral, breath: 0.4, wind: 0.5, brow: 0.9, blink: 0.3, roll: -4,
  });
  assert.equal(before.yaw, 20, 'the pose that was given stays as it is');
});

test('A face is found by its id first and by its name after that', () => {
  const own = [crying, smug, { ...crying, id: 'my-cry2' }];
  assert.deepEqual(findFace('happy', own), { id: 'happy', values: EXPRESSIONS.happy });
  assert.deepEqual(findFace('my-smug', own), { id: 'my-smug', values: smug.values });
  assert.equal(findFace('哭哭', own).id, 'my-cry1');
  for (const name of ['nobody', 'constructor', 'toString', '__proto__', '', undefined, null])
    assert.equal(findFace(name, own), null, String(name));
  assert.equal(findFace('哭哭'), null);
});

test('New faces get a name and an id of their own', () => {
  const values = { blush: 1 };
  let faces = [];
  for (const name of ['Smug', 'Smug', 'happy', 'none', '  Smug  '])
    faces = addFace(faces, name, values);
  assert.deepEqual(faces.map(({ name }) => name), ['Smug', 'Smug 2', 'happy 2', 'none 2', 'Smug 3']);
  assert.equal(new Set(faces.map(({ id }) => id)).size, 5);
  assert.deepEqual(readFaces(faces), faces, 'they can be read again');
  assert.deepEqual(addFace([smug], 'x', values).slice(0, 1), [smug]);
});

test('A new name keeps the id, so that a hotkey still finds the face', () => {
  const own = [crying, smug];
  const [first, second] = renameFace(own, 'my-cry1', ' 大哭 ');
  assert.deepEqual(first, { ...crying, name: '大哭' });
  assert.equal(second, smug);
  assert.equal(renameFace(own, 'my-cry1', 'Smug')[0].name, 'Smug 2');
  assert.equal(renameFace(own, 'my-cry1', '哭哭')[0].name, '哭哭', 'its own name is not taken');
  assert.equal(renameFace(own, 'my-cry1', '   '), own, 'a face without a name could not be called');
});

test('Names stay on one line, end somewhere and never end in half a character', () => {
  assert.equal(cleanName(' a\n\tb\u0000c\u2028d '), 'a b c d');
  assert.equal(cleanName('👩‍👩‍👧 😀'), '👩‍👩‍👧 😀');
  assert.equal(cleanName('x\ud83d'), 'x');
  assert.equal(cleanName('\u202egnp.tac'), 'gnp.tac', 'nothing around a name is turned');
  assert.equal(cleanName(42), '');
  for (const blank of ['\u200b\u200d\u2060', '\u3164', '\u2800 \ufe0f']) assert.equal(cleanName(blank), '');
  const long = cleanName('😀'.repeat(99));
  assert.equal([...long].length, 24);
  assert.ok(long.isWellFormed?.() ?? true);
  assert.equal(cleanName('x'.repeat(1e6)), 'x'.repeat(24));
  // The number has to fit as well.
  const twins = addFace(addFace([], '😀'.repeat(24), {}), '😀'.repeat(24), {});
  assert.equal(twins[1].name, '😀'.repeat(22) + ' 2');
  assert.deepEqual(readFaces(twins), twins);
});

test('No name in a file stands for two faces, and none for one that everybody has', () => {
  const named = (id, name) => ({ ...crying, id: 'my-' + id, name });
  const read = readFaces([named(1, 'x'), named(2, 'x'), named(3, 'smile'), named(4, 'none'), named(5, 'x 2')]);
  assert.deepEqual(read.map(({ name }) => name), ['x', 'x 2', 'smile 2', 'none 2', 'x 2 2']);
  assert.deepEqual(readFaces(read), read);
});

test('Faces from a file are checked before use', () => {
  const file = [crying, { ...smug, extra: 1, values: { gaze: -0.6, hand: 3 } }];
  assert.deepEqual(readFaces(file), [crying, smug], 'what a newer version has added is left out');
  assert.deepEqual(readFaces([]), []);
  for (const wrong of [
    null, {}, 'faces',
    [null], [7], [{}],
    [{ ...crying, id: 'happy' }],
    [{ ...crying, id: 'my-<b>' }],
    [{ ...crying, id: 7 }],
    [{ ...crying, name: ' ' }],
    [{ ...crying, name: 7 }],
    [{ ...crying, values: null }],
    [{ ...crying, values: [] }],
    [{ ...crying, values: { brow: 'up' } }],
    [{ ...crying, values: { brow: 1.2 } }],
    [{ ...crying, values: { yaw: NaN } }],
    [crying, crying],
    Array.from({ length: MOST_FACES + 1 }, (_, i) => ({ ...crying, id: 'my-' + (1000 + i) })),
  ])
    assert.throws(() => readFaces(wrong), /error\.faces/, JSON.stringify(wrong)?.slice(0, 80));
});

test('The faces and the idle motion are saved with the character', () => {
  const doc = { id: 'aiko', groups: {}, parts: [] };
  const read = (state) => readSettings(doc, JSON.stringify(settingsFile(doc, { ...initialEdits(doc), ...state })));
  const saved = read({ expressions: [crying, smug], idle: 'sleepy' });
  assert.deepEqual(saved.expressions, [crying, smug]);
  assert.equal(saved.idle, 'sleepy');
  // Files from before there were any stay as they are.
  const older = read({});
  assert.ok(!('expressions' in older) && !('idle' in older));
  // A newer version may know more motions, which is no reason to refuse a file.
  for (const idle of ['moonwalk', 7, null, 'constructor']) assert.ok(!('idle' in read({ idle })), String(idle));
  for (const expressions of [null, 'x', [{ ...crying, values: { brow: 9 } }]])
    assert.throws(() => read({ expressions }), /error\.faces/);
});

test('It is known whether the sliders still show the saved face', () => {
  assert.ok(isSameFace({ brow: 0.9, blink: 0.3 }, { blink: 0.3, brow: 0.9 }));
  assert.ok(!isSameFace({ brow: 0.9 }, { brow: 0.9, blink: 0.3 }));
  assert.ok(!isSameFace({ brow: 0.9, blink: 0.3 }, { brow: 0.9 }));
  assert.ok(!isSameFace({ brow: 0.9 }, { brow: 0.8 }));
});

import test from 'node:test';
import assert from 'node:assert/strict';
import { faceOf, poseWith, readFaces } from '../src/faces.js';
import { createIdler, idlePose } from '../src/idle.js';
import { controls, readTracks, sampleTracks, tracks } from '../src/keyframes.js';
import { packPose, readMessage } from '../src/live-protocol.js';
import { neutral } from '../src/motion.js';
import { Performer } from '../src/performer.js';
import { Take, toTracks } from '../src/take.js';

const FRAME = 1 / 60;
const rangeOf = (all, key) => all.find(([name]) => name === key)?.slice(1);
/** Steps for some seconds and returns every pose. */
const play = (performer, base, seconds) =>
  Array.from({ length: Math.round(seconds / FRAME) }, () => performer.step(FRAME, base));
const settle = (performer, base, seconds = 1) => play(performer, base, seconds).at(-1);
// The values that something had, one after the other.
const listed = (poses, key) => poses.map((pose) => pose[key]).filter((value, i, all) => value !== all[i - 1]);
const wearing = (values) => {
  const performer = new Performer({ own: () => [{ id: 'my-hand', name: 'Hand', values }] });
  return performer;
};
// Somebody waves to the camera and has chosen a sign for each hand.
const waving = { ...neutral, armR: 30, elbowR: 110, wristR: 8, signR: 1, armL: 12, elbowL: -40, wristL: -5, signL: 2 };

test('Both hands have a wrist that turns and a sign, and an elbow bends far enough to put a hand in front of the body', () => {
  for (const side of ['R', 'L']) {
    for (const all of [controls, tracks]) {
      assert.deepEqual(rangeOf(all, 'elbow' + side), [-140, 130]);
      assert.deepEqual(rangeOf(all, 'wrist' + side), [-45, 45]);
      // Below 0 are the same signs from the back.
      assert.deepEqual(rangeOf(all, 'sign' + side), [-11, 11]);
    }
    assert.deepEqual([neutral['wrist' + side], neutral['sign' + side]], [0, 0]);
  }
});

test('A sign on the timeline lasts until the next one, whatever the curve is', () => {
  const data = { signR: [[100, 2], [200, 4, [0.42, 0, 1, 1]], [300, 1]] },
    at = (seconds) => sampleTracks(data, seconds, neutral).signR;
  assert.deepEqual([0, 1, 1.5, 1.99, 2, 2.01, 2.99, 3, 9].map(at), [2, 2, 2, 2, 4, 4, 4, 1, 1]);
  assert.deepEqual(readTracks(data), data);
  for (const value of [1.5, -12, 12, '2']) assert.throws(() => readTracks({ signL: [[0, value]] }), /error\.frames/, String(value));
  assert.throws(() => readTracks({ wristL: [[0, 46]] }), /error\.frames/);
});

test('A face with a sign changes the hand of an arm that goes on following the camera', () => {
  const performer = wearing({ signR: 3 });
  performer.expression('Hand');
  assert.deepEqual(settle(performer, waving), { ...waving, signR: 3 });
  performer.expression(null);
  assert.deepEqual(settle(performer, waving), waving);
  const turned = wearing({ wristL: 20 });
  turned.expression('Hand');
  assert.deepEqual(settle(turned, waving), { ...waving, wristL: 20 });
});

test('A face that moves an arm has the hand that goes with it', () => {
  const performer = wearing({ armR: 20 });
  performer.expression('Hand');
  assert.deepEqual(settle(performer, waving), { ...waving, armR: 20, elbowR: 0, wristR: 0, signR: 0 });
  const whole = wearing({ armL: 32, elbowL: 122, signL: 4 });
  whole.expression('Hand');
  assert.deepEqual(settle(whole, waving), { ...waving, armL: 32, elbowL: 122, wristL: 0, signL: 4 });
});

test('A hand changes its sign once, while its arm is on the way', () => {
  const performer = wearing({ armR: 80, signR: 5 });
  settle(performer, neutral);
  for (const [name, wanted] of [['Hand', [0, 5]], [null, [5, 0]]]) {
    performer.expression(name);
    const poses = play(performer, neutral, 0.6);
    assert.deepEqual(listed(poses, 'signR'), wanted);
    const i = poses.findIndex(({ signR }) => signR === wanted[1]);
    assert.ok(poses[i].armR > 15 && poses[i].armR < 65, `the arm is at ${poses[i].armR}`);
  }
});

test('Another program can pick a sign, and no other one flashes up on the way', () => {
  const performer = new Performer();
  settle(performer, neutral);
  const seen = [];
  for (const [value, seconds] of [[1, 0.5], [5, 0.5], [3, 0.1]]) {
    performer.params(readMessage({ type: 'params', values: { signR: value } }).values, 2);
    seen.push(...play(performer, neutral, seconds));
  }
  assert.deepEqual(listed(seen, 'signR'), [0, 1, 5, 3]);
  const read = (values) => readMessage({ type: 'params', values })?.values;
  assert.deepEqual(read({ signL: 2.4, wristL: 90, elbowL: -200 }), { signL: 2, wristL: 45, elbowL: -140 });
  assert.deepEqual(read({ signL: 14 }), { signL: 11 });
  assert.deepEqual(read({ signL: -2 }), { signL: -2 });
  assert.deepEqual(read({ signL: -0.3 }), { signL: 0 });
  assert.equal(read({ signL: 'fist' }), undefined);
});

test('An action moves a hand along with its arm, and a sign alone leaves the arm to the camera', () => {
  const performer = new Performer(),
    run = (keyframes) => {
      performer.tracks = keyframes;
      performer.action('timeline', { loop: true });
      return settle(performer, waving);
    };
  assert.deepEqual(run({ signL: [[0, 5]] }), { ...run({ yaw: [[0, 0]] }), signL: 5 });
  const { armL, elbowL, wristL, signL } = run({ armL: [[0, 50]] });
  assert.deepEqual([armL, elbowL, wristL, signL], [50, 0, 0, 0]);
  assert.equal(run({ armL: [[0, 50]] }).signR, waving.signR);
});

test('A pose arrives at an output with its signs', () => {
  const { pose } = readMessage({ type: 'pose', pose: packPose({ ...waving, wristR: 8.1234 }) });
  assert.deepEqual(pose, { ...waving, wristR: 8.123 });
});

test('A take has a key wherever a sign changes, and none in between', () => {
  const take = new Take(),
    signAt = (tick) => (tick < 100 ? 0 : tick < 350 ? 2 : 5);
  for (let frame = 0; frame <= 600; frame++) take.add((frame * 100) / 60, { ...neutral, signR: signAt((frame * 100) / 60) });
  const { signR, ...others } = toTracks(take.poses, tracks.map(([name]) => name));
  assert.deepEqual(others, {});
  // The first pose comes back in the last part, because the timeline repeats.
  assert.deepEqual(signR.map(([, value]) => value), [0, 2, 5, 0]);
  assert.deepEqual(signR.map((point) => point.length), [2, 2, 2, 2]);
  const [start, two, five, back] = signR.map(([at]) => at);
  assert.equal(start, 0);
  assert.ok(Math.abs(two - 100) <= 2 && Math.abs(five - 350) <= 2 && back > 940 && back < 1000, `${two} ${five} ${back}`);
  assert.deepEqual(readTracks({ signR }), { signR });
  // One that stays needs a single key.
  const still = new Take();
  for (let tick = 0; tick <= 200; tick++) still.add(tick, { ...neutral, signL: 4 });
  assert.deepEqual(toTracks(still.poses, ['signL']), { signL: [[0, 4]] });
});

test('Signs that only play along with a take keep their keys, whatever the frame rate is', () => {
  const before = { signL: [[0, 0], [100, 4], [333, 2, [0.42, 0, 1, 1]], [871, 0]] },
    record = (gap, change = (pose) => pose) => {
      const take = new Take();
      for (let at = 0; at <= 1000; at += gap) take.add(at, change(sampleTracks(before, at / 100, neutral), at));
      return toTracks(take.poses, ['yaw'], before);
    };
  // The recorder never lets more than 0.1 seconds pass at once.
  for (const gap of [1, 100 / 60, 100 / 24, 10]) assert.deepEqual(record(gap), before, `${gap}`);
  // A face with another sign counts.
  const { signL } = record(5, (pose, at) => (at > 500 && at < 600 ? { ...pose, signL: 5 } : pose));
  assert.deepEqual(signL.map(([, value]) => value), [0, 4, 2, 5, 2, 0]);
});

test('The idle motion never shows half a sign', () => {
  const keyframes = { signR: [[0, 1], [500, 5]], armR: [[0, 0], [900, 60]] },
    loop = Array.from({ length: 1300 }, (_, i) => idlePose(i / 100, 'timeline', keyframes));
  assert.deepEqual(listed(loop, 'signR'), [1, 5, 1]);
  const idler = createIdler();
  let pose = { ...neutral, signR: 3, signL: 4, armR: 80 };
  const poses = Array.from({ length: 180 }, (_, i) => (pose = idler.step(pose, FRAME, 4.8 + i * FRAME, 'timeline', keyframes)));
  for (const [key, wanted] of [['signR', [3, 1, 5]], ['signL', [4, 0]]]) assert.deepEqual(listed(poses, key), wanted, key);
});

test('A sign belongs to a face that is made by hand, and a file cannot have half of one', () => {
  const pose = { ...neutral, signR: 2, wristR: 12, armR: 30, elbowR: 118 },
    values = { armR: 30, elbowR: 118, wristR: 12, signR: 2 };
  assert.deepEqual(faceOf(pose), values);
  // Where the camera has seen the arm says nothing about the face.
  assert.deepEqual(faceOf(pose, { isTracked: true }), { wristR: 12, signR: 2 });
  // The camera does not turn the hands, so even a little of that was somebody's choice and no noise.
  assert.deepEqual(faceOf({ ...pose, wristR: -2, wristL: 0.4 }, { isTracked: true }), { wristR: -2, signR: 2 });
  assert.deepEqual(poseWith(waving, { signL: 3 }), { ...neutral, signL: 3 });
  const read = (own) => readFaces([{ id: 'my-hand', name: 'Hand', values: own }])[0].values;
  assert.deepEqual(read(values), values);
  for (const signR of [1.5, 12, -12, '2']) assert.throws(() => read({ signR }), /error\.faces/, String(signR));
});

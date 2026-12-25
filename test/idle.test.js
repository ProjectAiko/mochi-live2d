import test from 'node:test';
import assert from 'node:assert/strict';
import { IDLE_STYLES, blinkAt, createIdler, idlePose } from '../src/idle.js';
import { controls, places } from '../src/keyframes.js';
import { neutral } from '../src/motion.js';

const FPS = 60;
const MINUTES = 5;
const RANGES = [...controls, ...places];
const STYLES = IDLE_STYLES.filter((style) => style !== 'timeline');
const frames = (style, seconds = MINUTES * 60, tracks) =>
  Array.from({ length: seconds * FPS }, (_, i) => idlePose(i / FPS, style, tracks));
const mean = (values) => values.reduce((sum, value) => sum + value, 0) / values.length;
const spread = (values) => Math.sqrt(mean(values.map((value) => (value - mean(values)) ** 2)));

test('The natural motion sways as it did before there was a choice', () => {
  // Taken from version 0.7.
  const before = {
    1.3: { yaw: 3.395, pitch: 3.102, roll: 1.672, gaze: 0.1565, gazeY: 0.0451, breath: 0.7392 },
    17.9: { yaw: -1.3387, pitch: 2.9448, roll: 0.6809, gaze: 0.14, gazeY: -0.006, breath: 0.8285 },
    123.4: { yaw: 3.7605, pitch: -0.6541, roll: -0.0115, gaze: -0.0782, gazeY: -0.0097, breath: 0.1411 },
  };
  for (const [seconds, values] of Object.entries(before))
    for (const [key, value] of Object.entries(values))
      assert.ok(Math.abs(idlePose(+seconds)[key] - value) < 1e-3, `${key} at ${seconds}`);
  assert.deepEqual(idlePose(7), idlePose(7, 'natural'));
  assert.deepEqual(idlePose(7, 'moonwalk'), idlePose(7), 'a newer version may know more');
});

test('Blinks are quick, far apart and never to a beat', () => {
  const starts = [];
  let last = 0,
    most = 0;
  for (let i = 0; i < 600 * FPS; i++) {
    const blink = blinkAt(i / FPS);
    if (blink > 0 && last === 0) starts.push(i / FPS);
    most = Math.max(most, blink);
    last = blink;
  }
  assert.ok(most > 0.98 && most <= 1, 'the eyes close');
  const gaps = starts.slice(1).map((start, i) => start - starts[i]);
  const doubles = gaps.filter((gap) => gap < 0.5),
    singles = gaps.filter((gap) => gap >= 0.5);
  assert.ok(Math.min(...singles) > 1.2 && Math.max(...singles) < 7, 'gaps ' + Math.min(...singles) + ' ' + Math.max(...singles));
  assert.ok(spread(singles) > 0.6, 'spread ' + spread(singles));
  const share = doubles.length / singles.length;
  assert.ok(share > 0.1 && share < 0.45, 'doubles ' + share);
});

test('A recording of ten seconds starts and ends with open eyes, and blinks in between', () => {
  assert.equal(blinkAt(0), 0);
  assert.equal(blinkAt(10), 0);
  const blinks = Array.from({ length: 1001 }, (_, i) => blinkAt(i / 100));
  assert.ok(blinks.filter((blink, i) => blink > 0 && !blinks[i - 1]).length >= 2);
});

test('Every motion stays in range, on the spot and free of jumps', () => {
  for (const style of STYLES) {
    let last = idlePose(0, style);
    for (const pose of frames(style)) {
      assert.deepEqual(Object.keys(pose), Object.keys(neutral), style);
      for (const [key, min, max] of RANGES)
        assert.ok(pose[key] >= min && pose[key] <= max, `${style}: ${key} ${pose[key]}`);
      for (const key of ['bodyX', 'bodyY', 'bodyZ', 'wind']) assert.equal(pose[key], 0, style + ': ' + key);
      // Degrees of a single picture. The head of a person can do four times that.
      for (const key of ['yaw', 'pitch', 'roll'])
        assert.ok(Math.abs(pose[key] - last[key]) < 2.5, `${style}: ${key} ${last[key]} to ${pose[key]}`);
      for (const key of ['open', 'brow', 'blush', 'eyeWide', 'mouthForm'])
        assert.ok(Math.abs(pose[key] - last[key]) < 0.2, `${style}: ${key} ${last[key]} to ${pose[key]}`);
      // Lids and eyes are the fastest parts of a face.
      for (const key of ['blink', 'wink', 'winkL', 'gaze', 'gazeY'])
        assert.ok(Math.abs(pose[key] - last[key]) < 0.3, `${style}: ${key} ${last[key]} to ${pose[key]}`);
      last = pose;
    }
  }
});

test('The drawing of the eyes and of the mouth only changes while nobody can see it', () => {
  for (const style of STYLES) {
    let last = idlePose(0, style);
    for (const pose of frames(style)) {
      const shut = Math.max(...[last, pose].map((p) => p.blink + Math.max(p.wink, p.winkL)));
      if (pose.happyEye !== last.happyEye) assert.ok(shut < 0.57, `${style}: lids at ${shut}`);
      const open = Math.max(last.open, pose.open);
      if (pose.round !== last.round) assert.ok(open < 0.02, `${style}: mouth at ${open}`);
      last = pose;
    }
  }
});

test('Each motion has a character of its own', () => {
  const seen = Object.fromEntries(STYLES.map((style) => [style, frames(style, 120)]));
  const travel = (style) =>
    mean(seen[style].slice(1).map((pose, i) => Math.abs(pose.yaw - seen[style][i].yaw) + Math.abs(pose.roll - seen[style][i].roll)));
  assert.ok(travel('calm') < travel('natural') * 0.75, 'calm moves less');
  assert.ok(travel('lively') > travel('natural') * 1.8, 'lively moves more');
  assert.ok(spread(seen.curious.map((pose) => pose.yaw)) > 3 * spread(seen.natural.map((pose) => pose.yaw)), 'curious looks far to the sides');
  const lids = (style) => mean(seen[style].map((pose) => pose.blink));
  assert.ok(lids('sleepy') > 0.35 && lids('sleepy') < 0.7, 'sleepy eyes are half closed');
  assert.ok(lids('natural') < 0.1);
  assert.ok(seen.lively.some((pose) => pose.happyEye && pose.blink > 0.95), 'lively laughs');
  assert.ok(seen.sleepy.some((pose) => pose.open > 0.7 && pose.round === 1), 'sleepy yawns');
});

test('The eyes look first and the head follows them', () => {
  let ahead = 0,
    behind = 0;
  const poses = frames('curious');
  for (let i = 1; i < poses.length; i++) {
    const turning = poses[i].yaw - poses[i - 1].yaw;
    // While the head turns quickly, the eyes already look where it goes.
    if (Math.abs(turning) < 0.3) continue;
    if (Math.sign(poses[i].gaze) === Math.sign(turning)) ahead++;
    else behind++;
  }
  assert.ok(ahead > 200, 'turns ' + ahead);
  assert.ok(behind < ahead * 0.08, `${behind} against ${ahead}`);
});

test('A timeline moves what it has keys for, and its end leads back to its start', () => {
  const tracks = { yaw: [[0, 0], [500, 25]], blink: [[0, 0]], bodyX: [[0, 0.5]] };
  const at = (seconds) => idlePose(seconds, 'timeline', tracks);
  assert.equal(at(5).yaw, 25);
  assert.equal(at(25).yaw, 25, 'it repeats');
  assert.equal(at(3).bodyX, 0.5);
  assert.equal(at(3).pitch, idlePose(3).pitch);
  const poses = frames('timeline', 30, tracks);
  assert.ok(poses.every(({ blink }) => blink === 0), 'its own lids count');
  for (let i = 1; i < poses.length; i++) assert.ok(Math.abs(poses[i].yaw - poses[i - 1].yaw) < 2, 'jump at ' + i / FPS);
  for (const empty of [undefined, {}, { yaw: [] }])
    assert.deepEqual(idlePose(3, 'timeline', empty), idlePose(3));
});

test('The idle motion takes over from any pose and then runs undisturbed', () => {
  const idler = createIdler();
  const laughing = { ...neutral, yaw: 28, blink: 1, happyEye: 1, open: 0.9, bodyX: 0.6 };
  let pose = laughing,
    seconds = 40;
  const step = (style) => {
    seconds += 1 / FPS;
    const next = idler.step(pose, 1 / FPS, seconds, style);
    for (const key of ['yaw', 'pitch', 'roll'])
      assert.ok(Math.abs(next[key] - pose[key]) < 4, `${key} ${pose[key]} to ${next[key]}`);
    if (next.happyEye !== pose.happyEye) assert.ok(pose.blink < 0.57, 'lids at ' + pose.blink);
    pose = next;
  };
  assert.deepEqual(idler.step(pose, 0, seconds), pose, 'it starts with what is on screen');
  for (let i = 0; i < 2 * FPS; i++) step();
  assert.deepEqual(pose, idlePose(seconds), 'nothing of the old pose is left');
  assert.equal(laughing.yaw, 28);
  // Another motion starts from here as well.
  idler.cut();
  for (let i = 0; i < 2 * FPS; i++) step('curious');
  assert.deepEqual(pose, idlePose(seconds, 'curious'));
});

test('Whoever speaks does not hum a tune, doze off or yawn', () => {
  for (const style of STYLES) {
    const quiet = Array.from({ length: MINUTES * 60 * FPS }, (_, i) => idlePose(i / FPS, style, undefined, 0)),
      most = (key) => quiet.reduce((size, pose) => Math.max(size, Math.abs(pose[key])), 0);
    assert.equal(most('happyEye'), 0, style);
    if (style !== 'curious') assert.equal(most('open'), 0, style);
    assert.ok(most('pitch') < 13, `${style} ${most('pitch')}`);
  }
});

test('A scene leaves smoothly when the character begins to speak, and comes back later', () => {
  const idler = createIdler();
  let pose = { ...neutral },
    seconds = 0;
  const run = (length, isSpeaking) => {
    const poses = [];
    for (let i = 0; i < length * 60; i++) {
      pose = idler.step(pose, 1 / 60, (seconds += 1 / 60), 'lively', undefined, isSpeaking);
      poses.push(pose);
    }
    return poses;
  };
  while (pose.happyEye < 1 || pose.blink < 0.95) run(1 / 60, false);
  const leaving = [pose, ...run(1, true)];
  for (const [n, { blink }] of leaving.slice(1).entries())
    assert.ok(Math.abs(blink - leaving[n].blink) < 0.15, 'the eyes open smoothly');
  assert.deepEqual([leaving.at(-1).happyEye, leaving.at(-1).open], [0, 0]);
  assert.ok(run(20, false).some(({ happyEye }) => happyEye), 'it plays them again afterwards');
});

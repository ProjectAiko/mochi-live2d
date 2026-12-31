import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { controls, readTracks, sampleTracks, tracks, upperBody } from '../src/keyframes.js';
import { Dynamics, neutral } from '../src/motion.js';
import { point, poseBones, skinTorso } from '../src/skeleton.js';

const doc = JSON.parse(readFileSync('dist/mochi.model.json', 'utf8'));
const { groups } = JSON.parse(readFileSync('assets/mochi/rig.json', 'utf8'));
const still = new Dynamics().positions();
const bonesOf = (pose) => poseBones(doc, { ...neutral, ...pose }, still);
const skin = (pose, x, y) => skinTorso(bonesOf(pose), x, y, { ...neutral, ...pose });
const degrees = ([a, b]) => (Math.atan2(b, a) * 180) / Math.PI;
const near = (value, wanted, slack, text = '') =>
  assert.ok(Math.abs(value - wanted) <= slack, `${text} ${value} is not near ${wanted}`);

// Where the hand of an arm hangs or points to, seen from its shoulder.
function reach(pose, id) {
  const { start, tip } = doc.skeleton.find((bone) => bone.id === id),
    arm = bonesOf(pose)[id],
    [sx, sy] = point(arm, ...start),
    [tx, ty] = point(arm, ...tip);
  return [tx - sx, ty - sy];
}

test('The body has controls of its own, which are also tracks of the timeline', () => {
  const ranges = {
    lean: [-10, 10], armR: [-10, 90], armL: [-10, 90], elbowR: [-140, 130], elbowL: [-140, 130],
    wristR: [-45, 45], wristL: [-45, 45], signR: [-11, 11], signL: [-11, 11], shrugR: [0, 1], shrugL: [0, 1],
  };
  for (const [key, range] of Object.entries(ranges)) {
    assert.deepEqual(controls.find(([name]) => name === key)?.slice(1), range, key);
    assert.equal(neutral[key], 0, key);
  }
  assert.deepEqual(upperBody, Object.keys(ranges));
  assert.equal(tracks.length, 35);
  const moves = readTracks({ armR: [[0, 0], [100, 90]], lean: [[0, -10]] });
  const pose = sampleTracks(moves, 0.5, neutral);
  assert.deepEqual([pose.armR, pose.armL, pose.lean], [45, 0, -10]);
  assert.throws(() => readTracks({ armR: [[0, 91]] }));
});

test('A lean turns the upper body about the waist and keeps the head level', () => {
  for (const lean of [-10, 10]) {
    const [x, y] = skin({ lean }, 875, 930);
    near(x, 875, 1e-9, 'waist');
    near(y, 930, 1e-9, 'waist');
    const way = Math.sign(lean),
      collar = skin({ lean }, 875, 600)[0] - skin({}, 875, 600)[0],
      head = point(bonesOf({ lean }).head, 874, 505)[0] - 874;
    near(way * collar, 330 * Math.sin(Math.PI / 18), 3, 'collar');
    near(way * head, 425 * Math.sin(Math.PI / 18), 3, 'head');
    near(degrees(bonesOf({ lean }).head), 0, 1e-9, 'tilt of the head');
    near(degrees(bonesOf({ lean, roll: 5 }).head), 5, 1e-9, 'tilt of a tilted head');
    near(degrees(bonesOf({ lean }).armR), lean, 1e-9, 'an arm goes along');
  }
});

test('An arm is raised outwards, up to above the shoulder', () => {
  // The arms of the picture already stand off by 19 degrees.
  for (const [id, way] of [['armR', -1], ['armL', 1]]) {
    const level = reach({ [id]: 71 }, id);
    near(level[1], 0, 6, `${id} is level`);
    assert.ok(way * level[0] > 450, `${id} points away from the body`);
    assert.ok(reach({ [id]: 90 }, id)[1] < -100, `${id} points up`);
    assert.ok(way * reach({ [id]: -10 }, id)[0] < way * reach({}, id)[0], `${id} comes closer to the body`);
    const other = id === 'armR' ? 'armL' : 'armR';
    assert.deepEqual(reach({ [id]: 90 }, other), reach({}, other), 'the other arm stays');
  }
});

test('A shrug lifts a shoulder with its arm, and neither the neck nor the other side', () => {
  for (const [key, id] of [['shrugR', 'armR'], ['shrugL', 'armL']]) {
    const [x, y] = doc.pivots[id],
      risen = (at) => skin({}, ...at)[1] - skin({ [key]: 1 }, ...at)[1];
    near(risen([x, y]), 26, 3, 'shoulder');
    near(point(bonesOf({}) [id], x, y)[1] - point(bonesOf({ [key]: 1 })[id], x, y)[1], risen([x, y]), 1e-6, 'arm');
    near(risen([875, 560]), 0, 1e-9, 'neck');
    near(risen([1750 - x, y]), 0, 1e-9, 'other shoulder');
    near(risen([x, 760]), 0, 1e-9, 'chest');
  }
});

test('The joint of an arm stays with the torso, however far the arm is raised', () => {
  for (const id of ['armR', 'armL'])
    for (const degree of [-10, 0, 45, 90])
      for (const stance of [{}, { yaw: 30, lean: 10, breath: 1 }, { shrugR: 1, shrugL: 1 }]) {
        const pose = { ...stance, [id]: degree },
          joint = doc.pivots[id],
          [x, y] = point(bonesOf(pose)[id], ...joint),
          [u, v] = skin(pose, ...joint);
        near(x, u, 1e-9, id);
        near(y, v, 1e-9, id);
      }
});

test('Hair swings after a lean as it does after a step to the side', () => {
  const swing = (key, far) => {
    const solver = new Dynamics();
    let most = 0;
    for (let i = 0; i <= 240; i++) {
      const pose = { ...neutral, [key]: far * Math.min(1, i / 30) };
      const { back } = solver.step(pose, groups, 1 / 120);
      if (Math.abs(back[3]) > Math.abs(most)) most = back[3];
    }
    return most;
  };
  const lean = swing('lean', 10),
    step = swing('bodyX', 0.5);
  assert.ok(Math.abs(lean) > 1, `${lean}`);
  assert.equal(Math.sign(lean), Math.sign(step));
  // The head goes 74 pixels to the side in one case and 70 in the other.
  assert.ok(lean / step > 0.9 && lean / step < 1.2, `${lean} and ${step}`);
});

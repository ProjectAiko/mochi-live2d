import test from 'node:test';
import assert from 'node:assert/strict';
import { EXPRESSIONS } from '../src/expressions.js';
import { controls, places } from '../src/keyframes.js';
import { neutral } from '../src/motion.js';
import { createActing } from '../src/speech-acting.js';

const FRAME = 1 / 60;
const LIMITS = Object.fromEntries([...controls, ...places].map(([key, ...limits]) => [key, limits]));
const say = (face, act = null, text = '你好。') => ({ text, spoken: text, face, act });

// Lets time pass while a line is said, or nothing, and returns every pose.
function play(acting, line, seconds, { pose = neutral, isTaken = false } = {}) {
  const poses = [];
  for (let i = 0; i < Math.round(seconds / FRAME); i++) poses.push(acting.step(FRAME, line, pose, { isTaken }));
  return poses;
}
const last = (acting, line, seconds, how) => play(acting, line, seconds, how).at(-1);

test('A pose stays the same object while there is nothing to act', () => {
  const acting = createActing();
  assert.equal(last(acting, null, 0.5), neutral);
  assert.equal(last(acting, say(null), 0.5), neutral);
  assert.equal(last(acting, null, 0.5), neutral);
});

test('A face comes with its line, stays a moment after it and goes again', () => {
  const acting = createActing(),
    line = say('angry');
  const poses = play(acting, line, 1);
  assert.ok(poses[0].brow > -0.2, 'it does not come all at once');
  assert.equal(poses.at(-1).brow, EXPRESSIONS.angry.brow);
  assert.equal(poses.at(-1).blush, EXPRESSIONS.angry.blush);
  assert.equal(last(acting, null, 0.9).brow, EXPRESSIONS.angry.brow, 'it is still there');
  assert.equal(last(acting, null, 2), neutral);
});

test('The next line changes the face at once, and one without a face lets it go', () => {
  const acting = createActing();
  play(acting, say('angry'), 1);
  assert.equal(last(acting, say('sad'), 0.5).brow, EXPRESSIONS.sad.brow);
  const plain = say(null);
  assert.equal(last(acting, plain, 0.5).brow, EXPRESSIONS.sad.brow, 'a feeling does not end with a word');
  assert.equal(last(acting, plain, 2.5), neutral);
});

test('A line that asks for no face takes the last one away without waiting', () => {
  const acting = createActing();
  play(acting, say('angry'), 1);
  assert.equal(last(acting, say('none'), 0.8), neutral);
});

test('The face turns the head a little less than a button does, and leaves the lips to the voice', () => {
  const acting = createActing(),
    { yaw, open, round, mouthForm } = last(acting, say('tsun'), 1, { pose: { ...neutral, yaw: 5, open: 0.4 } });
  assert.ok(yaw - 5 > 0.4 * EXPRESSIONS.tsun.yaw && yaw - 5 < EXPRESSIONS.tsun.yaw);
  assert.deepEqual([open, round], [0, 0]);
  assert.ok(mouthForm < 0);
});

test('Heavy lids do not keep a laugh from the eyes', () => {
  const poses = play(createActing(), say('laugh'), 1, { pose: { ...neutral, blink: 0.48 } });
  assert.ok(poses.some(({ blink, happyEye }) => blink > 0.9 && happyEye === 1));
});

test('Only happy lips go up at their ends', () => {
  const lipsOf = (name) => last(createActing(), say(name), 1).mouthForm;
  for (const name of ['smile', 'happy', 'laugh', 'genki', 'wink']) assert.ok(lipsOf(name) > 0.4, name);
  for (const name of ['sad', 'angry', 'tsun']) assert.ok(lipsOf(name) < -0.7, name);
  // Everything between them is a line that is too flat to be seen.
  for (const name of Object.keys(EXPRESSIONS)) assert.ok(lipsOf(name) < -0.7 || lipsOf(name) > -0.3, name);
});

test('Laughing eyes close for a moment only, and again now and then', () => {
  for (const name of ['happy', 'laugh']) {
    const lids = play(createActing(), say(name), 12).map(({ blink }) => blink),
      closed = lids.filter((lid) => lid > 0.9).length / lids.length,
      times = lids.filter((lid, n) => n && lid > 0.5 && lids[n - 1] <= 0.5).length;
    assert.ok(Math.max(...lids.slice(0, 30)) > 0.95, `${name} begins with closed eyes`);
    assert.ok(closed > 0.1 && closed < 0.45, `${name} has closed eyes for ${closed} of the time`);
    assert.ok(times >= 3, `${name} closes them ${times} times`);
  }
  const winks = play(createActing(), say('wink'), 12).map(({ wink }) => wink);
  assert.equal(winks.filter((lid, n) => n && lid > 0.5 && winks[n - 1] <= 0.5).length, 1, 'nobody winks all the time');
});

test('Sleepy eyes stay half closed, and eyes that are asked to close stay closed', () => {
  for (const { blink } of play(createActing(), say('sleepy'), 6).slice(60)) assert.equal(blink, EXPRESSIONS.sleepy.blink);
  for (const { blink } of play(createActing(), say('closed'), 6).slice(60)) assert.equal(blink, 1);
});

test('A surprise opens sleepy eyes', () => {
  const sleepy = { ...neutral, blink: 0.45 };
  assert.ok(last(createActing(), say('surprised'), 1, { pose: sleepy }).blink < 0.1);
  assert.equal(last(createActing(), say('angry'), 1, { pose: sleepy }).blink, 0.45);
});

const top = (poses, key) => Math.max(...poses.map((pose) => pose[key]));

test('Some faces move the body when they come, but not while they stay', () => {
  const acting = createActing();
  assert.ok(top(play(acting, say('happy', null, '好耶！'), 1), 'bodyY') > 0.15, 'joy hops');
  assert.equal(top(play(acting, say('happy', null, '太好了！'), 1), 'bodyY'), 0, 'but not with every line');
  assert.equal(top(play(createActing(), say('happy', null, '謝謝。'), 1), 'bodyY'), 0, 'and not if it is quiet');
  assert.ok(top(play(createActing(), say('surprised'), 1), 'shrugR') > 0.5);
  assert.ok(top(play(createActing(), say('laugh'), 1), 'shrugL') > 0.3);
});

test('What the words ask for comes first', () => {
  const poses = play(createActing(), say('happy', 'bow', '謝謝大家！'), 1.2);
  assert.ok(Math.min(...poses.map(({ pitch }) => pitch)) < -15);
  assert.equal(top(poses, 'bodyY'), 0);
});

test('A tilted head comes back when the line ends', () => {
  const acting = createActing(),
    line = say(null, 'tilt');
  assert.ok(Math.abs(last(acting, line, 1.5).roll) > 6);
  assert.equal(acting.isMoving, true);
  assert.equal(last(acting, null, 1), neutral);
  assert.equal(acting.isMoving, false);
});

test('A face that the user has chosen takes the place of this one, and the head goes on nodding', () => {
  const acting = createActing(),
    line = say('sad', 'nod');
  play(acting, line, 0.1);
  const poses = play(acting, line, 0.9, { isTaken: true });
  assert.ok(Math.min(...poses.map(({ pitch }) => pitch)) < -8);
  assert.equal(last(acting, line, 1, { isTaken: true }), neutral);
  assert.equal(last(acting, line, 1).brow, EXPRESSIONS.sad.brow, 'it comes back when the user takes theirs away');
});

test('A face of the character is worn as it was made, with its arms', () => {
  const own = [{ id: 'my-wave', name: 'Wave', values: { armR: 60, elbowR: 90, signR: 2, brow: 0.4, blink: 1 } }],
    acting = createActing({ own: () => own }),
    pose = last(acting, say('my-wave'), 2);
  assert.deepEqual([pose.armR, pose.elbowR, pose.signR, pose.brow, pose.blink], [60, 90, 2, 0.4, 1]);
  own.pop();
  assert.equal(last(acting, say('my-wave'), 3), neutral, 'it may be deleted while it is on');
  assert.equal(last(createActing(), say('nobody'), 1), neutral);
});

test('Nothing ever jumps or leaves its limits, whatever comes after what', () => {
  const faces = [...Object.keys(EXPRESSIONS), null, null],
    acts = ['nod', 'shake', 'tilt', 'bow', 'hop', null, null, null],
    acting = createActing();
  let before = neutral,
    seed = 7;
  const next = (list) => list[(seed = (seed * 16807) % 2147483647) % list.length];
  const compare = (pose) => {
    for (const [key, [min, max]] of Object.entries(LIMITS)) {
      const step = Math.abs(pose[key] - before[key]);
      assert.ok(pose[key] >= min && pose[key] <= max, `${key} is ${pose[key]}`);
      // This one picks one of two drawings of closed eyes.
      const lids = pose.blink + Math.max(pose.wink, pose.winkL);
      if (key === 'happyEye') assert.ok(!step || lids < 0.57, 'the drawing changes in sight');
      // A natural blink is quicker than this.
      else assert.ok(step <= 0.2 * (max - min), `${key} jumps from ${before[key]} to ${pose[key]}`);
    }
    before = pose;
  };
  for (let i = 0; i < 300; i++) {
    const line = next([0, 1, 1]) ? say(next(faces), next(acts), next(['好！', '好。'])) : null;
    play(acting, line, next([0.1, 0.3, 0.7, 1.5, 3]), { isTaken: next([0, 0, 0, 1]) === 1 }).forEach(compare);
  }
});

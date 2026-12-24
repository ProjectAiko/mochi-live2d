import test from 'node:test';
import assert from 'node:assert/strict';
import { idlePose } from '../src/idle.js';
import { upperBody } from '../src/keyframes.js';
import { neutral } from '../src/motion.js';
import { EXPRESSIONS } from '../src/expressions.js';
import { Performer } from '../src/performer.js';

const FRAME = 1 / 60;
// Steps for some seconds and returns every pose.
function play(performer, base, seconds) {
  const poses = [];
  for (let i = 0; i < Math.round(seconds / FRAME); i++)
    poses.push(performer.step(FRAME, typeof base === 'function' ? base(i * FRAME) : base));
  return poses;
}
const settle = (performer, base, seconds = 1) => play(performer, base, seconds).at(-1);
const tracked = { ...neutral, yaw: 10, pitch: -4, gazeY: 0.3, bodyX: 0.4, breath: 0.5 };

test('Without a command the tracked pose passes through unchanged', () => {
  const performer = new Performer();
  for (const pose of play(performer, tracked, 0.5)) assert.deepEqual(pose, tracked);
  assert.equal(performer.active, false);
});

test('An expression rides on the tracked head and leaves when it is cleared', () => {
  const performer = new Performer();
  settle(performer, tracked);
  performer.expression('happy');
  const happy = settle(performer, tracked);
  assert.equal(performer.expressionName, 'happy');
  assert.equal(happy.yaw, tracked.yaw + EXPRESSIONS.happy.yaw);
  assert.equal(happy.blink, 1);
  assert.equal(happy.happyEye, 1);
  assert.equal(happy.open, EXPRESSIONS.happy.open);
  assert.equal(happy.bodyX, tracked.bodyX);
  assert.equal(happy.gazeY, tracked.gazeY);

  performer.expression(null);
  assert.deepEqual(settle(performer, tracked), tracked);
  assert.equal(performer.active, false);
});

test('Open-eyed expressions keep natural blinks, and brows and gaze follow the expression', () => {
  const performer = new Performer();
  performer.expression('angry');
  const base = { ...tracked, brow: 0.6, browR: 0.4 };
  assert.equal(settle(performer, base).brow, -1);
  assert.equal(settle(performer, base).browR, 0);
  assert.equal(settle(performer, { ...base, blink: 1 }).blink, 1);
  assert.equal(settle(performer, base).gaze, tracked.gaze);
  performer.expression('shy');
  assert.equal(settle(performer, base).gaze, EXPRESSIONS.shy.gaze);
});

// Faces that belong to the character, each with the parts that it uses.
const OWN = [
  { id: 'my-wink', name: 'ウィンク', values: { wink: 1, blush: 0.4 } },
  { id: 'my-frown', name: 'Frown', values: { brow: -0.7 } },
  { id: 'my-pout', name: 'Pout', values: { mouthForm: -0.5, roll: 3, gazeY: -0.4 } },
];

test('What a face of the character leaves out goes on following the tracking', () => {
  const performer = new Performer({ own: () => OWN });
  const base = { ...tracked, brow: 0.6, browR: 0.4, mouthW: 0.3 };
  const show = (name) => (performer.expression(name), settle(performer, base));
  assert.deepEqual(show('my-wink'), { ...base, wink: 1, blush: 0.4 });
  // One brow alone would not go with the other two.
  assert.deepEqual(show('my-frown'), { ...base, brow: -0.7, browR: 0 });
  assert.deepEqual(show('my-pout'), { ...base, mouthForm: -0.5, mouthW: 0, roll: base.roll + 3, gazeY: -0.4 });
  // The faces of Mochi are complete.
  assert.deepEqual([show('smile').brow, show('smile').mouthW], [0, 0]);
});

const upperBodyOf = (pose) => Object.fromEntries(upperBody.map((key) => [key, pose[key]]));
const waving = { ...tracked, lean: -2, armR: 10, armL: 30, elbowR: 40, elbowL: 100, shrugR: 0.2, shrugL: 0.1 };

test('A face can raise an arm, straight or bent, and leaves the body to the camera otherwise', () => {
  const values = { armR: 80, lean: 4, shrugL: 0.6 };
  const performer = new Performer({ own: () => [{ id: 'my-wave', name: 'Wave', values }] });
  performer.expression('smile');
  assert.deepEqual(upperBodyOf(settle(performer, waving)), upperBodyOf(waving));
  performer.expression('Wave');
  assert.deepEqual(upperBodyOf(settle(performer, waving)), {
    lean: 2, armR: 80, armL: 30, elbowR: 0, elbowL: 100, shrugR: 0.2, shrugL: 0.6,
  });
  const bent = new Performer({ own: () => [{ id: 'my-bent', name: 'Bent', values: { elbowL: 90 } }] });
  bent.expression('Bent');
  assert.deepEqual(upperBodyOf(settle(bent, waving)), { ...upperBodyOf(waving), armL: 0, elbowL: 90 });
});

test('A face answers to its id and to its name', () => {
  const performer = new Performer({ own: () => OWN });
  assert.equal(performer.expression('Frown'), true);
  assert.equal(performer.expressionName, 'my-frown');
  assert.deepEqual(performer.state, [{ type: 'expression', name: 'my-frown' }]);
  performer.expression('my-frown', { toggle: true });
  assert.equal(performer.expressionName, null);
  performer.expression('my-frown');
  performer.expression('Frown', { toggle: true });
  assert.equal(performer.expressionName, null);
  for (const name of ['Grin', 'constructor', 'toString']) assert.equal(performer.expression(name), false, name);
});

test('A face that is deleted or changed while it is on does so smoothly', () => {
  let own = OWN;
  const performer = new Performer({ own: () => own });
  performer.expression('my-frown');
  const before = settle(performer, tracked);
  own = [{ ...OWN[1], values: { brow: 0.8 } }];
  const [changed] = play(performer, tracked, FRAME);
  assert.ok(Math.abs(changed.brow - before.brow) < 0.2, 'brow ' + changed.brow);
  assert.equal(settle(performer, tracked).brow, 0.8);
  own = [];
  const [first] = play(performer, tracked, FRAME);
  assert.ok(Math.abs(first.brow - 0.8) < 0.2, 'brow ' + first.brow);
  assert.equal(performer.expressionName, null);
  assert.deepEqual(settle(performer, tracked), tracked);
});

test('Speech moves the mouth during an expression, and silence gives it back', () => {
  const performer = new Performer();
  performer.expression('laugh');
  assert.equal(settle(performer, tracked).open, EXPRESSIONS.laugh.open);
  const speaking = { ...tracked, open: 0.3, mouthW: 0.5 };
  const talk = settle(performer, speaking);
  assert.ok(Math.abs(talk.open - 0.3) < 0.01, 'open ' + talk.open);
  assert.ok(Math.abs(talk.mouthW - 0.5) < 0.01);
  assert.equal(talk.happyEye, 1);
  // A closed mouth between two syllables is still speech.
  const pause = play(performer, tracked, 0.2).at(-1);
  assert.ok(pause.open < 0.05, 'gap ' + pause.open);
  assert.ok(Math.abs(settle(performer, tracked, 2).open - EXPRESSIONS.laugh.open) < 0.01);
});

test('Changes of any kind start from the pose on screen', () => {
  const performer = new Performer();
  let clock = 0;
  const idle = () => idlePose((clock += FRAME));
  const poses = play(performer, idle, 0.5);
  const change = (action, seconds = 0.1) => {
    action();
    poses.push(...play(performer, idle, seconds));
  };
  change(() => performer.expression('tsun'));
  change(() => performer.expression('surprised'));
  change(() => performer.expression('laugh'), 0.5);
  change(() => performer.action('happy'), 4.5);
  change(() => performer.action('sway'), 1);
  change(() => performer.params({ yaw: 30, open: 1 }, 0.3), 1);
  change(() => performer.stop(), 0.05);
  change(() => performer.expression('shy'), 1);
  performer.cut();
  poses.push(...play(performer, { ...neutral, yaw: -30, pitch: 20 }, 0.6));
  const largest = {};
  for (let i = 1; i < poses.length; i++)
    for (const key of Object.keys(neutral)) {
      if (key === 'happyEye') continue;
      const step = Math.abs(poses[i][key] - poses[i - 1][key]);
      largest[key] = Math.max(largest[key] ?? 0, step);
    }
  // A 0.28-second move across the whole range peaks near these steps.
  assert.ok(largest.yaw < 6, 'yaw ' + largest.yaw);
  assert.ok(largest.pitch < 5, 'pitch ' + largest.pitch);
  for (const key of ['open', 'brow', 'gaze', 'eyeWide', 'blush'])
    assert.ok(largest[key] < 0.2, key + ' ' + largest[key]);
  // A natural blink alone already reaches 0.26 per frame.
  assert.ok(largest.blink < 0.35, 'blink ' + largest.blink);
});

test('Tells where a change leads before it has settled', () => {
  const performer = new Performer();
  settle(performer, tracked);
  performer.expression('shy');
  const half = play(performer, tracked, 0.1).at(-1),
    goal = performer.goal(tracked);
  assert.ok(half.blush < EXPRESSIONS.shy.blush);
  assert.equal(goal.blush, EXPRESSIONS.shy.blush);
  // Asking changes nothing.
  assert.deepEqual(settle(performer, tracked), goal);
  performer.stop();
  assert.deepEqual(performer.goal(tracked), tracked);
});

test('Smiling eyes stay drawn as smiling eyes until they have opened', () => {
  const performer = new Performer();
  performer.expression('happy');
  settle(performer, tracked);
  performer.expression(null);
  for (const pose of play(performer, tracked, 0.5))
    assert.ok(pose.blink < 0.02 || pose.happyEye === 1, `blink ${pose.blink} with other art`);
});

test('Commands can toggle, expire and replace each other', () => {
  const performer = new Performer();
  performer.expression('sad', { toggle: true });
  assert.equal(performer.expressionName, 'sad');
  performer.expression('angry', { toggle: true });
  assert.equal(performer.expressionName, 'angry');
  performer.expression('angry', { toggle: true });
  assert.equal(performer.expressionName, null);

  performer.expression('sad', { seconds: 1 });
  play(performer, tracked, 0.9);
  assert.equal(performer.expressionName, 'sad');
  play(performer, tracked, 0.2);
  assert.equal(performer.expressionName, null);
  assert.deepEqual(settle(performer, tracked), tracked);
});

test('Another performer can catch up with what is going on', () => {
  const performer = new Performer();
  assert.deepEqual(performer.state, []);
  performer.expression('smile');
  performer.action('sway');
  assert.deepEqual(performer.state, [{ type: 'expression', name: 'smile' }], 'a short action is not worth it');
  performer.expression('happy', { seconds: 3 });
  performer.action('wind', { loop: true });
  performer.step(1, neutral);
  assert.deepEqual(performer.state, [
    { type: 'expression', name: 'happy', seconds: 2 },
    { type: 'action', name: 'wind', loop: true },
  ]);
  performer.stop();
  assert.deepEqual(performer.state, []);
});

test('An action plays once and tracking returns, unless it loops', () => {
  const performer = new Performer();
  performer.action('sway');
  const turn = play(performer, tracked, 3.9);
  assert.equal(performer.actionName, 'sway');
  assert.ok(Math.max(...turn.map((p) => p.yaw)) > 20 && Math.min(...turn.map((p) => p.yaw)) < -20);
  // The place on screen still belongs to the camera.
  assert.ok(turn.every((p) => p.bodyX === tracked.bodyX));
  play(performer, tracked, 0.2);
  assert.equal(performer.actionName, null);
  assert.deepEqual(settle(performer, tracked), tracked);

  performer.action('sway', { loop: true });
  play(performer, tracked, 9);
  assert.equal(performer.actionName, 'sway');
  performer.stop();
  assert.deepEqual(settle(performer, tracked), tracked);
});

test('The timeline plays as an action up to its last key', () => {
  const performer = new Performer();
  assert.equal(performer.action('timeline'), false);
  performer.tracks = { yaw: [[0, 0], [150, -25]], blush: [[50, 1]] };
  assert.equal(performer.action('timeline'), true);
  const poses = play(performer, tracked, 1.45);
  assert.ok(poses.at(-1).yaw < -20, 'yaw ' + poses.at(-1).yaw);
  assert.equal(performer.actionName, 'timeline');
  play(performer, tracked, 0.1);
  assert.equal(performer.actionName, null);
});

test('A timeline with keys for the body moves it, and only where it has them', () => {
  const performer = new Performer();
  performer.tracks = { yaw: [[0, 0], [300, 10]], bodyY: [[0, 0], [100, 0.8]], bodyZ: [] };
  performer.action('timeline');
  const pose = play(performer, tracked, 2).at(-1);
  assert.equal(pose.bodyY, 0.8);
  assert.equal(pose.bodyX, tracked.bodyX);
  assert.equal(pose.bodyZ, tracked.bodyZ);
});

test('Arms go on following the camera during an action, unless the timeline moves them', () => {
  const performer = new Performer();
  performer.action('sway');
  for (const pose of play(performer, waving, 3)) assert.deepEqual(upperBodyOf(pose), upperBodyOf(waving));
  // An arm without keys for its elbow was meant to be straight.
  performer.tracks = { armR: [[0, 0], [100, 60]] };
  performer.action('timeline', { loop: true });
  assert.deepEqual(upperBodyOf(play(performer, waving, 2).at(-1)), { ...upperBodyOf(waving), armR: 60, elbowR: 0 });
  performer.tracks = { elbowL: [[0, 0], [100, 80]] };
  performer.action('timeline', { loop: true });
  assert.deepEqual(upperBodyOf(play(performer, waving, 2).at(-1)), { ...upperBodyOf(waving), armL: 0, elbowL: 80 });
});

test('Outside values win, stay in range and are released on time', () => {
  const performer = new Performer();
  performer.expression('happy');
  performer.params({ open: 5, yaw: -90 }, 1);
  const pose = play(performer, tracked, 0.9).at(-1);
  assert.equal(pose.open, 1);
  assert.equal(pose.yaw, -30);
  play(performer, tracked, 0.2);
  assert.equal(settle(performer, tracked).open, EXPRESSIONS.happy.open);
  // A stream of values must not restart the fade on every message.
  const mouth = [];
  for (let i = 0; i < 72; i++) {
    performer.params({ open: i % 12 < 6 ? 0.9 : 0.1 }, 0.5);
    mouth.push(performer.step(FRAME, tracked).open);
  }
  const talk = mouth.slice(36);
  assert.ok(Math.max(...talk) > 0.8 && Math.min(...talk) < 0.2);
  // Values that arrive ten times a second still move in small steps.
  assert.ok(Math.max(...talk.slice(1).map((v, i) => Math.abs(v - talk[i]))) < 0.4);
});

import test from 'node:test';
import assert from 'node:assert/strict';
import { SIGNS } from '../src/hands.js';
import { createHandTracker, pairHands } from '../src/tracking-hands.js';
import { bodySeen } from './fake-body.js';
import { handSeen } from './fake-hand.js';

const ASPECT = 0.75;
const BOTH_UP = { arms: { Left: { upper: 35, fore: 170 }, Right: { upper: 35, fore: 170 } } };
const [PALM, FIST, , PEACE, THUMB] = SIGNS.map((_, i) => i + 1);
const wristOf = (body, side) => body[side === 'Left' ? 15 : 16];
const handOf = (body, side, hand = {}) => handSeen({ at: wristOf(body, side), side, ...hand });
// The arms of the character while those of the person are up. Its forearms point to 180 then.
const UP = { armR: 25, elbowR: 120, armL: 25, elbowL: 120 };
const DOWN = { armR: 0, elbowR: 0, armL: 0, elbowL: 0 };
const PAINTED = { armR: 35, armL: 35 };

// `look` shows hands for some seconds, 15 pictures in each of them.
function open(body = bodySeen(BOTH_UP)) {
  const tracker = createHandTracker();
  return {
    tracker,
    look(hands, seconds = 1, seen = body) {
      for (let i = 0; i < Math.round(seconds * 15); i++) tracker.see(hands, seen, ASPECT, 1 / 15);
      return tracker.follow(UP, PAINTED);
    },
    body,
  };
}

test('Hands belong to the closest wrist, also when the model mixes up the sides', () => {
  const body = bodySeen(BOTH_UP);
  for (const isMixed of [false, true]) {
    const left = handOf(body, 'Left', isMixed ? { label: 'Right' } : {}),
      right = handOf(body, 'Right', isMixed ? { label: 'Left' } : {});
    for (const hands of [[left, right], [right, left]]) {
      const found = pairHands(hands, body, ASPECT);
      assert.deepEqual([found.Left.hand, found.Right.hand], [left, right]);
    }
  }
});

test('Two hands never belong to the same arm, and a hand far away belongs to nobody', () => {
  const body = bodySeen(BOTH_UP),
    left = handOf(body, 'Left');
  const twice = pairHands([left, handOf(body, 'Left', { sign: 'fist' })], body, ASPECT);
  assert.equal(twice.Left.hand, left);
  assert.notEqual(twice.Right?.hand, left);
  const far = handSeen({ at: { x: 0.02, y: 0.02 } });
  assert.deepEqual(pairHands([far], bodySeen({ ...BOTH_UP, size: 0.1, x: 0.8 }), ASPECT), { Left: null, Right: null });
});

test('A hand whose wrist nobody is sure about goes on where it was, or by its shoulder', () => {
  const body = bodySeen({ ...BOTH_UP, unseen: ['Left wrist', 'Right wrist'] }),
    hand = handSeen({ at: { x: body[11].x + 0.05, y: body[11].y }, label: undefined });
  assert.equal(pairHands([hand], body, ASPECT).Left.hand, hand);
  // It crosses over to the other shoulder.
  const crossed = handSeen({ at: { x: body[12].x, y: body[12].y }, label: undefined }),
    before = { Left: { x: body[12].x + 0.02, y: body[12].y * ASPECT } };
  assert.equal(pairHands([crossed], body, ASPECT, before).Left.hand, crossed);
});

test('The hand on the other side of the mirror makes the sign of a person', () => {
  const { look, body } = open();
  for (const [i, sign] of ['palm', 'fist', 'point', 'peace'].entries()) {
    assert.deepEqual(look([handOf(body, 'Left', { sign })]).signR, i + 1, sign);
    assert.equal(look([handOf(body, 'Left', { sign, isBack: true })]).signR, -(i + 1), sign);
  }
  const { signR, signL } = look([handOf(body, 'Left', { sign: 'fist' }), handOf(body, 'Right', { sign: 'peace' })]);
  assert.deepEqual([signR, signL], [FIST, PEACE]);
});

test('The first sign counts at once, and one wrong picture changes nothing', () => {
  const { look, body } = open(),
    [palm, fist] = ['palm', 'fist'].map((sign) => handOf(body, 'Left', { sign }));
  assert.equal(look([palm], 1 / 15).signR, PALM);
  look([palm]);
  assert.equal(look([fist], 1 / 15).signR, PALM);
  assert.equal(look([handOf(body, 'Left', { isBack: true })], 1 / 15).signR, PALM);
  assert.equal(look([fist], 0.3).signR, FIST);
});

test('A sign that a hand passes on its way to another one has to last', () => {
  const FOUR = SIGNS.indexOf('four') + 1,
    { tracker, look, body } = open(),
    [palm, four] = ['palm', 'four'].map((sign) => handOf(body, 'Left', { sign }));
  // An open hand is the closest one until then.
  assert.equal(look([four], 1 / 15).signR, PALM);
  assert.equal(look([handOf(body, 'Left', { sign: 'fist' })], 1 / 15).signR, PALM);
  assert.equal(look([four], 0.2).signR, PALM);
  assert.equal(look([four], 0.4).signR, FOUR);
  assert.equal(look([palm], 0.3).signR, PALM, 'the others are as fast as ever');
  tracker.restart();
  assert.equal(look([four], 0.6).signR, FOUR);
});

test('A hand that is read as several signs which look alike makes the one that all of them are like', () => {
  const POINT = SIGNS.indexOf('point') + 1;
  for (const [wanted, ...signs] of [
    [PALM, 'four', 'four', 'palm'], [PALM, 'three', 'four'], [PALM, 'ok', 'ok', 'palm'], [POINT, 'foxSign', 'point'],
  ]) {
    const { look, body } = open();
    assert.equal(look([handOf(body, 'Left', { sign: 'fist' })]).signR, FIST);
    const shown = Array.from({ length: 30 }, (_, i) =>
      look([handOf(body, 'Left', { sign: signs[i % signs.length] })], 1 / 15).signR);
    assert.deepEqual(new Set(shown.slice(5)), new Set([wanted]), `${signs} ${shown}`);
  }
});

test('A later sign that is shown already stays while it is seen the most', () => {
  const FOUR = SIGNS.indexOf('four') + 1,
    { look, body } = open(),
    [palm, four] = ['palm', 'four'].map((sign) => [handOf(body, 'Left', { sign })]);
  assert.equal(look(four).signR, FOUR);
  for (let i = 0; i < 10; i++) {
    assert.equal(look(palm, 1 / 15).signR, FOUR, `${i}`);
    assert.equal(look(four, 0.2).signR, FOUR, `${i}`);
  }
});

test('A hand that is gone for a moment stays, and leaves the choice to the arm after that', () => {
  const { look, body } = open(),
    fist = handOf(body, 'Left', { sign: 'fist', direction: 160 });
  look([fist]);
  assert.equal(look([], 0.4).signR, FIST);
  assert.deepEqual(look([], 1), { signR: 0, wristR: 0, signL: 0, wristL: 0 });
  look([fist]);
  assert.equal(look([fist], 1, null).signR, 0, 'nobody knows whose hand it is without a body');
});

test('A hand that hangs down stays as it is painted, and does not flicker at the edge of that', () => {
  const { tracker, look, body } = open();
  look([handOf(body, 'Left', { sign: 'fist' })]);
  const at = (elbowR) => tracker.follow({ ...DOWN, elbowR }, PAINTED).signR;
  assert.deepEqual([0, 30, 45, 30, 20, 30].map(at), [0, 0, FIST, FIST, 0, 0]);
});

test('A wrist bends until the hand points where that of the person does, as far as it looks natural', () => {
  const { look, body } = open(),
    bend = (direction, hand) => look([handOf(body, 'Left', { direction, ...hand })]).wristR;
  const middle = bend(180);
  assert.ok(Math.abs(middle) < 6);
  assert.ok(Math.abs(bend(165) - middle + 15) < 1);
  assert.ok(Math.abs(bend(195) - middle - 15) < 1, 'over the head');
  assert.equal(bend(100), -30);
  assert.equal(bend(-120), 30);
  // A forearm that points inwards has its own direction.
  const right = look([handOf(body, 'Right', { direction: 165 })]).wristL;
  assert.ok(Math.abs(right - middle + 15) < 1);
});

test('A thumb that is up is left to the hand, which leans for it', () => {
  const { look, body } = open(),
    { signR, wristR } = look([handOf(body, 'Left', { sign: 'thumb', direction: 90 })]);
  assert.deepEqual([signR, wristR], [THUMB, 0]);
});

test('Somebody else in front of the camera starts anew', () => {
  const { tracker, look, body } = open();
  look([handOf(body, 'Left', { sign: 'fist' })]);
  tracker.restart();
  assert.deepEqual(tracker.follow(UP, PAINTED), { signR: 0, wristR: 0, signL: 0, wristL: 0 });
});

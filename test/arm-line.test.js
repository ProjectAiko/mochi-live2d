import test from 'node:test';
import assert from 'node:assert/strict';
import { apart, limb, STEP, together } from './limbs.js';
import { followArm, towards } from '../src/arm-line.js';

const joint = [500, 600];
const follow = (...pictures) => followArm(together(...pictures), STEP, joint);
const near = (value, wanted, slack, text = '') =>
  assert.ok(Math.abs(value - wanted) <= slack, `${text}: ${value} is not near ${wanted}`);

const arm = limb([joint, [530, 1200]], 50);
const usual = follow(arm);
const things = {
  'a staff that points up': limb([[530, 1190], [730, 700]], 14),
  'a long staff': limb([[700, 640], [480, 1560]], 14),
  'a sword that points down': limb([[530, 1190], [560, 1700]], 14),
  'a sword that points outwards': limb([[530, 1190], [1000, 1220]], 18),
  'an umbrella': [...limb([[530, 1190], [680, 800]], 14), ...limb([[580, 740], [820, 860]], 90)],
  'a ball on a string': [...limb([[530, 1190], [610, 1330]], 4), ...limb([[610, 1370], [610, 1380]], 80)],
};

test('An arm is as long as the way from its shoulder to its fingers, and its hand is at the end', () => {
  near(usual.length, 601 + 25, 12, 'a straight arm');
  near(apart(usual.hand, [527, 1170]), 0, 15, 'its hand');
  assert.ok(usual.arm.length > 0.95 * arm.length, `${usual.arm.length} of ${arm.length} places belong to it`);
  assert.deepEqual([usual.isFolded, usual.corner.sure], [false, 0]);
  const bent = follow(limb([joint, [600, 860], [510, 1160]], 50));
  near(bent.length, 279 + 313 + 25, 20, 'a bent arm');
  near(apart(bent.hand, [519, 1130]), 0, 15, 'the hand of a bent arm');
  assert.deepEqual([bent.isFolded, bent.corner.sure], [false, 1]);
  near(apart(bent.corner.at, [600, 860]), 0, 25, 'its elbow');
  // The shoulder may be next to the arm as well.
  near(followArm(arm, STEP, [450, 600]).length, usual.length + 25, 15, 'a shoulder that is next to the arm');
});

test('Whatever a hand holds does not belong to the arm', () => {
  for (const [name, thing] of Object.entries(things)) {
    const { length, hand, corner, arm: seen, pieces } = follow(arm, thing);
    near(length, usual.length, 30, name);
    near(apart(hand, usual.hand), 0, 40, `the hand with ${name}`);
    assert.equal(corner.sure, 0, name);
    assert.ok(seen.length < 1.1 * arm.length, `${name} is taken for ${seen.length - arm.length} places of the arm`);
    // All of it is known nevertheless.
    assert.equal(pieces.reduce((sum, { members }) => sum + members.length, 0), together(arm, thing).length, name);
  }
  // It may also be longer than the arm.
  const short = limb([joint, [530, 840]], 50);
  near(follow(short, limb([[530, 830], [560, 1200]], 14)).length, follow(short).length, 24, 'a short arm with a sword');
  // Nobody knows where an arm ends that holds something wide, but no arm is longer than this.
  assert.equal(follow(arm, limb([[530, 1190], [545, 1500]], 50)).length, 709);
});

test('Neither dirt nor a gap makes an arm shorter', () => {
  const below = limb([[504, 650], [530, 1200]], 50),
    whole = follow(below);
  near(whole.length, usual.length, 12, 'an arm that begins below its shoulder');
  for (const [name, dirt] of Object.entries({
    'a speck on the shoulder': [[498, 600]],
    'a speck above the shoulder': [[486, 570], [492, 570]],
    'a loose piece of a sleeve': limb([[470, 590], [480, 560]], 24),
    'dust all over': Array.from({ length: 60 }, (_, i) => [300 + ((i * 78) % 480), 480 + 12 * i]),
  })) {
    const { length, hand } = follow(below, dirt);
    near(length, whole.length, 12, name);
    near(apart(hand, whole.hand), 0, 12, `the hand with ${name}`);
  }
  const without = (from, to) => arm.filter(([, y]) => y < from || y > to);
  for (const [name, picture] of Object.entries({
    'the cuff is missing': without(1050, 1074),
    'the elbow is missing': without(820, 890),
    'the upper arm is missing': without(0, 850),
    'most of the upper arm is missing': without(660, 850),
  })) {
    near(follow(picture).length, usual.length, 12, name);
    near(apart(follow(picture).hand, usual.hand), 0, 12, `the hand if ${name}`);
  }
});

test('An arm may be as thin as a line', () => {
  for (const hand of [[530, 1200], [690, 1140]]) {
    const [line, thick] = [5, 50].map((thickness) => follow(limb([joint, hand], thickness)));
    near(line.length, thick.length, 30, `a line to ${hand}`);
    near(apart(line.hand, thick.hand), 0, 24, `the end of a line to ${hand}`);
  }
});

test('Only a place between the shoulder and the hand can be the corner of an elbow', () => {
  // The joint is far down a short arm, so much of the arm is above it.
  const short = limb([[500, 600], [530, 840]], 50);
  for (let down = 0; down <= 102; down += 3) {
    const { corner } = followArm(short, STEP, [500, 600 + down]);
    assert.equal(corner.sure, 0, `a joint that is ${down} pixels further down`);
  }
  // An arm that is bent far below its shoulder, or right next to it, is no arm with an elbow there.
  for (const [corner, hand] of [[[520, 640], [460, 1200]], [[560, 1130], [500, 1200]], [[610, 1040], [560, 1280]]])
    assert.equal(follow(limb([joint, corner, hand], 50)).corner.sure, 0, `a corner at ${corner}`);
});

test('A hand in front of the chest is back at the shoulder', () => {
  for (const hand of [[410, 660], [410, 850], [640, 700]]) {
    const { isFolded } = follow(limb([joint, [560, 900], hand], 50));
    assert.equal(isFolded, true, `a hand at ${hand}`);
  }
  // Only the tips of these fingers are that close, or none of them.
  for (const picture of [limb([joint, [560, 900], [420, 960]], 50), arm]) assert.equal(follow(picture).isFolded, false);
});

test('An arm has a length and a hand, however small or far away its picture is', () => {
  for (const [name, picture] of Object.entries({
    'a single place': [[498, 600]],
    'three places': [[498, 600], [504, 606], [900, 900]],
    'a stub': limb([joint, [504, 640]], 40),
    'a speck with a thread': together(limb([joint, [504, 604]], 30), limb([[504, 606], [506, 660]], 4)),
    'a picture far away': limb([[500, 1700], [530, 2300]], 50),
    'a speck far away': [[498, 2400]],
  })) {
    const { length, hand, corner, arm: seen } = follow(picture);
    for (const value of [length, ...hand, ...corner.at, corner.sure]) assert.ok(Number.isFinite(value), `${name}: ${value}`);
    assert.ok(seen.length > 0, name);
  }
  near(follow(limb([[500, 1700], [530, 2300]], 50)).length, 1100, 24, 'the beginning of a picture far away');
});

test('A direction is as long as one pixel, even if there is no way to go', () => {
  assert.deepEqual(towards([1, 1], [4, 5]), [0.6, 0.8]);
  assert.deepEqual(towards([1, 1], [1, 1]), [0, 0]);
});

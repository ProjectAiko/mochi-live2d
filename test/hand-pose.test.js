import test from 'node:test';
import assert from 'node:assert/strict';
import { handShown, leanOf, mirrorOf } from '../src/hand-pose.js';
import { poseOfSign, SIGNS } from '../src/hands.js';
import { point } from '../src/skeleton.js';
import { apart } from './limbs.js';

const all = () => true;
// A forearm that is painted 35 degrees away from the body.
const shown = (sign, turned, canShow = all) => handShown(sign, turned, 35 + turned, canShow);
const from = (first, last, step = 1) => Array.from({ length: Math.round((last - first) / step) + 1 }, (_, i) => first + i * step);

test('A hand shows its palm to the side, its back in front of the body, and the picture in between', () => {
  assert.deepEqual(shown(0, 0), { id: null, wide: 1 });
  assert.deepEqual(shown(0, 100), { id: 'palm', wide: 1 });
  assert.deepEqual(shown(0, -80), { id: 'palmBack', wide: 1 });
  assert.deepEqual(shown(0, 205), { id: 'palmBack', wide: 1 }, 'over the head');
});

test('A hand keeps its picture and its width where a camera holds it for long', () => {
  const always = (sign, first, last, id) => {
    for (const turned of from(first, last)) {
      const now = shown(sign, turned);
      assert.equal(now.id, id, `${sign} at ${turned}`);
      assert.ok(now.wide > 0.9, `${sign} is ${now.wide} wide at ${turned}`);
    }
  };
  // An arm that hangs down moves with every lean of the body, and with a camera that is not sure.
  always(0, -10, 20, null);
  always(2, -10, 20, 'fistBack');
  // With the hands on the hips, the camera bends the elbows as far as it may.
  always(0, -60, -26, 'palmBack');
  // Whoever waves gets from the side to the head. The hand stays next to it.
  always(0, 60, 185, 'palm');
});

test('A sign turns over with its arm, and shows its back as long as the arm hangs down', () => {
  for (const [i, name] of SIGNS.entries()) {
    assert.deepEqual(shown(i + 1, 100), { id: name, wide: 1 });
    for (const turned of [0, -80, 205]) assert.deepEqual(shown(i + 1, turned), { id: name + 'Back', wide: 1 }, name);
  }
});

test('A sign from the back shows its back wherever the arm points', () => {
  for (const [i, name] of SIGNS.entries())
    for (const turned of from(-90, 230, 10))
      assert.deepEqual(shown(-(i + 1), turned), { id: name + 'Back', wide: 1 }, `${name} ${turned}`);
  const only = (...ids) => (id) => ids.includes(id);
  assert.deepEqual(shown(-2, 100, only('fist')), { id: 'fist', wide: 1 }, 'one side is better than another hand');
  assert.deepEqual(shown(-2, 100, only('palm')), { id: null, wide: 1 });
});

test('A hand is narrowest when it changes its picture, and never jumps to another width', () => {
  for (const sign of [0, 2]) {
    let last = shown(sign, -90);
    const changes = [];
    for (const turned of from(-90, 230, 0.25)) {
      const now = shown(sign, turned);
      assert.ok(now.wide >= 0.35 && now.wide <= 1, `${sign} ${turned}`);
      assert.ok(Math.abs(now.wide - last.wide) < 0.05, `${sign} ${turned} ${last.wide} ${now.wide}`);
      if (now.id !== last.id) changes.push([turned, last.id, now.id, now.wide]);
      last = now;
    }
    const wanted = sign
      ? [[30, 'fistBack', 'fist', 0.35], [197, 'fist', 'fistBack', 0.35]]
      // The hand of the picture and the painted palm are the same side.
      : [[-19, 'palmBack', null, 0.35], [30, null, 'palm', 1], [197, 'palm', 'palmBack', 0.35]];
    assert.deepEqual(changes, wanted);
  }
});

test('A hand with its thumb up leans so that the thumb points up, as far as a wrist can bend', () => {
  // The thumb is at a right angle to the forearm. It is on the upper side of an arm that is level, wherever that points to.
  const off = (turned) => {
    const hand = shown(5, turned),
      lean = leanOf(hand, 35 + turned);
    assert.ok(Math.abs(lean) <= 35, `${turned}`);
    const thumb = 35 + turned + lean + (hand.id === 'thumb' ? 90 : -90);
    return Math.abs(((thumb % 360) + 360) % 360 - 180);
  };
  for (const up of from(80, 135, 5)) assert.ok(off(up - 35) <= 20, `${off(up - 35)} at ${up}`);
  for (const up of from(-130, -80, 5)) assert.ok(off(up - 35) <= 20, `${off(up - 35)} at ${up}`);
  // A forearm that points straight up or lies on the lap is too far away from that, but it gets closer.
  for (const up of [180, -45, 0]) assert.ok(off(up - 35) <= Math.abs(Math.abs(up) - 90) - 30, `${off(up - 35)} at ${up}`);
  for (const id of [null, ...SIGNS.flatMap((name) => [name, name + 'Back'])])
    if (!id?.startsWith('thumb')) for (const up of from(-100, 260, 20)) assert.equal(leanOf({ id, wide: 1 }, up), 0, id);
});

test('A hand with its thumb up never leans another way at once, not even while it turns over', () => {
  const both = ['thumb', 'thumbBack'];
  // Some characters have only one side of it.
  for (const known of [both, ...both.map((id) => [id])]) {
    const canShow = (id) => known.includes(id);
    let last = null;
    for (const turned of from(-140, 230, 0.5)) {
      const lean = leanOf(shown(5, turned, canShow), 35 + turned);
      if (last !== null) assert.ok(Math.abs(lean - last) < 7, `${known} leans from ${last} to ${lean} at ${turned}`);
      last = lean;
    }
  }
});

test('A hand does without the pictures that a character does not have', () => {
  const only = (...ids) => (id) => ids.includes(id);
  for (const turned of from(-90, 230, 5)) {
    // Nothing turns over if both sides are the same picture.
    assert.deepEqual(shown(0, turned, only()), { id: null, wide: 1 });
    assert.deepEqual(shown(3, turned, only('fist')), { id: null, wide: 1 });
    assert.deepEqual(shown(2, turned, only('fist')), { id: 'fist', wide: 1 });
    assert.deepEqual(shown(2, turned, only('fistBack')), { id: 'fistBack', wide: 1 });
  }
  assert.equal(shown(0, 100, only('palmBack')).id, null, 'the hand of the picture is closer to a palm');
  assert.equal(shown(0, -80, only('palm')).id, null);
  assert.equal(shown(0, -80, only('palmBack')).id, 'palmBack');
  // Whoever has only the back sees it turn over to the hand of the picture.
  assert.ok(shown(0, -19, only('palmBack')).wide < 0.4);
});

test('A character without a new sign makes the one that comes closest', () => {
  const only = (...ids) => (id) => ids.includes(id),
    first = only('palm', 'palmBack', 'fist', 'fistBack', 'point', 'pointBack');
  const closest = { ok: 'palm', three: 'palm', four: 'palm', foxSign: 'point', fingerHeart: 'fist', catPaw: 'fist' };
  for (const [name, other] of Object.entries(closest)) {
    const sign = SIGNS.indexOf(name) + 1;
    assert.equal(shown(sign, 100, first).id, other);
    assert.equal(shown(-sign, 100, first).id, other + 'Back');
    assert.equal(shown(sign, 100, only(name, other)).id, name, 'its own picture comes first');
    assert.equal(shown(sign, 100, only()).id, null);
  }
});

test('A sign of the other hand is mirrored, with its wrist and its forearm in place', () => {
  const right = { elbow: [676, 888], at: [505, 1133] },
    left = { elbow: [1066, 887], at: [1240, 1134] },
    mirror = mirrorOf(right, left),
    length = apart(right.at, right.elbow),
    [ux, uy] = [0, 1].map((n) => (left.elbow[n] - left.at[n]) / apart(left.at, left.elbow));
  assert.ok(apart(point(mirror, ...right.at), left.at) < 1e-9);
  assert.ok(apart(point(mirror, ...right.elbow), [left.at[0] + ux * length, left.at[1] + uy * length]) < 1e-9);
  // It keeps its size, and the thumb goes to the other side.
  assert.ok(Math.abs(mirror[0] * mirror[3] - mirror[1] * mirror[2] + 1) < 1e-12);
  const middle = 872.5,
    thumb = point(mirror, 560, 1170);
  assert.ok(apart(thumb, [2 * middle - 560, 1170]) < 4, `${thumb}`);
});

test('The pose of a sign shows the side that it is painted for', () => {
  for (const sign of SIGNS) {
    for (const id of [sign, sign + 'Back']) {
      const { signR, armR = 0, elbowR = 0 } = poseOfSign(id, 'R');
      assert.deepEqual(shown(signR, armR + elbowR), { id, wide: 1 });
    }
  }
});

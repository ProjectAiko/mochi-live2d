import test from 'node:test';
import assert from 'node:assert/strict';
import { createArm } from '../src/tracking-arm.js';
import { measureBody } from '../src/tracking-body.js';
import { HANGING, bodySeen } from './fake-body.js';

const PICTURE = 1 / 30;
const near = (value, wanted, slack, text = '') =>
  assert.ok(Math.abs(value - wanted) <= slack, `${text} ${value} is not near ${wanted}`);

// The numbers of a left arm. `scores` tells how sure the model is about its joints.
function measured(upper, fore, { scores = {}, ...body } = {}) {
  const points = bodySeen({ arms: { Left: { upper, fore } }, ...body });
  for (const [id, visibility] of Object.entries(scores)) points[id] = { ...points[id], visibility };
  const { liftLeft, bendLeft, trustLeft, handLeft } = measureBody(points);
  return { lift: liftLeft, bend: bendLeft, trust: trustLeft, hand: handLeft };
}
const [ELBOW, WRIST] = [13, 15];

// An arm of the character. `show` lets it follow for some seconds, and returns
// where it is at the end of them.
function openArm(rest = HANGING) {
  const follow = createArm();
  return function show(seen, seconds = PICTURE, { picture = PICTURE, each } = {}) {
    let arm;
    for (let i = 0; i < Math.round(seconds / picture); i++) {
      arm = follow(seen, rest, picture);
      each?.(arm);
    }
    return arm;
  };
}
const HIDDEN = { lift: null, bend: null, trust: 0, hand: null };

test('The shoulder and the elbow have an angle each', () => {
  for (const [upper, fore] of [[35, 175], [90, 180], [60, 90], [80, 80], [170, 170], [20, 160]]) {
    const { lift, bend, trust } = measured(upper, fore);
    near(lift, upper, 1e-6, `shoulder of ${upper} ${fore}`);
    near(bend, fore - upper, 1e-6, `elbow of ${upper} ${fore}`);
    if (bend > 1e-6) near(trust, 1, 0.05, `${upper} ${fore}`);
  }
});

test('A forearm in front of the body is not a raised one', () => {
  for (const [name, upper, fore] of [
    ['at the chin', HANGING, 220],
    ['on the other shoulder', 20, 245],
    ['folded', 20, 265],
    ['on the desk', 20, 20],
    ['a little in front', 5, 25],
  ]) {
    const { bend, trust } = measured(upper, fore);
    assert.ok(bend <= 1e-6 || trust < 0.1, `${name}: ${bend} with ${trust}`);
  }
  // A hand at the cheek is just above the shoulder, as it is for a picture with two fingers up.
  assert.ok(measured(10, 193).trust > 0.5);
  // As soon as the elbow goes up, the hand may be in front of the face or above it.
  near(measured(70, 250).trust, 1, 0.05);
});

test('Hands on the hips bend the elbow inwards', () => {
  const { lift, bend, trust } = measured(50, -40);
  near(lift, 50, 1e-6);
  near(bend, -90, 1e-6);
  assert.equal(trust, 1);
});

test('An elbow does not change its side at once', () => {
  // From the hip over the belly and the chest up to the head.
  for (const upper of [HANGING, 45, 90]) {
    const parts = [];
    for (let fore = 0; fore >= -240; fore -= 2) parts.push(measured(upper, fore));
    const steps = parts.slice(1).map(({ bend }, i) => [bend, parts[i].bend]);
    for (const [now, before] of steps)
      assert.ok(Math.sign(now) === Math.sign(before) || Math.abs(now - before) < 25, `${upper}: from ${before} to ${now}`);
    assert.ok(parts[0].bend < 0 && parts.at(-1).bend > 0);
  }
});

test('A hand that is not seen well raises nothing, and one that is not seen at all has no angle', () => {
  const waving = (scores) => measured(35, 175, { scores });
  // The model guesses where a hand is that has left the picture.
  assert.equal(waving({ [WRIST]: 0.55 }).trust, 0);
  assert.equal(waving({ [WRIST]: 0.9 }).trust, 1);
  const { lift, ...forearm } = waving({ [WRIST]: 0.1 });
  near(lift, 35, 1e-6);
  assert.deepEqual(forearm, { bend: null, trust: 0, hand: null });
  assert.deepEqual(waving({ [WRIST]: 0.1, [ELBOW]: 0.1 }), HIDDEN);
  // On the hips it may be less, because nobody would see the mistake.
  assert.equal(measured(50, -40, { scores: { [WRIST]: 0.6 } }).trust, 1);
});

test('A forearm that points to the camera is too short to have an angle', () => {
  const points = bodySeen({ arms: { Left: { upper: 35 } } }),
    { x, y } = points[ELBOW];
  points[WRIST] = { ...points[WRIST], x: x + 0.01, y: y - 0.02 };
  assert.equal(measureBody(points).bendLeft, null);
});

test('An elbow below the picture hangs at the side, and a hand next to the head still counts', () => {
  const { lift, bend, trust } = measured(20, 175, { scores: { [ELBOW]: 0.1 } });
  near(lift, HANGING, 1e-6);
  near(lift + bend, 170, 8);
  near(trust, 1, 0.05);
});

test('Whoever waves next to the head makes the character wave next to its head', () => {
  const arm = openArm()(measured(35, 175), 1);
  // The elbow of the character bends less than that of a person, so its shoulder helps.
  near(arm.bend, 130, 1e-6);
  near(arm.lift, ((175 - 130 - HANGING) * 71) / 78, 1e-6);
  // The closer the hand is to the head the more it helps, but never by more than this.
  const close = openArm()(measured(30, 210), 1);
  near(close.lift, ((70 - HANGING) * 71) / 78, 1e-6);
  const level = openArm()(measured(90, 180), 1);
  near(level.lift, 71, 1e-6);
  near(level.bend, 90, 1e-6);
});

test('A straight arm stays straight', () => {
  for (const upper of [HANGING, 40, 90, 150]) near(openArm()(measured(upper, upper), 1).bend, 0, 1e-6, `${upper}`);
});

test('A hand in front of the body leaves the arm alone', () => {
  const show = openArm();
  for (const [upper, fore] of [[HANGING, 220], [20, 265], [20, 20], [20, -60]]) {
    const { lift, bend } = show(measured(upper, fore), 1);
    near(lift, ((upper - HANGING) * 71) / 78, 1e-6, `${upper} ${fore}`);
    near(bend, 0, 1e-6, `${upper} ${fore}`);
  }
});

test('The elbow turns in only once the arm is off the body', () => {
  const show = openArm();
  near(show(measured(50, -40)).bend, -90, 1e-6);
  near(show(measured(HANGING + 5, -40)).bend, 0, 1e-6);
  const between = show(measured(HANGING + 20, -40)).bend;
  assert.ok(between < -20 && between > -60, `${between}`);
  // Whoever always sits with the elbows out is not taken for somebody with the hands on the hips.
  near(openArm(40)(measured(45, -40), 1).bend, 0, 1e-6);
});

test('Waving does not make the arm flap', () => {
  const show = openArm();
  show(measured(40, 170), 0.5);
  const lifts = [],
    bends = [];
  // Three waves in two seconds. The hand gets to the side of the head and in front of the neck.
  for (let i = 0; i < 60; i++) {
    const { lift, bend } = show(measured(40, 195 + 35 * Math.sin(i * PICTURE * 3 * Math.PI)));
    lifts.push(lift);
    bends.push(bend);
  }
  assert.ok(Math.min(...bends) > 80, `the hand comes down to ${Math.min(...bends)}`);
  // The shoulder is never quicker than the hand, which moves by 11 degrees.
  const steps = lifts.slice(1).map((lift, i) => Math.abs(lift - lifts[i]));
  assert.ok(Math.max(...steps) < 11, `a step of ${Math.max(...steps)} degrees`);
  assert.ok(Math.max(...lifts) - Math.min(...lifts.slice(20)) < 20, 'and it stays up between two waves');
});

test('The forearm goes up and down in a moment, and not at once', () => {
  const show = openArm(),
    bends = [];
  const each = ({ bend }) => bends.push(bend);
  show(measured(35, 175), 0.4, { each });
  assert.ok(bends.filter((bend) => bend > 5 && bend < 125).length >= 2, 'it is seen on its way up');
  near(bends.at(-1), 130, 1e-6);
  bends.length = 0;
  // The hand gets in front of the body.
  show({ ...measured(35, 175), trust: 0, hand: 0 }, 0.8, { each });
  assert.ok(bends[0] > 100 && bends.filter((bend) => bend > 5 && bend < 125).length >= 5, 'and on its way down');
  near(bends.at(-1), 0, 1e-6);
});

test('A forearm comes down from where it was, and not to where the model thinks that a lost hand is', () => {
  const show = openArm(),
    bends = [show(measured(35, 175), 1).bend];
  // It likes to guess that a hand beyond the edge of the picture hangs down.
  show(measured(20, 35), 0.8, { each: ({ bend }) => bends.push(bend) });
  const steps = bends.slice(1).map((bend, i) => Math.abs(bend - bends[i]));
  assert.ok(Math.max(...steps) < 15, `a step of ${Math.max(...steps)} degrees`);
  near(bends.at(-1), 0, 1e-6);
});

test('The forearm does not fold in while the shoulder comes down', () => {
  for (const [upper, fore] of [[90, 90], [80, 180], [60, 200]]) {
    const show = openArm(),
      bends = [];
    show(measured(upper, fore), 1);
    // The hand gets in front of the chest.
    const { lift } = show(measured(15, 220), 2, { each: ({ bend }) => bends.push(bend) });
    assert.ok(Math.min(...bends) > -1e-6, `${upper} ${fore}: in by ${Math.min(...bends)} degrees`);
    near(lift, ((15 - HANGING) * 71) / 78, 1, `${upper} ${fore}`);
  }
  // An arm that was straight has nothing to sink from.
  const show = openArm();
  show(measured(90, 90), 1);
  near(show(measured(15, 220)).lift, ((15 - HANGING) * 71) / 78, 1e-6);
});

test('One wrong picture changes nothing, however few there are', () => {
  for (const picture of [1 / 30, 1 / 10, 1 / 3, 2]) {
    const show = openArm(),
      look = (seen) => show(seen, picture, { picture });
    for (let i = 0; i < 5; i++) look(measured(HANGING, HANGING));
    look(measured(HANGING, 170));
    near(look(measured(HANGING, HANGING)).bend, 0, 1e-6, `raised, ${picture}`);
    look(measured(35, 175));
    assert.ok(show(measured(35, 175), Math.max(picture, 0.4), { picture }).bend > 100, `${picture} seconds`);
    look(measured(35, 255));
    assert.ok(look(measured(35, 175)).bend > 90, `lowered, ${picture}`);
  }
});

test('A hand next to the head may be hidden for a moment', () => {
  const waving = measured(40, 180),
    withoutHand = { ...waving, bend: null, trust: 0, hand: null };
  for (const [name, hidden] of [['the hand', withoutHand], ['the whole arm', HIDDEN]]) {
    const show = openArm();
    // The shoulder helps, and is on its way down.
    show(measured(40, 225), 1);
    const { lift } = show(waving, 0.1),
      without = show(hidden);
    assert.ok(lift - without.lift < 2, `without ${name} the shoulder drops by ${lift - without.lift}`);
    // Somebody who waves passes the edge of the picture, and comes back.
    const bends = [];
    show(hidden, 0.4, { each: ({ bend }) => bends.push(bend) });
    assert.ok(Math.min(...bends) > 90, `without ${name} the elbow gets to ${Math.min(...bends)}`);
    assert.ok(show(waving).bend > 90, name);
  }
});

test('A hand that leaves the picture lets the forearm down, and a hidden arm waits for a moment', () => {
  const show = openArm(),
    waving = measured(35, 175),
    { lift } = show(waving, 1),
    lowered = show({ ...waving, bend: null, trust: 0, hand: null }, 1.5);
  near(lowered.bend, 0, 1);
  near(lowered.lift, ((35 - HANGING) * 71) / 78, 1);
  // Nobody can tell where a hidden arm is, so it goes back to rest.
  show(waving, 1);
  near(show(HIDDEN, 0.1).lift, lift, 1e-6);
  const parts = [];
  show(HIDDEN, 3, { each: (arm) => parts.push(arm) });
  for (const key of ['lift', 'bend']) {
    assert.ok(parts.every((arm, i) => !i || arm[key] <= parts[i - 1][key] + 1e-9), `${key} never goes up again`);
    near(parts.at(-1)[key], 0, 1.5, key);
  }
  // And it does not start with an old hand once it is back.
  near(show(measured(HANGING, 220)).bend, 0, 1);
});

test('While the hand is next to the head the shoulder sinks slowly', () => {
  const openArmAfter = (seconds) => {
    const show = openArm();
    show(measured(40, 225), 1);
    return show(measured(40, 180), seconds);
  };
  const show = openArm(),
    high = show(measured(40, 225), 1).lift;
  const low = openArm()(measured(40, 180), 1).lift;
  assert.ok(high - low > 15, `${high} and ${low}`);
  assert.ok(high - show(measured(40, 180), 0.25).lift < (high - low) * 0.35);
  near(show(measured(40, 180), 4).lift, low, 1, 'it gets there in the end');
  // A slow computer gets to the same place in the same time.
  const slow = openArm();
  slow(measured(40, 225), 1);
  near(slow(measured(40, 180), 0.5, { picture: 0.25 }).lift, openArmAfter(0.5).lift, 1e-6);
  // An arm that is straight goes down as it is.
  show(measured(110, 110));
  near(show(measured(90, 90)).lift, 71, 1e-6);
});

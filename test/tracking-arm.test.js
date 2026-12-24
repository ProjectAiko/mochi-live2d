import test from 'node:test';
import assert from 'node:assert/strict';
import { HIDDEN, createArm } from '../src/tracking-arm.js';
import { measureBody } from '../src/tracking-body.js';
import { HANGING, bodySeen } from './fake-body.js';

const PICTURE = 1 / 30;
const near = (value, wanted, slack, text = '') =>
  assert.ok(Math.abs(value - wanted) <= slack, `${text} ${value} is not near ${wanted}`);

const [SHOULDER, ELBOW, WRIST] = [11, 13, 15];
const SIZE = 0.24,
  ASPECT = 0.75;

// The numbers of a left arm.
const leftOf = (points) => {
  const body = measureBody(points);
  return Object.fromEntries(Object.keys(HIDDEN).map((key) => [key, body[key + 'Left']]));
};
// `scores` tells how sure the model is about its joints.
function measured(upper, fore, { scores = {}, ...body } = {}) {
  const points = bodySeen({ arms: { Left: { upper, fore } }, ...body });
  for (const [id, visibility] of Object.entries(scores)) points[id] = { ...points[id], visibility };
  return leftOf(points);
}
// The elbow and the hand at these places: outwards from the shoulder and down, by the width of the shoulders.
function placed(elbow, hand) {
  const points = bodySeen({ size: SIZE, aspect: ASPECT }),
    { x, y } = points[SHOULDER];
  for (const [id, [out, down]] of [[ELBOW, elbow], [WRIST, hand]])
    points[id] = { x: x + out * SIZE, y: y + (down * SIZE) / ASPECT, z: 0, visibility: 1 };
  return leftOf(points);
}

// An arm of the character. `show` lets it follow for some seconds, and returns
// where it is at the end of them.
function openArm({ rest = HANGING, painted } = {}) {
  const follow = createArm();
  return function show(seen, seconds = PICTURE, { picture = PICTURE, each } = {}) {
    let arm;
    for (let i = 0; i < Math.round(seconds / picture); i++) {
      arm = follow(seen, rest, picture, painted);
      each?.(arm);
    }
    return arm;
  };
}
// The noise of a camera: numbers around 0, and the same ones in every run.
function diceFrom(seed) {
  const next = () => (seed = (seed * 48271) % 2147483647) / 2147483647;
  return () => Math.sqrt(-2 * Math.log(next())) * Math.cos(2 * Math.PI * next());
}
// Where the forearm of the character points. That of Aiko is painted off the body by this much.
const directionOf = ({ lift, bend }, painted = 35) => painted + lift + bend;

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

test('Hands on the hips bend the elbow inwards, as far as the character can', () => {
  const { lift, bend, trust } = measured(50, -40);
  near(lift, 50, 1e-6);
  near(bend, -60, 1e-6);
  assert.equal(trust, 1);
});

test('A hand that is held towards the camera is up, although its forearm looks short', () => {
  for (const [elbow, hand] of [[[0.45, 0.4], [0.5, 0.15]], [[0.4, 0.6], [0.45, 0.25]], [[0.3, 0.45], [0.2, 0.1]]]) {
    const { lift, bend, trust } = placed(elbow, hand);
    near(lift, HANGING, 6, `${hand}`);
    assert.ok(trust > 0.5 && bend > 110, `${hand}: ${bend} with ${trust}`);
  }
  // An elbow that is level is where it seems to be.
  near(placed([0.75, 0], [0.85, 0.05]).lift, 90, 1e-6);
});

test('The shorter a forearm looks, the less its direction counts', () => {
  const [long, short] = [0.6, 0.38].map((length) => placed([0.75, 0], [0.75, -length]));
  near(long.trust, 1, 0.05);
  assert.ok(short.trust < 0.5 && short.bend > 60, `${short.trust}`);
  // One that hardly has a direction does not tell either that the hand is low, while that is next to the chest.
  assert.deepEqual([0.32, 0.6].map((length) => placed([0.4, 0.1], [0.38, 0.1 + length]).isLow), [false, true]);
});

test('A hand that seems to be just above the lower edge of the picture has to be seen well', () => {
  const at = (above, visibility) => {
    const { y } = bodySeen({ arms: { Left: { upper: 35, fore: 175 } } })[WRIST];
    return measured(35, 175, { y: 0.8 + 1 - above - y, scores: { [WRIST]: visibility } });
  };
  // This is where the model puts one that is below the picture, and then it is not so sure.
  for (const above of [0.1, 0.15, 0.2]) {
    assert.deepEqual([at(above, 0.8).trust, at(above, 0.8).isSeen], [0, false], `${above}`);
    near(at(above, 0.97).trust, 1, 0.05, `${above}`);
  }
  // Further up it is no guess, and a hand can still be seen when its wrist has just left the picture.
  for (const above of [0.5, -0.02]) assert.ok(at(above, 0.8).trust > 0.5, `${above}`);
});

test('A hand is low once its forearm points down, or below the chest if it is not far out at the side', () => {
  for (const [upper, fore, isLow] of [
    [HANGING, HANGING, true], [20, 35, true], [90, 20, true], [50, -40, true], [HANGING, 290, true],
    [HANGING, 175, false], [HANGING, 220, false], [35, 120, false], [90, 90, false], [90, 180, false],
    [30, 70, false], [HANGING, 85, false], [45, 60, false],
  ]) assert.equal(measured(upper, fore).isLow, isLow, `${upper} ${fore}`);
  // Nobody knows that of a hand that cannot be seen.
  assert.equal(measured(HANGING, HANGING, { scores: { [WRIST]: 0.5 } }).isLow, false);
});

test('A hand that is not seen well raises nothing, and one that is not seen at all has no angle', () => {
  const waving = (scores) => measured(35, 175, { scores });
  // The model guesses where a hand is that has left the picture.
  assert.equal(waving({ [WRIST]: 0.55 }).trust, 0);
  assert.equal(waving({ [WRIST]: 0.9 }).trust, 1);
  const { lift, ...forearm } = waving({ [WRIST]: 0.1 });
  near(lift, 35, 1e-6);
  assert.deepEqual({ lift: null, ...forearm }, HIDDEN);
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

test('The raised forearm of the character points where that of the person does, however it is painted', () => {
  for (const painted of [35, 5, 45])
    for (const [upper, fore] of [[35, 175], [20, 150], [40, 110], [90, 180], [30, 70]]) {
      const arm = openArm({ painted })(measured(upper, fore), 1);
      near(directionOf(arm, painted), fore, 1e-6, `${upper} ${fore}, painted at ${painted}`);
    }
  near(directionOf(openArm()(measured(35, 175), 1)), 175, 1e-6, 'Aiko is the usual one');
});

test('A raised forearm points no further over the head than its hand can be next to it', () => {
  for (const fore of [225, 240, 250]) near(directionOf(openArm()(measured(85, fore), 1)), 225, 1, `${fore}`);
});

test('The shoulder helps a hand that is next to the head', () => {
  // The elbow of the character bends less than that of a person.
  const arm = openArm()(measured(30, 200), 1);
  near(arm.bend, 130, 1e-6);
  near(directionOf(arm), 200, 1e-6);
  // The closer the hand is to the head the more it helps, but never by more than this.
  const close = openArm()(measured(40, 225), 1);
  near(close.lift, 53, 1e-6);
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
  near(show(measured(50, -40)).bend, -60, 1e-6);
  near(show(measured(HANGING + 5, -40)).bend, 0, 1e-6);
  near(show(measured(HANGING + 20, -40)).bend, -30, 1e-6);
  // Whoever always sits with the elbows out is not taken for somebody with the hands on the hips.
  near(openArm({ rest: 40 })(measured(45, -40), 1).bend, 0, 1e-6);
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
  show(measured(20, 175), 0.4, { each });
  assert.ok(bends.filter((bend) => bend > 5 && bend < 125).length >= 2, 'it is seen on its way up');
  near(bends.at(-1), 130, 1e-6);
  bends.length = 0;
  show(measured(20, 35), 0.8, { each });
  assert.ok(bends[0] > 100 && bends.filter((bend) => bend > 5 && bend < 125).length >= 5, 'and on its way down');
  near(bends.at(-1), 0, 1e-6);
});

test('A forearm that was up never jumps, wherever the hand goes', () => {
  // To the side of the body, onto the hip and out of the picture
  for (const [next, bend] of [[measured(20, 35), 0], [measured(50, -40), -60], [HIDDEN, 0]]) {
    const show = openArm(),
      bends = [show(measured(35, 175), 1).bend];
    show(next, 1.6, { each: (arm) => bends.push(arm.bend) });
    const steps = bends.slice(1).map((now, i) => Math.abs(now - bends[i]));
    assert.ok(Math.max(...steps) < 15, `to ${bend}: a step of ${Math.max(...steps)} degrees`);
    near(bends.at(-1), bend, 1, 'the end');
  }
});

test('A forearm that turns from the hip over the belly up to the head, and back, never jumps', () => {
  for (const upper of [HANGING, 45, 90]) {
    const show = openArm(),
      bends = [];
    // There and back in five seconds
    for (let i = 0; i <= 150; i++) bends.push(show(measured(upper, -120 + 120 * Math.cos((i * Math.PI) / 75))).bend);
    const steps = bends.slice(1).map((now, i) => Math.abs(now - bends[i]));
    assert.ok(Math.max(...steps) < 25, `${upper}: a step of ${Math.max(...steps)} degrees`);
    assert.ok(Math.max(...bends) > 100, `${upper}: only up to ${Math.max(...bends)}`);
  }
});

test('An arm that is held still comes to rest, wherever that is', () => {
  for (const picture of [1 / 30, 1 / 3])
    for (let upper = 0; upper <= 150; upper += 10)
      for (let fore = -90; fore <= 260; fore += 10) {
        const show = openArm(),
          seen = measured(upper, fore),
          bends = [];
        show(seen, 2, { picture });
        show(seen, 3, { picture, each: ({ bend }) => bends.push(bend) });
        const moved = Math.max(...bends) - Math.min(...bends);
        assert.ok(moved < 1, `${upper} ${fore}, every ${picture} seconds: by ${moved} degrees`);
      }
});

test('A hand that is hardly raised does not go up and down for minutes', () => {
  const dice = diceFrom(3);
  for (const [upper, fore] of [[95, -65], [135, -45], [55, -85], [35, 230]]) for (const noise of [0.002, 0.004]) {
    const [follow, points] = [createArm(), bodySeen({ arms: { Left: { upper, fore } } })],
      shaken = () => leftOf(points.map((p) => ({ ...p, x: p.x + noise * dice(), y: p.y + noise * dice() })));
    for (let i = 0; i < 20; i++) follow(measured(90, 180), HANGING, 0.1);
    let [isUp, turns] = [true, 0];
    for (let i = 0; i < 1200; i++) {
      const { bend } = follow(shaken(), HANGING, 0.1),
        is = isUp ? bend > 20 : bend > 60;
      if (is !== isUp) turns++;
      isUp = is;
    }
    assert.ok(turns < 2, `${upper} ${fore} turns ${turns} times with ${noise}`);
  }
});

test('An arm that is stretched out and bent again is followed all the way', () => {
  const show = openArm(),
    bends = [show(measured(35, 175), 1).bend];
  let arm;
  // There and back in two seconds. The hand gets a little below the elbow.
  for (let i = 0; i <= 60; i++) {
    const out = (1 - Math.cos((i * Math.PI) / 30)) / 2;
    arm = show(measured(35 + 55 * out, 175 - 90 * out));
    bends.push(arm.bend);
  }
  const steps = bends.slice(1).map((now, i) => Math.abs(now - bends[i]));
  assert.ok(Math.max(...steps) < 10, `a step of ${Math.max(...steps)} degrees`);
  near(Math.min(...bends), 0, 1e-6, 'straight');
  near(directionOf(arm), 175, 1e-6, 'and back');
});

test('A forearm that points to the camera keeps its direction, and the shoulder goes on', () => {
  const show = openArm();
  show(measured(35, 175), 1);
  const pointing = placed([0.75, 0], [0.72, -0.05]);
  assert.deepEqual([pointing.bend, pointing.isSeen, pointing.isLow], [null, true, false]);
  const arm = show(pointing, 1);
  near(arm.lift, 71, 1e-6);
  near(directionOf(arm), 175, 1e-6);
});

test('The forearm does not fold in while the shoulder comes down', () => {
  for (const [upper, fore] of [[90, 90], [80, 180], [60, 200]]) {
    const show = openArm(),
      bends = [];
    show(measured(upper, fore), 1);
    // The hand goes down in front of the body.
    const { lift } = show(measured(15, 290), 2, { each: ({ bend }) => bends.push(bend) });
    assert.ok(Math.min(...bends) > -1e-6, `${upper} ${fore}: in by ${Math.min(...bends)} degrees`);
    near(lift, ((15 - HANGING) * 71) / 78, 1, `${upper} ${fore}`);
  }
  // One that was above the head is far from where it has to be now.
  const [high, inwards] = [openArm(), []];
  high(measured(165, 195), 1);
  high(measured(0, 120), 1, { each: ({ bend }) => inwards.push(bend) });
  assert.ok(Math.min(...inwards) > -1e-6, `in by ${Math.min(...inwards)} degrees`);
  // An arm that was straight has nothing to sink from.
  const show = openArm();
  show(measured(90, 90), 1);
  near(show(measured(15, 220)).lift, ((15 - HANGING) * 71) / 78, 1e-6);
});

test('One wrong picture changes nothing, however few there are', () => {
  for (const picture of [1 / 30, 1 / 10, 1 / 3, 2, 3]) {
    const show = openArm(),
      look = (seen) => show(seen, picture, { picture });
    for (let i = 0; i < 5; i++) look(measured(HANGING, HANGING));
    look(measured(HANGING, 170));
    near(look(measured(HANGING, HANGING)).bend, 0, 1e-6, `raised, ${picture}`);
    look(measured(35, 175));
    assert.ok(show(measured(35, 175), Math.max(picture, 0.4), { picture }).bend > 100, `${picture} seconds`);
    for (const wrong of [measured(35, 255), measured(HANGING, HANGING), measured(50, -40), HIDDEN]) {
      assert.ok(look(wrong).bend > 90, `lowered, ${picture}`);
      near(directionOf(look(measured(35, 175))), 175, 1e-6, `lowered afterwards, ${picture}`);
    }
  }
});

test('A forearm turns once its hand has been up or down for a moment, and not before', () => {
  const [up, low] = [measured(HANGING, 175), measured(HANGING, HANGING)],
    show = openArm();
  show(low, 1);
  // The first picture of a camera with 30 of them only starts the clock.
  assert.equal(show(up, 2 * PICTURE).bend, 0);
  assert.ok(show(up).bend > 0);
  const { bend } = show(up, 1);
  assert.equal(show(low, 3 * PICTURE).bend, bend);
  assert.ok(show(low, 2 * PICTURE).bend < bend);
});

test('A forearm that has just begun to turn does not turn back for one wrong picture', () => {
  const [up, low] = [measured(HANGING, 175), measured(HANGING, HANGING)];
  for (const picture of [1 / 30, 1 / 10, 1 / 3]) {
    const show = openArm(),
      look = (seen) => show(seen, picture, { picture }).bend;
    show(low, 1, { picture });
    let bend = 0;
    for (let i = 0; i < 9 && !bend; i++) bend = look(up);
    assert.ok(bend > 0 && look(low) >= bend, `on its way up, ${picture}`);
    const highest = show(up, 1, { picture }).bend;
    for (let i = 0; i < 9 && (!i || bend === highest); i++) bend = look(low);
    assert.ok(bend < highest && look(up) <= bend, `on its way down, ${picture}`);
  }
});

test('A hand that waves past the edge of the picture stays up', () => {
  const show = openArm(),
    // The model still has a guess about it then, somewhere below.
    lost = measured(20, 15, { scores: { [WRIST]: 0.4 } }),
    bends = [];
  show(measured(35, 175), 0.5);
  for (let i = 0; i < 90; i++) {
    // Twice in a second it is gone for a third of a second.
    const seen = i % 15 < 5 ? measured(35, 160 + 6 * (i % 15)) : lost;
    bends.push(show(seen).bend);
  }
  assert.ok(Math.min(...bends) > 100, `the hand comes down to ${Math.min(...bends)}`);
});

test('A raised hand may move as quickly as in jumping jacks', () => {
  // From above the head down to the side in a third of a second, and up again.
  for (const [picture, most] of [[1 / 30, 45], [1 / 15, 55]]) {
    const show = openArm(),
      steps = [];
    let { lift: before } = show(measured(165, 200), 1, { picture });
    for (let t = 0; t <= 1; t += picture) {
      const share = 0.5 + 0.5 * Math.cos(3 * Math.PI * t),
        { lift } = show(measured(15 + 150 * share, 15 + 185 * share), picture, { picture });
      steps.push(Math.abs(lift - before));
      before = lift;
    }
    assert.ok(Math.max(...steps) < most, `${Math.max(...steps)} degrees at once`);
  }
});

test('It takes less to stay up than to get there', () => {
  const dim = measured(HANGING, 175, { scores: { [WRIST]: 0.71 } }),
    [raised, never] = [openArm(), openArm()];
  raised(measured(HANGING, 175), 1);
  near(directionOf(raised(dim, 5)), 175, 1);
  assert.equal(never(dim, 5).bend, 0);
});

test('A raised hand is only followed while it is clearly raised', () => {
  for (const [name, hand] of [
    ['at the chin', measured(HANGING, 220)],
    ['not seen well', measured(20, 120, { scores: { [WRIST]: 0.66 } })],
  ]) {
    const show = openArm(),
      before = directionOf(show(measured(HANGING, 175), 1));
    near(directionOf(show(hand, 1)), before, 5, name);
  }
});

test('A lost hand does not count wherever the model puts it', () => {
  const [show, bends] = [openArm(), []];
  const { bend: before } = show(measured(20, 175), 1);
  // It often is straight below the elbow then.
  show(measured(20, 15, { scores: { [WRIST]: 0.55 } }), 0.4, { each: ({ bend }) => bends.push(bend) });
  near(Math.min(...bends), before, 3);
});

test('A hand that is lost and then seems to be low has to be low for a moment', () => {
  const [picture, low, bends] = [0.11, measured(HANGING, HANGING), []];
  const show = openArm(),
    look = { picture, each: ({ bend }) => bends.push(bend) };
  const { bend: before } = show(measured(20, 175), 1, { picture });
  for (const seen of [HIDDEN, low, measured(20, 175)]) show(seen, picture, look);
  near(Math.min(...bends), before, 3);
  // One that is low in the next pictures, too, comes down soon.
  show(HIDDEN, picture, { picture });
  near(show(low, 0.8, { picture }).bend, 0, 1e-6);
});

test('One wrong picture before a raised hand is lost does not bring it down', () => {
  for (const picture of [1 / 30, 1 / 10]) for (const wrong of [placed([0.2, 0.6], [0.5, 0.5]), measured(HANGING, HANGING)]) {
    const [show, bends] = [openArm(), []],
      look = { picture, each: ({ bend }) => bends.push(bend) };
    const { bend: before } = show(measured(HANGING, 175), 1, { picture });
    show(wrong, picture, look);
    show(HIDDEN, 0.3, look);
    show(measured(HANGING, 175), picture, look);
    near(Math.min(...bends), before, 12, `${picture}`);
  }
});

test('A hand in front of the chest stays where it was before, up or down', () => {
  const chest = measured(20, 245);
  const [up, down] = [175, 20].map((fore) => {
    const show = openArm(),
      bends = [];
    show(measured(20, fore), 1);
    show(chest, 1, { each: ({ bend }) => bends.push(bend) });
    return bends;
  });
  assert.ok(Math.min(...up) > 120, `it comes down to ${Math.min(...up)}`);
  near(Math.max(...down), 0, 1e-6);
});

test('A raised arm does not stay up for a hand that rests somewhere else', () => {
  for (const [name, hand] of [
    ['at the chin', measured(HANGING, 220)],
    ['on the chest', measured(20, 265)],
    ['not seen well', measured(HANGING, 70, { scores: { [WRIST]: 0.66 } })],
    ['towards the camera', placed([0.15, 0.6], [0.2, 0.5])],
  ]) for (const picture of [1 / 30, 1 / 10, 1 / 2]) {
    const [show, never] = [openArm(), openArm()];
    show(measured(90, 180), 2, { picture });
    // Whoever only passes there keeps the hand up.
    const { lift, bend } = show(hand, 1, { picture });
    assert.ok(directionOf({ lift, bend }) > 150, `${name}: ${lift + bend} after a second`);
    const [now, wanted] = [show, never].map((follow) => follow(hand, 3, { picture }));
    for (const key of ['lift', 'bend']) near(now[key], wanted[key], 1, `${name} ${picture} ${key}`);
  }
  // One that hangs at the side takes the forearm along.
  const show = openArm();
  show(measured(90, 180), 2);
  near(directionOf(show(measured(0, 55), 4)), 55, 3);
});

test('The shoulder comes down together with that of the person', () => {
  for (const [picture, most] of [[1 / 30, 6], [1 / 10, 15]]) {
    for (const [upper, fore] of [[HANGING, HANGING], [HANGING, 225]]) {
      const show = openArm(),
        steps = [];
      let { lift: before } = show(measured(90, 180), 1, { picture });
      for (let t = 0; t <= 1.5; t += picture) {
        const share = Math.min(1, t),
          { lift } = show(measured(90 + (upper - 90) * share, 180 + (fore - 180) * share), picture, { picture });
        steps.push(Math.abs(lift - before));
        before = lift;
      }
      assert.ok(Math.max(...steps) < most, `${upper} ${fore}: ${Math.max(...steps)} degrees at once`);
    }
  }
});

test('A hand next to the head may be hidden for a moment', () => {
  const waving = measured(40, 180),
    withoutHand = { ...HIDDEN, lift: waving.lift };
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

test('A raised hand that is lost waits to be seen again, unless it was on its way down', () => {
  const waitingAfter = (seen, pictures) => {
    const show = openArm();
    let passed = 0;
    show(measured(HANGING, 175), 1);
    for (show(seen, pictures * PICTURE); passed < 5 && show(HIDDEN).bend > 60; passed += PICTURE);
    return passed;
  };
  const above = waitingAfter(measured(HANGING, 175), 6);
  assert.ok(above > 0.6 && above < 1.2, `${above} seconds from the shoulder`);
  // Two pictures of it are enough.
  const below = waitingAfter(measured(HANGING, 110), 2);
  assert.ok(below < 0.4, `${below} seconds from the chest`);
});

test('Without its hand a forearm comes down, and an arm that is hidden goes back to rest', () => {
  const show = openArm(),
    waving = measured(35, 175);
  show(waving, 1);
  const lowered = show({ ...HIDDEN, lift: waving.lift }, 3);
  near(lowered.bend, 0, 1);
  near(lowered.lift, ((35 - HANGING) * 71) / 78, 1);
  // Nobody can tell where a hidden arm is.
  const { lift } = show(waving, 1);
  near(show(HIDDEN, 0.1).lift, lift, 1e-6);
  const parts = [];
  show(HIDDEN, 4, { each: (arm) => parts.push(arm) });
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
    return show(measured(40, 195), seconds);
  };
  const show = openArm(),
    high = show(measured(40, 225), 1).lift;
  const low = openArm()(measured(40, 195), 1).lift;
  assert.ok(high - low > 15, `${high} and ${low}`);
  assert.ok(high - show(measured(40, 195), 0.25).lift < (high - low) * 0.35);
  near(show(measured(40, 195), 4).lift, low, 1, 'it gets there in the end');
  // A slow computer gets to the same place in the same time.
  const slow = openArm();
  slow(measured(40, 225), 1);
  near(slow(measured(40, 195), 0.5, { picture: 0.25 }).lift, openArmAfter(0.5).lift, 1e-6);
  // An arm that is straight goes down as it is.
  show(measured(110, 110), 0.2);
  near(show(measured(90, 90), 0.2).lift, 71, 1e-6);
});

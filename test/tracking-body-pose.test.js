import test from 'node:test';
import assert from 'node:assert/strict';
import { measureBody } from '../src/tracking-body.js';
import { createBodyTracker } from '../src/tracking-body-pose.js';
import { HANGING, bodySeen } from './fake-body.js';

const PICTURE = 1 / 30;
const near = (value, wanted, slack, text = '') =>
  assert.ok(Math.abs(value - wanted) <= slack, `${text} ${value} is not near ${wanted}`);
const seen = (body) => (body ? measureBody(bodySeen(body), body.aspect) : null);

// A tracker that already knows how somebody sits. `show` lets the camera see a
// body for some seconds and returns what the character does at the end of them.
function openTracker({ rest = {}, options = { bodyGain: 1 } } = {}) {
  const tracker = createBodyTracker();
  const show = (body, seconds = PICTURE, each) => {
    for (let i = 0; i < Math.round(seconds / PICTURE); i++) {
      tracker.step(seen(body), options, PICTURE);
      each?.(tracker.pose);
    }
    return tracker.pose;
  };
  show(rest, 1);
  return { tracker, show, options };
}
// The upper arm of the character stops here, and its forearm goes on to where the arm of the person points.
const HIGHEST = 45;
const reach = (pose, side = 'R') => pose['arm' + side] + pose['elbow' + side];
const arms = (Left, Right = Left) => ({ arms: { Left: { upper: Left }, Right: { upper: Right } } });

test('Whoever sits as usual leaves the character at rest', () => {
  for (const rest of [{}, { lean: 4 }, arms(30, 18), { size: 0.1, hasHips: false }, { nod: 0.05 }]) {
    const pose = openTracker({ rest }).show(rest);
    assert.deepEqual(Object.keys(pose).sort(), ['armL', 'armR', 'elbowL', 'elbowR', 'lean', 'shrugL', 'shrugR']);
    for (const [key, value] of Object.entries(pose)) near(value, 0, 1e-6, `${JSON.stringify(rest)} ${key}`);
  }
});

test('Somebody who only wants the body to follow gets the same lean, and no arms', () => {
  const doing = { lean: 5, ...arms(90, HANGING) },
    [both, body] = [true, false].map((hasArms) => openTracker({ options: { bodyGain: 1, arms: hasArms } }).show(doing, 1));
  assert.ok(both.armR > 40);
  assert.deepEqual(Object.keys(body).sort(), ['lean', 'shrugL', 'shrugR']);
  for (const [key, value] of Object.entries(body)) assert.equal(value, both[key], key);
});

test('Nothing moves before it is known how somebody sits', () => {
  const tracker = createBodyTracker();
  tracker.step(seen({ lean: 5 }), { bodyGain: 1 }, PICTURE);
  assert.equal(tracker.pose, null);
});

test('A slow computer gets to know somebody about as soon as a quick one', () => {
  for (const [picture, most] of [[1 / 60, 0.6], [1 / 30, 0.6], [1 / 2, 1.5]]) {
    const tracker = createBodyTracker();
    let passed = 0;
    for (; !tracker.pose; passed += picture) tracker.step(seen({ lean: 3 }), { bodyGain: 1 }, passed && picture);
    assert.ok(passed >= 0.4 && passed <= most + picture, `${passed} seconds with a picture every ${picture}`);
    // What was before the last moment does not count for a calibration.
    for (let i = 0; i < 4; i++) tracker.step(seen({ lean: 7 }), { bodyGain: 1 }, Math.max(picture, 0.2));
    tracker.calibrate();
    tracker.step(seen({ lean: 7 }), { bodyGain: 1 }, picture);
    near(tracker.pose.lean, 0, 1e-6);
  }
});

test('Somebody who is still on the way to the chair is not at rest yet', () => {
  for (const comes of [
    // The model may start with a part of somebody, which looks like coming closer.
    (left) => ({ size: 0.24 - left * 0.06, lean: left * 8 }),
    (left) => ({ x: 0.5 + left * 0.3, lean: left * 8 }),
    (left) => ({ y: 0.8 - left * 0.3 }),
  ]) {
    const tracker = createBodyTracker();
    for (let i = 0; i < 60; i++) {
      tracker.step(seen(comes((60 - i) / 30)), { bodyGain: 1 }, PICTURE);
      assert.equal(tracker.pose, null, `${comes} ${i}`);
    }
    for (let i = 0; i < 20; i++) tracker.step(seen({}), { bodyGain: 1 }, PICTURE);
    near(tracker.pose?.lean, 0, 1e-6, String(comes));
  }
});

test('Somebody who never sits still is followed after a few seconds as well', () => {
  const tracker = createBodyTracker();
  let passed = 0;
  for (; !tracker.pose && passed < 10; passed += PICTURE)
    tracker.step(seen({ x: 0.5 + 0.15 * Math.sin(passed * 6) }), { bodyGain: 1 }, PICTURE);
  assert.ok(passed > 3 && passed < 5, `${passed} seconds`);
});

test('A level arm is level, and it is on the same side as in a mirror', () => {
  const { show } = openTracker();
  const pose = show(arms(90, HANGING));
  // The picture of the character has its arms 19 degrees off the body.
  near(reach(pose), 71, 1e-6);
  assert.equal(pose.armR, HIGHEST, 'the upper arm stays below that, so that the sleeve hangs');
  near(pose.armL, 0, 1e-6);
  near(reach(show(arms(HANGING, 90)), 'L'), 71, 1e-6);
  assert.equal(show(arms(170)).armR, HIGHEST, 'no higher than the picture allows');
  const low = show(arms(50, HANGING));
  assert.ok(low.armR > 20 && low.armR < HIGHEST, `a low arm is at ${low.armR}`);
  near(low.elbowR, 0, 1e-6, 'and straight');
  assert.equal(show(arms(-60)).armL, -10);
});

test('A raised hand bends the elbow, on the same side as in a mirror', () => {
  const { show } = openTracker();
  const goal = show({ arms: { Left: { upper: 90, fore: 180 } } }, 0.5);
  assert.equal(goal.armR, HIGHEST);
  // The forearm of the character is painted 35 degrees off the body, and points straight up now.
  near(goal.elbowR, 180 - 35 - HIGHEST, 1e-6);
  near(goal.elbowL, 0, 1e-6);
  const hips = show({ arms: { Right: { upper: 50, fore: -40 } } }, 0.8);
  assert.equal(hips.elbowL, -60, 'no further than the picture allows');
  near(hips.elbowR, 0, 1e-6);
});

test('A character whose arms are painted in another way points to the same places', () => {
  const up = { arms: { Left: { upper: 40, fore: 170 }, Right: { upper: 90, fore: 180 } } },
    painted = { armR: 10, armL: 50 },
    pose = openTracker({ options: { bodyGain: 1, painted } }).show(up, 0.5);
  near(painted.armR + pose.armR + pose.elbowR, 170, 1e-6);
  near(painted.armL + pose.armL + pose.elbowL, 180, 1e-6);
});

test('What the shoulder of the character cannot do is left to its elbow', () => {
  const { show } = openTracker();
  // Straight up. The arm of the character ends below that, so the forearm goes on.
  const { armR, elbowR } = show(arms(170, HANGING));
  near(armR + elbowR, ((170 - HANGING) * 71) / 78, 1e-6);
  near(show(arms(50, HANGING)).elbowR, 0, 1e-6, 'a low arm is straight');
  // An arm that crosses the body cannot be shown at all.
  near(show(arms(-60)).elbowR, 0, 1e-6);
});

test('An elbow that usually rests on the desk still gets the arm up', () => {
  const { show } = openTracker({ rest: arms(35, HANGING) });
  near(reach(show(arms(90))), 71, 1e-6);
  near(show(arms(35, HANGING)).armR, 0, 1e-6);
  // Somebody who had an arm up at the start does not keep it down for good.
  const waving = openTracker({ rest: arms(120, HANGING) });
  near(reach(waving.show(arms(90, HANGING))), 71, 1e-6);
});

test('A lean goes to the same side as in a mirror, and the arms hang down as before', () => {
  const { tracker, show } = openTracker();
  let pose = show({ lean: 6 });
  near(pose.lean, 6, 1e-6);
  // Each arm turns back by as much as the body takes it along.
  near(pose.armR, -6, 0.5);
  near(pose.armL, 6, 0.5);
  near(tracker.leaning, 6, 1e-6);
  near(reach(show({ lean: 6, ...arms(90) })), 71 - 6, 1e-6, 'a level arm stays level');
  near(reach(show({ lean: 6, ...arms(90) }), 'L'), 71 + 6, 1e-6);
  near(show({ lean: 6, ...arms(50) }).elbowR, 0, 1e-6, 'and a low one straight');
  pose = show({ lean: -25 });
  assert.equal(pose.lean, -10);
  near(tracker.leaning, -10, 1e-6, 'only the part that the character shows');
});

test('At a desk the shoulders tell the lean, and standing up does not change it at once', () => {
  const desk = openTracker({ rest: { hasHips: false } });
  near(desk.show({ lean: 5, hasHips: false }).lean, 5, 1e-6);
  near(desk.show({ lean: 5 }).lean, 5, 1e-6);
});

test('The setting for the body scales the lean and the shrug, and an arm stays true', () => {
  const doing = { lean: 4, ...arms(90), shrug: { Left: 0.09, Right: 0.09 } };
  const pose = (bodyGain) => openTracker({ options: { bodyGain } }).show(doing);
  near(pose(1.5).lean, 6, 1e-6);
  assert.ok(pose(1.5).shrugR > pose(1).shrugR);
  near(reach(pose(1)) + pose(1).lean, 71, 1e-6);
  near(reach(pose(1.5)) + pose(1.5).lean, 71, 1e-6);
  const none = openTracker({ options: { bodyGain: 0 } });
  near(none.show(doing).lean, 0, 1e-9);
  near(none.show(doing).shrugL, 0, 1e-9);
  assert.equal(none.tracker.leaning, 0);
});

test('A shrug lifts the shoulders of the character, and talking or nodding does not', () => {
  const { show } = openTracker();
  const pose = show({ shrug: { Left: 0.16, Right: 0.16 } });
  assert.deepEqual([pose.shrugR, pose.shrugL], [1, 1]);
  for (const body of [{ shrug: { Left: 0.04, Right: 0.05 } }, { nod: 0.12 }, { nod: -0.05 }]) {
    const { shrugR, shrugL } = show(body);
    assert.deepEqual([shrugR, shrugL], [0, 0], JSON.stringify(body));
  }
  const single = show({ shrug: { Left: 0.2 } });
  assert.ok(single.shrugR > 0.5 && single.shrugL < 0.3, `${single.shrugR} and ${single.shrugL}`);
});

test('A raised arm takes its shoulder along, and that is not a lean', () => {
  const desk = { hasHips: false };
  const { show } = openTracker({ rest: desk });
  const shoulderUp = { ...desk, shrug: { Left: 0.17 } };
  let pose = show({ ...shoulderUp, ...arms(90, HANGING) });
  near(pose.lean, 0, 1e-6);
  near(reach(pose), 71, 1e-6);
  assert.ok(pose.shrugR > 0.9 && pose.shrugL === 0, `${pose.shrugR} and ${pose.shrugL}`);
  pose = show({ ...desk, shrug: { Right: 0.17 }, ...arms(HANGING, 90) });
  near(pose.lean, 0, 1e-6);
  near(reach(pose, 'L'), 71, 1e-6);
  assert.ok(pose.shrugL > 0.9 && pose.shrugR === 0, `${pose.shrugL} and ${pose.shrugR}`);
  // With the arm down the same shoulders belong to somebody who leans.
  near(show(shoulderUp).lean, 9.6, 0.1);
});

test('Somebody can still lean with an arm up', () => {
  const { show } = openTracker({ rest: { hasHips: false } });
  const lean = (degrees, body) => show({ lean: degrees, hasHips: false, ...body }).lean;
  // Away from the arm by more than what the arm does to the shoulders.
  near(lean(16, arms(90, HANGING)), 6, 1e-6);
  near(lean(-16, arms(HANGING, 90)), -6, 1e-6);
  // Towards the arm nothing is taken off.
  near(lean(-7, arms(90, HANGING)), -7, 1e-6);
  // Hips that can be seen tell it better than the shoulders.
  near(openTracker().show({ lean: 7, ...arms(90, HANGING) }).lean, 7, 1e-6);
});

test('An arm that leaves the picture waits for a moment and then comes down', () => {
  const { show } = openTracker();
  const hidden = { unseen: ['Left elbow', 'Left wrist'] };
  show(arms(90));
  assert.equal(show({ ...arms(90), ...hidden }, 0.35).armR, HIGHEST);
  const heights = [];
  show({ ...arms(90), ...hidden }, 1.5, ({ armR }) => heights.push(armR));
  assert.ok(heights.every((height, i) => !i || height <= heights[i - 1]));
  assert.ok(heights.at(-1) < 12, `still at ${heights.at(-1)}`);
  near(reach(show({ ...arms(90), ...hidden }), 'L'), 71, 1e-6, 'the other arm');
});

test('A new camera does not start with the hand that was up in the last one', () => {
  const { tracker, show } = openTracker();
  const waving = { arms: { Left: { upper: 35, fore: 175 } } };
  assert.ok(show(waving, 0.5).elbowR > 100);
  tracker.restart();
  near(show({}, 1).elbowR, 0, 1e-6);
});

test('Nobody comes back with a raised hand, however slow the computer is', () => {
  const { tracker, options } = openTracker(),
    look = (body) => {
      tracker.step(seen(body), options, 2);
      return tracker.pose;
    };
  const waving = { arms: { Left: { upper: 35, fore: 175 } } };
  for (let i = 0; i < 3; i++) look(waving);
  assert.ok(tracker.pose.elbowR > 100);
  assert.equal(look(null), null);
  near(look({ arms: { Left: { upper: 15, fore: 220 } } }).elbowR, 0, 1e-6);
});

test('Without a body the pose waits, fades and then belongs to somebody else', () => {
  const { tracker, show } = openTracker();
  show({ lean: 8, ...arms(90) });
  near(show(null, 0.35).lean, 8, 1e-6);
  const fading = show(null, 0.6);
  assert.ok(fading.lean < 6 && fading.armR < 40, JSON.stringify(fading));
  assert.equal(show(null, 1), null);
  assert.equal(tracker.leaning, 0);
  // Whoever comes back still sits the same way.
  near(show({ lean: 8 }).lean, 8, 1e-6);
});

test('A calibration takes the pose of the last moment, and a new camera starts afresh', () => {
  const { tracker, show } = openTracker();
  show({ lean: 7, ...arms(30) }, 1);
  tracker.calibrate();
  near(show({ lean: 7, ...arms(30) }).lean, 0, 1e-6);
  near(show({ lean: 7, ...arms(30) }).armR, 0, 1e-6);
  tracker.restart();
  assert.equal(tracker.pose, null);
  tracker.calibrate();
  near(show({ lean: 2 }, 1).lean, 0, 1e-6);
});

test('A calibration without anybody in the picture changes nothing', () => {
  const { tracker, show } = openTracker();
  show(null, 3);
  tracker.calibrate();
  near(show({ lean: 5 }).lean, 5, 1e-6);
});

test('A calibration does not take what somebody did before it', () => {
  const { tracker, options } = openTracker(),
    look = (lean, seconds) => {
      tracker.step(seen({ lean }), options, seconds);
      return tracker.pose.lean;
    };
  look(8, 2);
  look(8, 2);
  look(3, 2);
  tracker.calibrate();
  near(look(3, 2), 0, 1e-6, 'of the last pictures only one is new enough');
  // The last picture is two seconds old, and one more from before is on its way.
  look(8, 2);
  tracker.calibrate(2);
  near(look(8, 1), 5, 1e-6);
  near(look(4, 2), 0, 1e-6);
  tracker.calibrate(2);
  near(look(9, 60), 5, 1e-6, 'whoever comes back to the tab after a minute may do anything');
  // A new camera has to find out first where somebody sits.
  tracker.calibrate(2);
  tracker.restart();
  tracker.step(seen({}), options, 2);
  assert.equal(tracker.pose, null);
});

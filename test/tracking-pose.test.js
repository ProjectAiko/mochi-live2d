import test from 'node:test';
import assert from 'node:assert/strict';
import { measureFace } from '../src/tracking-measure.js';
import { createPoseTracker } from '../src/tracking-pose.js';
import { vowelOf } from '../src/vowels.js';
import { BROW, OPEN, SHUT, seenOf } from './fake-camera.js';

const PICTURE = 1 / 30;
const OPTIONS = {
  headGain: 1, bodyGain: 1, blinkSens: 1, mouthSens: 1,
  zoom: true, move: true, expr: true, blush: true, wink: true,
};
const measured = (face) => measureFace(seenOf(face));

// Shows faces to a new tracker. Each one stays for a while and gives the pose
// that it leads to.
function watch({ normal = {}, picture = PICTURE, ...options } = {}) {
  const step = createPoseTracker(),
    calm = measured(normal);
  return (face = {}, seconds = 0.5) => {
    let pose;
    for (let t = 0; t < seconds; t += picture)
      pose = step(measured({ ...normal, ...face }), calm, { ...OPTIONS, ...options }, picture);
    return pose;
  };
}
// How far the eyes are shut on the left and on the right of the screen.
const lidsOf = ({ blink, wink, winkL }) => [blink + wink, blink + winkL];
// Eyes that are closed by these shares, the way both signs of it show.
const shutBy = (Left, Right) => ({
  lids: { Left: OPEN * (1 - 0.85 * Left), Right: OPEN * (1 - 0.85 * Right) },
  scores: { eyeBlinkLeft: 0.62 * Left, eyeBlinkRight: 0.62 * Right },
});

test('The normal face leaves the character at rest', () => {
  const lids = { Left: 0.2, Right: 0.22 },
    scores = { eyeBlinkLeft: 0.33, browDownLeft: 0.4 };
  for (const normal of [{}, { turn: 12, side: 4, lids, scores }]) {
    const pose = watch({ normal })();
    for (const [key, value] of Object.entries(pose)) assert.ok(Math.abs(value) < 1e-9, `${key}: ${value}`);
  }
});

test('Narrow eyes are open while they are as usual, and close all the way', () => {
  const normal = { lids: { Left: 0.18, Right: 0.18 }, scores: { eyeBlinkLeft: 0.35, eyeBlinkRight: 0.33 } };
  const look = watch({ normal });
  assert.deepEqual(lidsOf(look({ lids: { Left: 0.17, Right: 0.17 } })), [0, 0]);
  const shut = look({ lids: { Left: 0.03, Right: 0.03 }, scores: { eyeBlinkLeft: 0.6, eyeBlinkRight: 0.6 } });
  assert.deepEqual(lidsOf(shut), [1, 1]);
});

// Not everybody has two eyes that open.
test('An eye that never opens follows the other one, however shaky it looks', () => {
  for (const [shut, other] of [['Left', 'Right'], ['Right', 'Left']]) {
    const look = watch({ normal: { lids: { [shut]: 0.02 }, scores: { ['eyeBlink' + shut]: 0.6 } } });
    for (const lid of [0, 0.01, 0.04, 0.06]) {
      const { blink, wink, winkL, eyeWide } = look({ lids: { [shut]: lid } });
      assert.deepEqual([blink, wink, winkL, eyeWide], [0, 0, 0, 0], `${shut}: ${lid}`);
    }
    const scores = { eyeBlinkLeft: 0.62, eyeBlinkRight: 0.62 };
    const { blink, wink, winkL } = look({ lids: { [shut]: 0.02, [other]: SHUT }, scores });
    assert.deepEqual([blink, wink, winkL], [1, 0, 0], shut);
  }
});

test('Lids without any distance between them break nothing', () => {
  const look = watch({ normal: { lids: { Left: 0, Right: 0 } } });
  for (const lid of [0, 0.03, OPEN]) {
    const pose = look({ lids: { Left: lid, Right: lid } });
    for (const [key, value] of Object.entries(pose)) assert.ok(Number.isFinite(value), `${key}: ${value}`);
  }
});

// Filmed: both eyes close, and then one of them is slower to open.
test('A blink moves both eyes alike, although one opens later', () => {
  const look = watch();
  look();
  for (const [left, right] of [[0.92, 0.52], [0.75, 0.36], [0.65, 0.28], [0.58, 0.23], [0.35, 0.13]]) {
    const [a, b] = lidsOf(look(shutBy(left, right), PICTURE));
    assert.ok(Math.abs(a - b) < 0.05, `${left}, ${right}: ${a}, ${b}`);
  }
  assert.deepEqual(lidsOf(look()), [0, 0]);
});

test('A wink closes one eye all the way and leaves the other open, although that one narrows', () => {
  for (const picture of [1 / 15, 1 / 30, 1 / 60]) {
    const look = watch({ picture });
    look();
    assert.deepEqual(lidsOf(look(shutBy(0.7, 0.35), 0.3)), [1, 0]);
    look();
    assert.deepEqual(lidsOf(look(shutBy(0.35, 0.7), 0.3)), [0, 1]);
  }
});

test('An eye that stays shut after a blink becomes a wink', () => {
  const look = watch();
  look(shutBy(1, 1), 0.2);
  look(shutBy(0.9, 0.2), 0.1);
  assert.deepEqual(lidsOf(look(shutBy(0.9, 0.2), 0.6)), [1, 0]);
});

// Filmed: someone reads what lies next to the camera. The lids of both eyes are
// lowered, but on the far eye that hardly shows. The eyes themselves tell.
test('Looking down past the camera is no wink', () => {
  const down = { turn: -17, lids: { Left: 0.13, Right: 0.22 }, scores: { eyeBlinkLeft: 0.66, eyeBlinkRight: 0.23 } };
  const [left, right] = lidsOf(watch()({ ...down, look: { y: -0.07 } }));
  assert.ok(Math.abs(left - right) < 0.1 && left > 0.1, `looking down: ${left}, ${right}`);
  assert.deepEqual(lidsOf(watch()(down)), [1, 0]);
});

test('The far eye of a head that is turned a lot follows the near one', () => {
  for (const [turn, lids] of [[32, { Right: SHUT }], [-32, { Left: SHUT }]]) {
    const scores = { eyeBlinkLeft: lids.Left ? 0.6 : 0, eyeBlinkRight: lids.Right ? 0.6 : 0 };
    assert.deepEqual(lidsOf(watch()({ turn, lids, scores })), [1, 1]);
  }
});

test('Someone who does not want to wink never does', () => {
  const look = watch({ wink: false });
  for (const by of [[1, 0], [0, 1], [0.7, 0.3]]) {
    const { wink, winkL } = look(shutBy(...by), 1);
    assert.deepEqual([wink, winkL], [0, 0]);
  }
  assert.deepEqual(lidsOf(look(shutBy(1, 1))), [1, 1]);
});

test('The blink setting decides how early the eyes close', () => {
  const [tired, usual, eager] = [0.6, 1, 1.6].map((blinkSens) => watch({ blinkSens })(shutBy(0.45, 0.45)).blink);
  assert.ok(tired < usual && usual < eager, `${tired}, ${usual}, ${eager}`);
});

test('Lids that open wider than usual show surprise, even without a score for it', () => {
  assert.ok(watch()({ lids: { Left: OPEN * 1.45, Right: OPEN * 1.45 } }).eyeWide > 0.7);
  assert.equal(watch()({ lids: { Left: OPEN * 1.15, Right: OPEN * 1.15 } }).eyeWide, 0);
  assert.equal(watch({ expr: false })({ lids: { Left: OPEN * 1.45, Right: OPEN * 1.45 } }).eyeWide, 0);
});

test('The eyes look to the same side as in a mirror and stay there while they are shut', () => {
  const look = watch();
  // To the left of the person, which is the left of the screen.
  const aside = look({ look: { x: 0.08 }, scores: { eyeLookOutLeft: 0.3, eyeLookInRight: 0.3 } });
  assert.ok(aside.gaze < -0.6, `gaze: ${aside.gaze}`);
  const shut = look({ ...shutBy(1, 1), look: { x: 0, y: -0.1 } });
  assert.ok(Math.abs(shut.gaze - aside.gaze) < 0.05 && Math.abs(shut.gazeY - aside.gazeY) < 0.05);
  assert.ok(look({ look: { y: 0.05 }, scores: { eyeLookUpLeft: 0.3, eyeLookUpRight: 0.3 } }).gazeY > 0.6);
});

// Measured: a wink lowers the scores for the look of both eyes.
test('A wink does not make the open eye look down', () => {
  const wink = shutBy(0.8, 0.1);
  const { gazeY } = watch()({ ...wink, scores: { ...wink.scores, eyeLookDownLeft: 0.5, eyeLookDownRight: 0.4 } });
  assert.ok(Math.abs(gazeY) < 0.1, `gazeY: ${gazeY}`);
});

test('The brows move by themselves, up and down', () => {
  const browsOf = ({ brow, browR, browL }) => [brow + browR, brow + browL];
  for (const [side, at] of [['Left', 0], ['Right', 1]]) {
    const up = browsOf(watch()({ brows: { [side]: BROW * 1.3 } })),
      down = browsOf(watch()({ brows: { [side]: BROW * 0.85 }, scores: { ['browDown' + side]: 0.4 } }));
    assert.ok(up[at] > 0.6 && Math.abs(up[1 - at]) < 0.25, `${side} up: ${up}`);
    assert.ok(down[at] < -0.6 && Math.abs(down[1 - at]) < 0.35, `${side} down: ${down}`);
  }
});

// Measured: the more the head turns, the lower the far brow seems to be.
test('The far brow of a turned head follows the near one', () => {
  for (const [turn, near, far] of [[22, 'Right', 'Left'], [-22, 'Left', 'Right']]) {
    const sunk = watch()({ turn, brows: { [far]: BROW - 0.03 } });
    assert.deepEqual([sunk.brow, sunk.browR, sunk.browL].map((v) => Math.round(v * 100) || 0), [0, 0, 0], far);
    const up = watch()({ turn, brows: { [near]: BROW * 1.3 } });
    assert.ok(up.brow > 0.6 && Math.abs(up.browR - up.browL) < 0.01, `${near}: ${JSON.stringify(up)}`);
  }
});

test('The brows go their own ways while the head faces the camera or is where it usually is', () => {
  for (const [usual, turn] of [[0, 0], [0, 7], [0, -7], [22, 22], [-22, -18], [22, 0], [-22, 5]]) {
    const { browR, browL } = watch({ normal: { turn: usual } })({ turn, brows: { Left: BROW * 1.3 } });
    assert.ok(browR - browL > 0.8, `${turn} degrees, usually ${usual}: ${browR}, ${browL}`);
  }
});

test('Each of the five vowels has a mouth of its own', () => {
  const said = (gap, width, mouthPucker = 0) => watch()({ mouth: { gap, width }, scores: { mouthPucker } });
  const mouths = {
    a: said(0.2, 1),
    i: said(0.08, 1.13),
    u: said(0.05, 0.85, 0.8),
    e: said(0.11, 1.04),
    o: said(0.15, 0.85, 0.8),
  };
  for (const [vowel, pose] of Object.entries(mouths)) assert.equal(vowelOf(pose), vowel, JSON.stringify(pose));
  assert.deepEqual([mouths.a.round, mouths.i.round, mouths.u.round, mouths.e.round, mouths.o.round], [0, 0, 1, 0, 1]);
  assert.ok(mouths.i.mouthW > 0.5 && mouths.i.open < mouths.e.open && mouths.e.open < mouths.a.open);
  assert.ok(mouths.u.mouthW < mouths.o.mouthW - 0.5 && mouths.u.open < mouths.o.open);
  assert.equal(vowelOf(watch()()), null);
});

test('Lips that only draw together are no round mouth, and those that pucker are', () => {
  assert.equal(watch()({ mouth: { gap: 0.1, width: 0.89 }, scores: { mouthPucker: 0.05 } }).round, 0);
  assert.equal(watch()({ mouth: { gap: 0.1, width: 0.76 } }).round, 1);
});

test('A mouth on the edge of being round stays as it is', () => {
  const look = watch(),
    edge = { mouth: { gap: 0.1, width: 0.9 }, scores: { mouthPucker: 0.5 } };
  assert.equal(look(edge).round, 0);
  assert.equal(look({ mouth: { gap: 0.1, width: 0.85 }, scores: { mouthPucker: 0.8 } }).round, 1);
  assert.equal(look(edge).round, 1);
  assert.equal(look({ mouth: { gap: 0.1 } }).round, 0);
});

test('Lips that hardly part stay closed, all the more on a turned head', () => {
  assert.equal(watch()({ mouth: { gap: 0.015 } }).open, 0);
  assert.ok(watch()({ mouth: { gap: 0.04 } }).open > 0.1);
  assert.equal(watch()({ mouth: { gap: 0.04 }, turn: 34 }).open, 0);
  assert.ok(watch({ mouthSens: 1.8 })({ mouth: { gap: 0.06 } }).open > watch({ mouthSens: 0.6 })({ mouth: { gap: 0.06 } }).open);
});

test('A smile lifts the mouth and closes the eyes happily', () => {
  const smile = { mouthSmileLeft: 0.7, mouthSmileRight: 0.7 };
  const { mouthForm, happyEye, blush } = watch()({ scores: smile });
  assert.ok(mouthForm > 0.6 && happyEye === 0 && blush > 0.2);
  const by = shutBy(0.8, 0.8);
  assert.equal(watch()({ ...by, scores: { ...by.scores, ...smile } }).happyEye, 1);
  assert.equal(watch({ blush: false })({ scores: smile }).blush, 0);
  assert.ok(watch()({ scores: { mouthFrownLeft: 0.4, mouthFrownRight: 0.4 } }).mouthForm < -0.5);
});

test('The head and the body follow as far as the settings say', () => {
  const there = { turn: 10, side: 7 };
  const pose = watch()(there),
    strong = watch({ headGain: 1.5 })(there),
    still = watch({ move: false, zoom: false })(there);
  assert.ok(pose.yaw < -9 && pose.bodyX < -0.4);
  assert.ok(strong.yaw < pose.yaw - 3);
  assert.deepEqual([still.bodyX, still.bodyY, still.bodyZ].map(Math.abs), [0, 0, 0]);
});

test('A lean already takes the head to the side, and only what goes beyond it is a step', () => {
  // With the hips in place ten degrees move the head by twelve centimetres.
  const lean = 70 * Math.sin(Math.PI / 18);
  const step = (side, leaning) => watch({ leaning })({ side: -side }).bodyX;
  for (const [side, leaning, wanted] of [
    [lean, 10, 0],
    [-lean, -10, 0],
    [lean + 7, 10, 0.5],
    // The head stays behind, or the chair rolls to the other side.
    [3, 10, 0],
    [-7, 10, -0.5],
    [7, 0, 0.5],
  ])
    assert.ok(Math.abs(step(side, leaning) - wanted) < 1e-6, `${side} cm at ${leaning}: ${step(side, leaning)}`);
  assert.ok(Math.abs(watch()({ side: -7 }).bodyX - 0.5) < 1e-6);
});

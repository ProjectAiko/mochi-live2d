import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { Dynamics, neutral } from '../src/motion.js';

const { groups } = JSON.parse(readFileSync('assets/mochi/rig.json', 'utf8'));
const locks = ['back', 'sideL', 'sideR', 'bangs'];

function turn(settings = groups) {
  const solver = new Dynamics();
  // Turn and nod 30 degrees over 1/6 second, then hold still.
  return Array.from({ length: 361 }, (_, i) => {
    const angle = Math.min(i, 30);
    return solver.step({ ...neutral, yaw: angle, pitch: angle }, settings, 1 / 180);
  });
}

test('Hair bends progressively, rebounds and settles after a turn', () => {
  const frames = turn();
  for (const vertical of [false, true]) {
    const tips = {};
    for (const key of locks) {
      const curve = frames.map((frame) => vertical ? frame.lift[key] : frame[key]);
      const peaks = [1, 2, 3].map((joint) => {
        const values = curve.map((row) => row[joint] * (vertical ? 1 : -1));
        const peak = Math.max(...values);
        return { time: values.indexOf(peak), peak, rebound: -Math.min(...values) };
      });
      const [upper, middle, tip] = peaks;
      assert.ok(curve.every((row) => row[0] === 0));
      assert.ok(upper.time < middle.time && middle.time < tip.time);
      assert.ok(upper.peak < middle.peak && middle.peak < tip.peak);
      assert.ok(tip.rebound > 0 && tip.rebound < tip.peak * 0.3);
      assert.ok(curve.at(-1).every((v) => Math.abs(v) < 0.02));
      tips[key] = tip.time;
      if (key === 'back') assert.ok(tip.time - upper.time >= 0.09 * 180);
    }
    for (const side of ['sideL', 'sideR'])
      assert.ok(tips.bangs < tips[side] && tips[side] < tips.back);
  }
});

test('Disabling one lock leaves the other chains unchanged', () => {
  const settings = structuredClone(groups);
  settings.sideL[0] = 0;
  const reference = turn();
  turn(settings).forEach((frame, i) => {
    for (const axis of [frame, frame.lift]) {
      assert.deepEqual(axis.sideL, [0, 0, 0, 0]);
    }
    const expected = reference[i];
    expected.sideL.fill(0);
    expected.lift.sideL.fill(0);
    assert.deepEqual(frame, expected);
  });
});

import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { Dynamics, neutral, performancePose, DEMO_DURATION } from '../src/motion.js';
import { PreviewMotion } from '../src/preview-motion.js';

const { groups } = JSON.parse(readFileSync('assets/mochi/rig.json', 'utf8'));

test('Abrupt turns and nods preserve inertia across frame rates', () => {
  const peaks = [24, 30, 60, 120].map((fps) => {
    const d = new Dynamics();
    d.step(neutral, groups, 1 / fps);
    const peak = [0, 0];
    for (let i = 0; i < fps; i++) {
      const m = d.step({ ...neutral, yaw: 30, pitch: -30 }, groups, 1 / fps);
      peak[0] = Math.max(peak[0], -m.back[3]);
      peak[1] = Math.max(peak[1], -m.lift.back[3]);
    }
    return peak;
  });
  for (const axis of [0, 1]) {
    const values = peaks.map((peak) => peak[axis]);
    assert.ok(Math.min(...values) > 5);
    assert.ok(Math.max(...values) / Math.min(...values) < 1.05);
  }
});

test('Timeline reuses previous samples, closes the loop, and invalidates on edits', () => {
  let calls = 0;
  const clip = {
    duration: DEMO_DURATION,
    sample(t) { calls++; return performancePose(t); },
  };
  const timeline = new PreviewMotion();
  const config = structuredClone(groups);
  const at = (t) => timeline.at(clip, config, t);
  const wind = at(13.105);
  assert.ok(Math.abs(wind.back[3]) > 10);
  at(23.9);
  const before = calls;
  for (let i = 230; i >= 0; i--) at(i / 10);
  assert.deepEqual(at(13.105), wind);
  assert.equal(calls, before);
  assert.deepEqual(at(0), at(DEMO_DURATION));
  config.back[0] = 0;
  timeline.reset();
  assert.equal(at(13.105).back[3], 0);
});

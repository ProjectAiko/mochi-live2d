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

test('Linear motion, wind and breathing agree at shared times across refresh rates', () => {
  function run(fps) {
    const d = new Dynamics();
    d.step(neutral, groups, 1 / 60);
    const samples = [];
    for (let i = 1; i <= fps; i++) {
      const t = i / fps;
      const motion = d.step({
        ...neutral, yaw: 24 * t, pitch: -18 * t, roll: 6 * t,
        bodyX: t, bodyY: -t, breath: neutral.breath + t, wind: neutral.wind + t,
      }, groups, 1 / fps);
      if (i % (fps / 6) === 0)
        samples.push(
          ...motion.back, ...motion.lift.back, ...motion.lift.bust,
          ...motion.tail, ...motion.ears, ...motion.earSpread,
          ...motion.skirt, ...motion.belt, ...motion.flower,
        );
    }
    return samples;
  }
  const expected = run(60);
  for (const fps of [24, 30, 90, 120, 144, 240]) {
    const error = Math.max(...run(fps).map((x, i) => Math.abs(x - expected[i])));
    assert.ok(error < 1e-8, `${fps} FPS deviated by ${error}`);
  }
});

test('Partial physics ticks accumulate and are discarded after a long pause', () => {
  const d = new Dynamics();
  const still = d.positions();
  assert.deepEqual(d.step(neutral, groups, 1 / 360), still);
  assert.notDeepEqual(d.step(neutral, groups, 1 / 360), still);
  d.step(neutral, groups, 1 / 360);
  const turned = { ...neutral, yaw: 30 };
  assert.deepEqual(d.step(turned, groups, 1), still);
  assert.deepEqual(d.step(turned, groups, 1 / 360), still);
});

import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { Dynamics, clamp, neutral, performancePose, DEMO_DURATION } from '../src/motion.js';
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

// A 0.4 second head turn that holds its end pose, unlike the inspection clips.
const turnAt = (start) => ({
  open: true,
  duration: 10,
  sample: (t) => ({ ...neutral, yaw: 30 * clamp((t - start) / 0.4, 0, 1) }),
});

test('An open clip swings as freely at its end as in the middle', () => {
  const peak = (start) => {
    const timeline = new PreviewMotion();
    const clip = turnAt(start);
    let most = 0;
    for (let i = 0; i <= 24; i++)
      most = Math.max(most, Math.abs(timeline.at(clip, groups, start + i / 60).back[3]));
    return most;
  };
  assert.ok(peak(5) > 5);
  assert.ok(Math.abs(peak(9.6) - peak(5)) < 1e-6);
});

test('An open clip carries its springs into the next pass, and scrubbing starts at rest', () => {
  const timeline = new PreviewMotion();
  const clip = turnAt(9.6);
  const at = (t, looped) => timeline.at(clip, groups, t, undefined, looped);
  const back = (t, looped) => at(t, looped).back[3];
  assert.equal(back(0), 0);
  assert.equal(back(0.2), 0);
  // The end of one pass and the start of the next are the same moment.
  assert.deepEqual(at(0, true), at(10));
  // The head snaps from 30 back to 0 at the join, so the hair is thrown.
  assert.ok(Math.abs(back(0.2, true) - back(0, true)) > 5);
  let step = 0;
  for (let i = 0; i < 60; i++)
    step = Math.max(step, Math.abs(back((i + 1) / 60, true) - back(i / 60, true)));
  assert.ok(step < 6, `hair jumped by ${step} in one frame`);
  // Later passes repeat the second one, including the tail's own sway.
  for (const group of ['back', 'tail', 'skirt'])
    assert.ok(Math.abs(at(10, true)[group][3] - at(10)[group][3]) < 0.01, group);
  assert.equal(back(0.2), 0);
});

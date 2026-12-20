import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { Dynamics, neutral, performancePose } from '../src/motion.js';
import { PreviewMotion } from '../src/preview-motion.js';
import { readWind, windAt, windPresets } from '../src/wind.js';

const { groups } = JSON.parse(readFileSync('assets/mochi/rig.json', 'utf8'));

test('Wind directions, limits, calm and steady airflow', () => {
  const right = { strength: 2, gust: 1, turbulence: 1, direction: 1 };
  const left = { ...right, direction: -1 };
  const alternating = [];
  for (let i = 0; i < 1800; i++) {
    const t = i / 180;
    const speed = windAt(t, 0, right);
    assert.ok(speed >= 0 && speed <= 2.3);
    assert.ok(speed === -windAt(t, 0, left));
    assert.equal(windAt(t, 2, windPresets.calm), 0);
    assert.equal(windAt(t, 0, { ...windPresets.calm, strength: 1 }), 1);
    alternating.push(windAt(t, 0, windPresets.gusts));
  }
  assert.ok(Math.min(...alternating) < -0.5 && Math.max(...alternating) > 0.5);
  for (const invalid of [
    null,
    {},
    { ...right, direction: 2 },
    { ...right, strength: -1 },
    { ...right, gust: 1.1 },
    { ...right, turbulence: NaN },
  ])
    assert.throws(() => readWind(invalid), /error.physics/);
});

test('Turbulent wind is deterministic across FPS and honors group sensitivity', () => {
  function run(fps, config = groups) {
    const d = new Dynamics();
    let frame;
    for (let i = 0; i < 3 * fps; i++)
      frame = d.step(neutral, config, 1 / fps, true, windPresets.gusts);
    return frame;
  }
  const expected = run(60);
  for (const fps of [24, 30, 90, 120, 144, 240])
    assert.deepEqual(run(fps), expected);
  const edited = structuredClone(groups);
  edited.back[3] = 0;
  const shielded = run(60, edited);
  assert.ok(Math.abs(expected.back[3]) > 0.1);
  assert.deepEqual(shielded.back, [0, 0, 0, 0]);
  assert.deepEqual(shielded.skirt, expected.skirt);
});

test('Seeking and switching presets refreshes cached wind samples', () => {
  const timeline = new PreviewMotion();
  const clip = { duration: 24, sample: performancePose };
  const at = (wind) => timeline.at(clip, groups, 13.105, wind);
  const before = at();
  const gust = at(windPresets.gusts);
  assert.notDeepEqual(before.back, gust.back);
  timeline.at(clip, groups, 20, windPresets.gusts);
  assert.deepEqual(at(windPresets.gusts), gust);
  assert.notDeepEqual(at(windPresets.calm).back, gust.back);
  assert.deepEqual(at(windPresets.gusts), gust);
  assert.deepEqual(at(), before);
});

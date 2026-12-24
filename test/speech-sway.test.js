import test from 'node:test';
import assert from 'node:assert/strict';
import { createSway } from '../src/speech-sway.js';
import { neutral } from '../src/motion.js';

const FRAME = 1 / 60;
const TURNS = ['yaw', 'pitch', 'roll', 'brow'];

// Speaks in phrases of a second with a pause of 0.4 s behind each, and tells where the head is after every frame.
function talk(sway, seconds, { text = '你好。', dt = FRAME } = {}) {
  const heads = [];
  for (let t = 0; t < seconds; t += dt) {
    const isPause = t % 1.4 > 1,
      open = isPause ? 0 : 0.4 + 0.4 * Math.sin(t * 25);
    sway.step(dt, { open, text });
    heads.push(sway.cover(neutral));
  }
  return heads;
}
const rest = (sway, seconds) => {
  for (let t = 0; t < seconds; t += FRAME) sway.step(FRAME, null);
};
const span = (heads, key) => Math.max(...heads.map((pose) => pose[key])) - Math.min(...heads.map((pose) => pose[key]));

test('A head moves along with what it says, but only a little', () => {
  const heads = talk(createSway(), 12);
  for (const key of TURNS) assert.ok(span(heads, key) > (key === 'brow' ? 0.1 : 2), `${key} moves ${span(heads, key)}`);
  for (const pose of heads) {
    assert.ok(Math.abs(pose.yaw) < 9 && Math.abs(pose.pitch) < 7 && Math.abs(pose.roll) < 7, JSON.stringify(pose));
    assert.ok(pose.brow >= 0 && pose.brow < 0.5);
  }
});

test('It never jumps, and does not shake', () => {
  const heads = talk(createSway(), 12);
  for (const key of ['yaw', 'pitch', 'roll']) {
    const steps = heads.slice(1).map((pose, n) => pose[key] - heads[n][key]);
    assert.ok(Math.max(...steps.map(Math.abs)) < 0.75, `${key} ${Math.max(...steps.map(Math.abs))}`);
    const turns = steps.filter((step, n) => n && step * steps[n - 1] < 0).length;
    assert.ok(turns / 12 < 3.5, `${key} turns ${turns / 12} times a second`);
  }
});

test('It nods where a phrase begins', () => {
  const heads = talk(createSway(), 0.5);
  assert.ok(Math.min(...heads.map(({ pitch }) => pitch)) < -1.5);
});

test('It comes back to where it was when the voice is quiet, and then leaves the pose alone', () => {
  const sway = createSway();
  assert.equal(sway.cover(neutral), neutral);
  talk(sway, 3);
  assert.notEqual(sway.cover(neutral), neutral);
  rest(sway, 3);
  assert.equal(sway.cover(neutral), neutral);
});

test('It lies on top of a pose and stays within its limits', () => {
  const sway = createSway();
  talk(sway, 1.6);
  const { yaw, open } = sway.cover({ ...neutral, yaw: 10, open: 0.7 });
  assert.ok(Math.abs(yaw - 10 - sway.cover(neutral).yaw) < 1e-9);
  assert.equal(open, 0.7);
  const far = sway.cover({ ...neutral, yaw: 30, pitch: -30, brow: 1 });
  assert.ok(far.yaw <= 30 && far.pitch >= -30 && far.brow <= 1);
});

test('A question raises the brows and tilts the head more', () => {
  const mean = (heads, key) => heads.reduce((sum, pose) => sum + Math.abs(pose[key]), 0) / heads.length,
    plain = talk(createSway(), 6),
    asked = talk(createSway(), 6, { text: '真的嗎？' });
  assert.ok(mean(asked, 'brow') > mean(plain, 'brow') + 0.1);
  assert.ok(mean(asked, 'roll') > mean(plain, 'roll') * 1.2);
});

test('It is about the same at every frame rate', () => {
  const quick = talk(createSway(), 6, { dt: 1 / 120 }),
    slow = talk(createSway(), 6, { dt: 1 / 30 });
  for (const key of ['yaw', 'roll'])
    for (let n = 0; n < slow.length; n += 10) assert.ok(Math.abs(slow[n][key] - quick[Math.min(quick.length - 1, n * 4 + 3)][key]) < 1.2, key);
});

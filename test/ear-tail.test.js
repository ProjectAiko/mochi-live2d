import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { Dynamics, neutral } from '../src/motion.js';
import { earMotion, point, poseBones } from '../src/skeleton.js';

const doc = JSON.parse(readFileSync('dist/mochi.model.json', 'utf8'));
const still = new Dynamics().positions();

function sequence(pose, settings = doc.groups) {
  const solver = new Dynamics();
  return Array.from({ length: 360 }, (_, i) =>
    solver.step({ ...neutral, ...pose(i) }, settings, 1 / 180),
  );
}

function peaks(frames, key) {
  return [1, 2, 3].map((i) => {
    const values = frames.map((m) => m[key][i]);
    return values.indexOf(Math.max(...values));
  });
}

test('Nodding spreads both ears, then rebounds and settles with fixed pivots', () => {
  const frames = sequence((i) => ({ pitch: Math.min(i, 30) }));
  const [base, middle, tip] = peaks(frames, 'earSpread');
  assert.ok(base < middle && middle < tip);
  assert.ok(frames[tip].earSpread[3] > 4);
  assert.ok(frames.slice(tip).some((m) => m.earSpread[3] < -0.5));
  assert.ok(Math.abs(frames.at(-1).earSpread[3]) < 0.01);
  const pose = { ...neutral, pitch: Math.min(30, tip) };
  const rest = poseBones(doc, pose, still);
  const active = poseBones(doc, pose, frames[tip]);
  for (const { id, start, tip: end } of doc.skeleton.filter((b) =>
    b.id.startsWith('ear'),
  )) {
    const d = id === 'earR' ? -1 : 1;
    const [x, y] = point(rest[id], ...start);
    const [u, v] = point(active[id], ...start);
    assert.ok(Math.hypot(x - u, y - v) < 1e-8);
    assert.ok(
      d * (point(active[id], ...end)[0] - point(rest[id], ...end)[0]) > 1,
    );
    assert.ok(d * earMotion(frames[tip], id.at(-1), 3) > 0);
  }
});

test('Tail wave travels from the fixed base to the tip and reacts to body movement', () => {
  const frames = sequence(() => ({}));
  const [first, second, tip] = peaks(frames, 'tail');
  assert.ok(first < second && second < tip);
  assert.ok(tip - first > 0.2 * 180 && tip - first < 0.6 * 180);
  assert.ok(frames[tip].tail[3] > 15);
  assert.ok(frames.every((m) => m.tail[0] === 0));
  const shifted = sequence((i) => ({ bodyX: Math.min(i / 60, 1) }));
  assert.ok(shifted.at(-1).tail[3] < frames.at(-1).tail[3] - 10);
});

test('Ear and tail gain zero suppresses nod, turn, wind and idle motion', () => {
  const settings = structuredClone(doc.groups);
  settings.ears[0] = settings.tail[0] = 0;
  const frames = sequence(
    (i) => ({ yaw: Math.min(30, i), pitch: -Math.min(30, i), wind: 2 }),
    settings,
  );
  for (const frame of frames)
    for (const key of ['ears', 'earSpread', 'tail'])
      assert.deepEqual(frame[key], still[key]);
});

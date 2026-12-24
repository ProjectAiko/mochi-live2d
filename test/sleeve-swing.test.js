import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { Dynamics, groupNames, neutral, readSettings } from '../src/motion.js';
import { windPresets } from '../src/wind.js';

const doc = JSON.parse(readFileSync('dist/mochi.model.json', 'utf8'));
const FPS = 60;
const usual = { ...doc.groups, sleeves: [1, 1, 0.3, 0.5] };

/** How far both sleeves are ahead of their forearms in every frame. The pose is a function of the seconds. */
function swing(poseAt, seconds, { groups = usual, wind } = {}) {
  const solver = new Dynamics();
  return Array.from({ length: seconds * FPS + 1 }, (_, i) =>
    solver.step({ ...neutral, ...poseAt(i / FPS) }, groups, 1 / FPS, true, wind).sleeves);
}
// Goes from 0 to 1 within a time.
const over = (seconds, t) => Math.min(1, t / seconds);
const furthest = (frames, n) => frames.reduce((most, all) => (Math.abs(all[n]) > Math.abs(most) ? all[n] : most), 0);

test('A sleeve trails behind an arm that is raised, swings past it and comes to rest', () => {
  for (const name of ['arm', 'elbow'])
    for (const [n, side] of ['R', 'L'].entries()) {
      const frames = swing((t) => ({ [name + side]: 80 * over(0.4, t) }), 6),
        own = frames.map((all) => all[n]);
      assert.ok(Math.min(...own.slice(0, 0.5 * FPS)) < -15, `${name + side} trails by ${Math.min(...own)}`);
      assert.ok(Math.max(...own) > 5, `${name + side} swings back by ${Math.max(...own)}`);
      assert.ok(own.slice(-FPS).every((value) => Math.abs(value) < 0.1), name + side);
      assert.ok(frames.every((all) => all[1 - n] === 0), 'the other one has no reason to move');
      // Lowering it is the same the other way round.
      const back = swing((t) => ({ [name + side]: 80 - 80 * over(0.4, t) }), 1);
      for (const [i, all] of back.entries()) assert.ok(Math.abs(all[n] + own[i]) < 1e-9, `${name + side} ${i}`);
    }
});

test('Only where a forearm points counts for its sleeve', () => {
  const frames = swing((t) => ({ armR: 60 * over(0.3, t), elbowR: -60 * over(0.3, t) }), 1);
  assert.ok(frames.every(([right]) => Math.abs(right) < 1e-9));
});

test('A sleeve hangs still when a pose is there from the start, and as long as nothing may swing', () => {
  assert.ok(swing(() => ({ armR: 90, elbowL: 120 }), 1).flat().every((value) => value === 0));
  const solver = new Dynamics(),
    step = (armR, dt, enabled) => solver.step({ ...neutral, armR }, usual, dt, enabled).sleeves;
  assert.deepEqual(solver.positions().sleeves, [0, 0]);
  step(0, 0.1);
  assert.ok(step(60, 0.1)[0] < 0);
  assert.deepEqual(step(20, 0.1, false), [0, 0]);
  assert.deepEqual(step(20, 0.1), [0, 0], 'it begins again where the arm is');
  // The same goes for a window that was in the background.
  assert.deepEqual(step(90, 5), [0, 0]);
  assert.deepEqual(step(90, 0.1), [0, 0]);
});

test('Both sleeves stay behind when the body moves', () => {
  // Outwards is to the left for the right arm.
  const step = swing((t) => ({ bodyX: over(0.3, t) }), 1);
  assert.ok(furthest(step, 0) > 1 && furthest(step, 1) < -1, `${furthest(step, 0)} ${furthest(step, 1)}`);
  // Leaning turns both arms in one direction, which raises the right one.
  const lean = swing((t) => ({ lean: 12 * over(0.3, t) }), 1);
  assert.ok(furthest(lean, 0) < -1 && furthest(lean, 1) > 1, `${furthest(lean, 0)} ${furthest(lean, 1)}`);
});

test('The wind blows both sleeves to the same side, whether they hang or are raised', () => {
  const wind = { ...windPresets.strong, gust: 0, turbulence: 0 },
    blown = (pose) => swing(() => pose, 4, { wind }).at(-1),
    [right, left] = blown({});
  assert.ok(right < -2 && Math.abs(right + left) < 1e-9, `${right} ${left}`);
  // On an arm that points up, the same direction is the other way round.
  assert.ok(blown({ armR: 90, elbowR: 80 })[0] > 1);
  assert.ok(blown({ elbowL: 120, armL: 50 })[1] < -1);
  assert.ok(swing(() => ({}), 1, { wind, groups: { ...usual, sleeves: [1, 1, 0.3, 0] } }).flat().every((value) => value === 0));
});

test('The group of the sleeves tells how much, how fast and how long they swing', () => {
  const raise = (sleeves) =>
      swing((t) => ({ armR: 12 * over(0.2, t) }), 5, { groups: { ...usual, sleeves } }).map(([right]) => right),
    [plain, strong, none] = [[1, 1, 0.3, 0.5], [2, 1, 0.3, 0.5], [0, 1, 0.3, 0.5]].map(raise);
  assert.ok(none.every((value) => value === 0));
  assert.ok(Math.abs(Math.min(...strong) / Math.min(...plain) - 2) < 0.1);
  // When it swings back past the arm
  const crossing = (frames) => frames.findIndex((value, i) => i > 5 && value > 0);
  assert.ok(crossing(raise([1, 2, 0.3, 0.5])) < crossing(plain) && crossing(plain) < crossing(raise([1, 0.4, 0.3, 0.5])));
  assert.ok(Math.max(...raise([1, 1, 1, 0.5])) < 0.2 * Math.max(...plain), 'a lot of damping leaves no swing');
  // Whatever happens, it does not turn over.
  const wild = swing((t) => ({ armR: 90 * Math.sign(Math.sin(20 * t)) }), 3, { groups: { ...usual, sleeves: [2, 2, 0.2, 2] } });
  assert.ok(wild.flat().every((value) => Math.abs(value) <= 40));
});

test('It makes no difference how often a sleeve is looked at', () => {
  const run = (fps) => {
    const solver = new Dynamics();
    let last;
    for (let i = 0; i <= fps / 2; i++)
      last = solver.step({ ...neutral, armR: 90 * over(0.4, i / fps) }, usual, 1 / fps).sleeves[0];
    return last;
  };
  for (const fps of [30, 90, 180]) assert.ok(Math.abs(run(fps) - run(60)) < 0.6, `${fps} ${run(fps)} ${run(60)}`);
});

test('The sleeves have a group like everything else that swings, which older settings do not know', () => {
  assert.ok(Object.hasOwn(groupNames, 'sleeves'));
  assert.deepEqual(Object.keys(doc.groups).sort(), Object.keys(groupNames).sort());
  const { sleeves, ...older } = structuredClone(doc.groups),
    read = (groups) => readSettings(doc, { format: 'mochi-project/1', id: doc.id, layers: {}, groups }).groups;
  assert.deepEqual(read(older).sleeves, sleeves);
  assert.notEqual(read(older).sleeves, doc.groups.sleeves, 'nobody can change the model by accident');
  assert.deepEqual(read({ ...older, sleeves: [0, 2, 0.2, 2] }).sleeves, [0, 2, 0.2, 2]);
  for (const broken of [null, [1, 1, 0.3], [1, 1, 0.1, 1], [3, 1, 0.3, 1], ['1', 1, 0.3, 1]])
    assert.throws(() => read({ ...older, sleeves: broken }), /error\.physics/, JSON.stringify(broken));
});

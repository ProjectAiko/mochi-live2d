import test from 'node:test';
import assert from 'node:assert/strict';
import { MOVES, gestureAt, isOver, withGesture } from '../src/gestures.js';
import { controls, places } from '../src/keyframes.js';
import { neutral } from '../src/motion.js';

const FRAME = 1 / 60;
const ALL = [...MOVES, 'startle', 'giggle'];
const LIMITS = Object.fromEntries([...controls, ...places].map(([key, ...limits]) => [key, limits]));

// Every frame of a gesture that belongs to a line of so many seconds.
function play(name, { side = 1, ends = 2 } = {}) {
  const frames = [];
  for (let t = 0; !isOver(name, t, t < ends ? Infinity : ends); t += FRAME) {
    assert.ok(t < 10, `${name} never ends`);
    frames.push(withGesture(neutral, gestureAt(name, t, { side, ends: t < ends ? Infinity : ends })));
  }
  return frames;
}
const values = (frames, key) => frames.map((pose) => pose[key]);
const lowest = (frames, key) => Math.min(...values(frames, key));
const highest = (frames, key) => Math.max(...values(frames, key));
// The moments in which a value turns round, with how far it is then.
const turns = (list) => list.filter((value, n) => n && n < list.length - 1 && (value - list[n - 1]) * (list[n + 1] - value) < 0);

test('Every movement begins and ends where the head was', () => {
  for (const name of ALL) {
    const frames = play(name);
    for (const [key, [, max]] of Object.entries(LIMITS))
      for (const pose of [frames[0], frames.at(-1)]) assert.ok(Math.abs(pose[key]) < 0.05 * max, `${name} ${key} ${pose[key]}`);
  }
});

test('No movement jumps or leaves the limits', () => {
  for (const name of ALL)
    for (const side of [1, -1]) {
      const frames = play(name, { side });
      for (const [key, [min, max]] of Object.entries(LIMITS)) {
        const list = values(frames, key),
          step = Math.max(0, ...list.slice(1).map((value, n) => Math.abs(value - list[n])));
        assert.ok(step <= 0.13 * (max - min), `${name} ${key} jumps by ${step}`);
        assert.ok(Math.min(...list) >= min && Math.max(...list) <= max, `${name} ${key}`);
      }
    }
});

test('A nod goes down twice, and the second time less far', () => {
  const [first, , second] = turns(values(play('nod'), 'pitch'));
  assert.ok(first < -9 && second < -3 && second > first * 0.7, `${first} ${second}`);
});

test('Shaking the head goes to both sides and gets smaller', () => {
  const sides = turns(values(play('shake'), 'yaw')).filter((value) => Math.abs(value) > 1);
  assert.ok(sides.length >= 3);
  for (const [n, value] of sides.slice(1).entries())
    assert.ok(value * sides[n] < 0 && Math.abs(value) < Math.abs(sides[n]) + 0.5, String(sides));
  assert.ok(turns(values(play('shake', { side: -1 }), 'yaw'))[0] * sides[0] < 0, 'it can begin on the other side');
});

test('A tilted head stays that way until the line ends, but not for ever', () => {
  const short = play('tilt', { ends: 0.3 }).length * FRAME,
    usual = play('tilt', { ends: 2 }).length * FRAME,
    long = play('tilt', { ends: 9 }).length * FRAME;
  assert.ok(short > 1 && short < 1.6, `short ${short}`);
  assert.ok(usual > 2.2 && usual < 2.8, `usual ${usual}`);
  assert.ok(long > usual && long < 4, `long ${long}`);
  assert.ok(highest(play('tilt'), 'roll') > 5);
  assert.ok(lowest(play('tilt', { side: -1 }), 'roll') < -5);
});

test('Bowing lowers the head with closed eyes, and hopping lifts the body twice', () => {
  const bow = play('bow'),
    deepest = bow.reduce((a, b) => (b.pitch < a.pitch ? b : a));
  assert.ok(deepest.pitch < -20 && deepest.blink > 0.9 && deepest.bodyY < 0);
  const tops = turns(values(play('hop'), 'bodyY')).filter((value) => value > 0.05);
  assert.equal(tops.length, 2);
  assert.ok(tops[1] < tops[0]);
});

test('A movement lies on top of the pose, and closed eyes stay closed', () => {
  const pose = { ...neutral, pitch: 4, blink: 1, shrugR: 0.9 },
    offsets = gestureAt('startle', 0.12, {});
  const moved = withGesture(pose, offsets);
  assert.equal(moved.pitch, 4 + offsets.pitch);
  assert.deepEqual([moved.blink, moved.shrugR], [1, 0.9]);
  assert.equal(pose.pitch, 4, 'the pose itself stays as it is');
  assert.deepEqual(gestureAt('dance', 1, {}), {});
});

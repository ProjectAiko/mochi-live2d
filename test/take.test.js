import test from 'node:test';
import assert from 'node:assert/strict';
import { readTracks, sampleTracks, tracks } from '../src/keyframes.js';
import { neutral, performancePose } from '../src/motion.js';
import { Take, toTracks } from '../src/take.js';

const EVERYTHING = tracks.map(([name]) => name);
const HEAD = ['yaw', 'pitch', 'roll'];
// What nobody sees: a hundredth of the range, or three hundredths of a unit.
// Rounded values and curves come on top.
const slackOf = ([, min, max]) => Math.max(0.03, (max - min) / 100) + 0.02;

function record(poseAt, { seconds = 10, fps = 60 } = {}) {
  const take = new Take();
  for (let frame = 0; frame <= Math.round(seconds * fps); frame++)
    take.add((frame * 100) / fps, { ...neutral, ...poseAt(frame / fps) });
  return take.poses;
}

const at = (keyframes, tick) => sampleTracks(keyframes, tick / 100, neutral);

test('A take has one pose for every tick, whatever the frame rate was', () => {
  for (const fps of [24, 60, 144]) {
    const poses = record((t) => ({ yaw: 3 * t }), { seconds: 2, fps });
    assert.equal(poses.length, 201, fps + ' FPS');
    poses.forEach(({ yaw }, tick) => assert.ok(Math.abs(yaw - tick * 0.03) < 1e-9, `${fps} FPS, ${tick}: ${yaw}`));
  }
});

test('A take keeps its own copy of a pose and leaves out what has no track', () => {
  const take = new Take(),
    pose = { ...neutral, yaw: 5, wind: 2 };
  take.add(0, pose);
  pose.yaw = 9;
  assert.equal(take.poses[0].yaw, 5);
  assert.deepEqual(Object.keys(take.poses[0]).sort(), [...EVERYTHING].sort());
});

test('A few keys follow the take as closely as anybody can see', () => {
  // Sways and glances, a wink in the wind, quick speech and a laugh.
  for (const start of [0, 8, 14]) {
    const poses = record((t) => performancePose(start + t));
    const keyframes = toTracks(poses, EVERYTHING);
    assert.deepEqual(readTracks(JSON.parse(JSON.stringify(keyframes))), keyframes);
    for (const track of tracks) {
      const [name] = track;
      assert.ok((keyframes[name]?.length ?? 0) <= 60, `${name} has ${keyframes[name]?.length} keys`);
      // The last part goes back to the beginning.
      for (let tick = 0; tick < 940; tick++) {
        const off = Math.abs(at(keyframes, tick)[name] - poses[tick][name]);
        assert.ok(off <= slackOf(track), `${name} is off by ${off} at ${tick}`);
      }
    }
  }
});

test('Slow and even movement gets by with the fewest keys', () => {
  const swing = toTracks(record((t) => ({ yaw: 20 * Math.sin((t * Math.PI) / 5) })), ['yaw']).yaw;
  assert.ok(swing.length <= 8, swing.length + ' keys');
  // The turning points are where someone would put a key by hand.
  for (const [tick, value] of [[250, 20], [750, -20]])
    assert.ok(swing.some(([when, v]) => Math.abs(when - tick) <= 12 && Math.abs(v - value) < 0.7), tick + ' has no key');
});

test('No key leaves the range of its track, so the file can be read again', () => {
  // A change of expression can swing past the end for a moment.
  const past = record((t) => ({ yaw: 45 * Math.sin(t), blink: 1.2 * Math.sin(t * 2), brow: -1.4 }));
  const keyframes = toTracks(past, EVERYTHING);
  assert.deepEqual(readTracks(keyframes), keyframes);
  assert.equal(Math.max(...keyframes.yaw.map(([, value]) => value)), 30);
  assert.deepEqual(keyframes.brow, [[0, -1]]);
});

test('What rests at zero needs no key, and what rests elsewhere needs one', () => {
  const keyframes = toTracks(record((t) => ({ yaw: 10 * Math.sin(t), blush: 0.4, brow: 0.001 })), EVERYTHING);
  assert.deepEqual(Object.keys(keyframes).sort(), ['blush', 'yaw']);
  assert.deepEqual(keyframes.blush, [[0, 0.4]]);
});

test('A take ends in its first pose, so that it repeats without a jump', () => {
  const rising = (t) => ({ yaw: -10 + 4 * t, open: 0.2 + 0.05 * t });
  for (const [seconds, end] of [[10, 1000], [9.8, 1000], [4, 460], [0, 60]]) {
    const keyframes = toTracks(record(rising, { seconds }), EVERYTHING);
    for (const tick of [end, 1000]) {
      assert.ok(Math.abs(at(keyframes, tick).yaw + 10) < 1e-9, `${seconds} s at ${tick}`);
      assert.ok(Math.abs(at(keyframes, tick).open - 0.2) < 1e-9);
    }
    const last = Math.max(...Object.values(keyframes).map((points) => points.at(-1)[0]));
    assert.ok(last <= end, `${seconds} s last until ${last}`);
    // It goes back within the time a head needs for it.
    for (let tick = 1; tick <= 1000; tick++)
      assert.ok(Math.abs(at(keyframes, tick).yaw - at(keyframes, tick - 1).yaw) < 1.5, `${seconds} s jump at ${tick}`);
  }
});

test('Tracks that the source does not move keep their keys, unless something else moved them', () => {
  const before = {
    yaw: [[0, 5], [700, 25]],
    blink: [[100, 0, [0.42, 0, 1, 1]], [110, 1], [120, 0], [900, 1]],
    blush: [[500, 0.5]],
    open: [[800, 0.9]],
  };
  const played = (t, more) => ({ ...sampleTracks(before, t, neutral), ...more });
  const short = record((t) => played(t, { yaw: -8 * t, pitch: 0, roll: 0 }), { seconds: 3 });
  const moved = toTracks(short, HEAD, before);
  assert.deepEqual(moved.blink, before.blink);
  assert.deepEqual(moved.blush, before.blush);
  assert.ok(Math.abs(at(moved, 300).yaw + 24) < 0.7);
  // Nothing of the old head is left behind the end of the new one.
  assert.equal(at(moved, 700).yaw, 0);

  // A face that was put on during the take.
  const faced = record((t) => played(t, { yaw: 0, open: t > 1 && t < 2 ? 0.6 : 0 }), { seconds: 3 });
  const covered = toTracks(faced, HEAD, before);
  assert.deepEqual(covered.blink, before.blink);
  assert.ok(Math.abs(at(covered, 150).open - 0.6) < 0.05);
  assert.deepEqual(before.open, [[800, 0.9]]);
});

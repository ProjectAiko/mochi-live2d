import test from 'node:test';
import assert from 'node:assert/strict';
import { createCanvas } from '@napi-rs/canvas';
import { createOfflineTracker } from '../src/tracking-offline.js';
import { paintFace } from './fake-camera.js';

const OPTIONS = { blinkSens: 1, mouthSens: 1, wink: true };

// A tracker that knows the normal face, and the pose that others give.
function follow(options = {}) {
  const tracker = createOfflineTracker(createCanvas),
    look = (face) => tracker.step(tracker.look(paintFace(face)), { ...OPTIONS, ...options });
  while (!tracker.isReady) assert.equal(look(), null);
  return { tracker, look };
}

test('Without the model the first pictures are the normal face', () => {
  const { tracker, look } = follow();
  for (const [key, value] of Object.entries(look())) assert.ok(Math.abs(value) < 0.05, `${key}: ${value}`);
  tracker.restart();
  assert.equal(tracker.isReady, false);
  assert.equal(look({ x: 20 }), null);
});

test('A picture without skin has no face', () => {
  const { tracker } = follow();
  const empty = createCanvas(320, 240);
  empty.getContext('2d').fillRect(0, 0, 320, 240);
  assert.equal(tracker.look(empty), null);
});

test('The head follows to the same side as in a mirror, and up', () => {
  const { look } = follow();
  assert.ok(look({ x: 30 }).yaw < -10);
  assert.ok(look({ x: -30 }).yaw > 10);
  assert.ok(look({ y: -20 }).pitch > 8);
  assert.ok(look({ y: 20 }).pitch < -8);
});

test('An eye that gets lighter closes, on the same side as in a mirror', () => {
  const { look } = follow();
  const both = look({ shut: { Left: true, Right: true } });
  assert.ok(both.blink > 0.6 && both.wink < 0.1 && both.winkL < 0.1, JSON.stringify(both));
  const left = look({ shut: { Left: true } });
  assert.ok(left.wink > 0.6 && left.blink < 0.1 && left.winkL < 0.1, JSON.stringify(left));
  const right = look({ shut: { Right: true } });
  assert.ok(right.winkL > 0.6 && right.blink < 0.1 && right.wink < 0.1, JSON.stringify(right));
});

test('Someone who does not want to wink moves both eyes alike', () => {
  const { wink, winkL } = follow({ wink: false }).look({ shut: { Left: true } });
  assert.deepEqual([wink, winkL], [0, 0]);
});

test('The dark inside of a mouth opens it, and a round one is an "o"', () => {
  const { look } = follow();
  assert.deepEqual([look().open, look().round], [0, 0]);
  const wide = look({ mouth: 8 });
  assert.ok(wide.open > 0.3 && wide.round === 0, JSON.stringify(wide));
  const round = look({ mouth: 18 });
  assert.ok(round.open > wide.open && round.round === 1, JSON.stringify(round));
});

test('A frown darkens the place between the brows', () => {
  const { look } = follow();
  assert.equal(Math.abs(look().brow), 0);
  assert.ok(look({ frown: true }).brow < -0.3);
});

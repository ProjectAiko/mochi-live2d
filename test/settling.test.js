import test from 'node:test';
import assert from 'node:assert/strict';
import { neutral } from '../src/motion.js';
import { createSettling } from '../src/settling.js';

const FRAME = 1 / 60;
const far = { ...neutral, armR: 60, signR: 3 };

test('A pose is passed on as it is while nothing settles', () => {
  const settling = createSettling();
  assert.equal(settling.step(FRAME, neutral), neutral);
  assert.equal(settling.step(FRAME, far), far);
  assert.equal(settling.isActive, false);
});

test('After a cut the last pose leads to the next one, and the hand changes its sign halfway', () => {
  const settling = createSettling();
  settling.step(FRAME, neutral);
  settling.cut();
  assert.equal(settling.isActive, true);
  const poses = [];
  while (settling.isActive) poses.push(settling.step(FRAME, far));
  assert.ok(poses[0].armR < 5 && poses.length > 10);
  for (const { armR, signR } of poses) assert.equal(signR, armR < 30 ? 0 : 3);
  assert.equal(settling.step(FRAME, far), far);
});

test('A change can take its time, and another one may come before it is over', () => {
  const settling = createSettling(),
    framesOf = () => {
      let frames = 0;
      for (; settling.isActive; frames++) settling.step(FRAME, far);
      return frames;
    };
  settling.step(FRAME, neutral);
  settling.cut(0.7);
  for (let i = 0; i < 20; i++) settling.step(FRAME, far);
  const { armR } = settling.step(FRAME, far);
  settling.cut();
  assert.ok(Math.abs(settling.step(FRAME, neutral).armR - armR) < 5, 'it goes on from what is on screen');
  assert.ok(framesOf() < 20);
  settling.cut(0.7);
  assert.ok(framesOf() > 40);
});

import test from 'node:test';
import assert from 'node:assert/strict';
import { OneEuroFilter } from '../src/one-euro.js';

const FRAME = 1 / 60;

test('A still value loses its shake, and a quick one gets through', () => {
  const calm = new OneEuroFilter(1.3, 0.07);
  let spread = 0;
  for (let i = 0; i < 120; i++) {
    const value = calm.filter(i % 2 ? 0.05 : -0.05, i * FRAME);
    if (i > 60) spread = Math.max(spread, Math.abs(value));
  }
  assert.ok(spread < 0.02, `shake: ${spread}`);
  const quick = new OneEuroFilter(5, 0.8);
  quick.filter(0, 0);
  let frames = 0;
  while (quick.filter(1, (frames + 1) * FRAME) < 0.9) frames++;
  assert.ok(frames < 4, `frames to follow a jump: ${frames}`);
});

test('After a reset the next value counts as it is', () => {
  const filter = new OneEuroFilter();
  filter.filter(10, 0);
  filter.reset();
  assert.equal(filter.filter(-3, 5), -3);
});

test('A pause or two pictures at the same time break nothing', () => {
  const filter = new OneEuroFilter();
  filter.filter(0, 1);
  assert.ok(Number.isFinite(filter.filter(1, 1)));
  assert.ok(Number.isFinite(filter.filter(1, 500)));
});

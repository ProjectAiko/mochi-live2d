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

test('A quicker pace follows sooner, and a slower one keeps more of the shake out', () => {
  const measure = (pace) => {
    const filter = new OneEuroFilter(1.3, 0.07);
    let spread = 0,
      frames = 0;
    for (let i = 0; i < 240; i++) {
      const value = filter.filter(i % 6 < 3 ? 0.5 : -0.5, i * FRAME, pace);
      if (i > 120) spread = Math.max(spread, Math.abs(value));
    }
    filter.reset();
    filter.filter(0, 0, pace);
    while (filter.filter(20, (frames + 1) * FRAME, pace) < 18) frames++;
    return { spread, frames };
  };
  const [quick, usual, calm] = [4, 1, 0.25].map(measure);
  assert.ok(quick.frames < usual.frames && usual.frames < calm.frames, JSON.stringify([quick, usual, calm]));
  assert.ok(quick.spread > usual.spread && usual.spread > calm.spread * 2, JSON.stringify([quick, usual, calm]));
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

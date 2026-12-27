import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { neutral } from '../src/motion.js';
import { closeUp, mixCamera, outputCamera, stageCamera } from '../src/camera.js';
import { VIEWS } from '../src/live-protocol.js';

const doc = JSON.parse(readFileSync('dist/mochi.model.json', 'utf8'));
const top = Math.min(...doc.parts.map((p) => p.y));
const feet = Math.max(...doc.parts.map((p) => p.y + p.height));
const rowOf = (camera, y) => camera.y + camera.scale * y;

test('The output keeps the ears inside however the head rises and leans', () => {
  for (const view of VIEWS)
    for (const [w, h] of [[1080, 1080], [1920, 1080], [608, 1080], [300, 200]])
      for (const bodyY of [-1, 0, 1])
        for (const bodyZ of [-1, 0, 1]) {
          const camera = outputCamera(view, w, h, { ...neutral, bodyY, bodyZ });
          assert.ok(rowOf(camera, top) >= 0, `${view} ${w}×${h} up ${bodyY} lean ${bodyZ}`);
        }
});

test('A bust reaches the lower edge and a full figure stands on it', () => {
  for (const view of ['bust', 'face'])
    for (const bodyY of [-1, 0, 1])
      for (const bodyZ of [-1, 0, 1]) {
        const camera = outputCamera(view, 1080, 1080, { ...neutral, bodyY, bodyZ });
        assert.ok(rowOf(camera, feet) > 1080, `${view} up ${bodyY} lean ${bodyZ}`);
      }
  const standing = outputCamera('full', 1080, 1080, neutral);
  assert.ok(rowOf(standing, feet) <= 1080 && rowOf(standing, feet) > 1020);
  // The feet stay where they are when the figure leans towards the viewer.
  const leaning = outputCamera('full', 1080, 1080, { ...neutral, bodyZ: 1 });
  assert.ok(Math.abs(rowOf(leaning, doc.h) - rowOf(standing, doc.h)) < 1e-9);
});

test('A view change moves in a straight line between both views', () => {
  const from = outputCamera('bust', 1080, 1080, neutral),
    to = outputCamera('face', 1080, 1080, neutral);
  assert.deepEqual(mixCamera(from, to, 0), from);
  assert.deepEqual(mixCamera(from, to, 1), to);
  const half = mixCamera(from, to, 0.5);
  assert.equal(rowOf(half, 400), (rowOf(from, 400) + rowOf(to, 400)) / 2);
});

test('The stage keeps the framing of earlier versions', () => {
  // Worked out by hand from v0.6.0 for a 640 × 700 stage with a 12-pixel margin.
  assert.deepEqual(stageCamera(1, 640, 700, neutral, 12), {
    scale: 688 / 1370, tx: 320, ty: 12, originX: 875, originY: 0,
  });
  const full = stageCamera(0, 640, 700, { ...neutral, bodyX: 0.5, bodyY: 3, bodyZ: -1 }, 12);
  const base = 688 / 2336;
  assert.equal(full.scale, base * 0.84);
  assert.equal(full.tx, 320 + 70 * base);
  assert.ok(Math.abs(full.ty - (12 + (688 * 0.16) / 2 - 75 * base)) < 1e-9);
  assert.equal(stageCamera(3, 640, 700, neutral, 12).originY, 117);
});

test('A close look has its place in the middle, but shows nothing from beyond the edges', () => {
  const camera = { scale: 0.5, tx: 300, ty: 20, originX: 875, originY: 100, ratio: 1 };
  const seen = ([x, y], zoom) => {
    const { scale, tx, ty, originX, originY } = closeUp(camera, [x, y], zoom, 640, 480);
    return [scale, tx + (x - originX) * scale, ty + (y - originY) * scale];
  };

  assert.deepEqual(closeUp(camera, [900, 420], 1, 640, 480), camera);
  assert.deepEqual(seen([900, 420], 2), [1, 320, 240]);
  assert.deepEqual(seen([900, 420], 6), [3, 320, 240]);
  // The upper edge is at row 60.
  assert.deepEqual(seen([900, 60], 4), [2, 320, 0]);
});

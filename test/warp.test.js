import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { readSettings } from '../src/motion.js';
import {
  emptyWarps,
  evalGrid,
  createWarpEvaluator,
  mirrorKey,
  synthCorners,
  readWarps,
  deformerHandles,
} from '../src/warp.js';

const doc = JSON.parse(readFileSync('dist/mochi.model.json', 'utf8'));

test('Empty 9-axis warps are identity and short-circuit evaluation', () => {
  const w = emptyWarps();
  assert.equal(createWarpEvaluator(w, -30, 30), null);
  assert.equal(createWarpEvaluator(w, 0, 0), null);
});

test('Every handle follows its own delta exactly on top of inherited offsets', () => {
  const w = emptyWarps();
  w.head.center[4] = [16, -24];
  const before = deformerHandles(w, 'face', 0, 0).points;
  for (let i = 0; i < 9; i++) {
    w.face.center[i] = [40, -18];
    const after = deformerHandles(w, 'face', 0, 0).points;
    for (let j = 0; j < 9; j++) {
      const [x, y] = before[j].pos;
      assert.deepEqual(after[j].pos, i === j ? [x + 40, y - 18] : [x, y]);
    }
    w.face.center[i] = [0, 0];
  }
});

test('Extreme synthesized corners round-trip and older oversized corners recover', () => {
  const w = emptyWarps();
  w.head.center[0] = [-250, 250];
  for (const id of ['left', 'right', 'up', 'down'])
    w.head[id][0] = [250, -250];
  assert.equal(synthCorners(w, 'head'), true);
  for (const id of ['upLeft', 'upRight', 'downLeft', 'downRight'])
    assert.deepEqual(w.head[id][0], [250, -250]);
  const save = () => JSON.stringify({
    format: 'mochi-project/1', id: doc.id, groups: doc.groups, layers: {}, warps: w,
  });
  assert.deepEqual(readSettings(doc, save()).warps, w);
  w.head.upLeft[0] = [300, -750];
  let warned = false;
  const recovered = readSettings(doc, save(), () => { warned = true; });
  assert.equal(warned, true);
  assert.deepEqual(recovered.warps.head.upLeft[0], [250, -250]);
  w.head.upLeft[0] = [751, 0];
  assert.throws(() => readWarps(w), /error\.warpLimit/);
  w.head.upLeft[0] = [0, 0];
  w.head.left[0] = [251, 0];
  assert.throws(() => readWarps(w), /error\.warpLimit/);
});

test('Parent and child 3x3 Bezier deformers compose smoothly across 9 directions', () => {
  const w = emptyWarps();
  // Pull head center point right by +20 at left turn, and face center down by +10.
  w.head.left[4] = [20, 0];
  w.face.left[4] = [0, 10];
  const atLeft = createWarpEvaluator(w, -30, 0);
  const [fx, fy] = atLeft('face', 874, 377.5);
  assert.ok(fx > 4.5 && fy > 2.4);
  // Hair front inherits head parent, not face child.
  const [hx, hy] = atLeft('bangs', 874, 377.5);
  assert.ok(hx > 4.5 && Math.abs(hy) < 1e-6);
  // Neutral pose remains zero.
  assert.equal(createWarpEvaluator(w, 0, 0), null);
  // Midpoint (-15, 0) smoothly interpolates between center and left.
  const atMid = createWarpEvaluator(w, -15, 0);
  const [mx] = atMid('face', 874, 377.5);
  assert.ok(mx > 0 && mx < fx);
});

test('Mirroring flips X and swaps left/right columns; synthCorners combines axes', () => {
  const w = emptyWarps();
  w.bangs.left[0] = [-12, 8]; // top-left handle
  w.bangs.up[1] = [0, -14]; // top-center handle
  const target = mirrorKey(w, 'bangs', 'left');
  assert.equal(target, 'right');
  assert.deepEqual(w.bangs.right[2], [12, 8]); // mirrored to top-right handle
  synthCorners(w, 'bangs');
  assert.deepEqual(w.bangs.upLeft[0], [-12, 8]);
  assert.deepEqual(w.bangs.upLeft[1], [0, -14]);
  assert.deepEqual(w.bangs.upRight[2], [12, 8]);
  assert.deepEqual(w.bangs.upRight[1], [0, -14]);
});

test('Warp handles include ancestor offsets and settings round-trip validates warps', () => {
  const w = emptyWarps();
  w.head.down[1] = [0, 15];
  const handles = deformerHandles(w, 'bangs', 0, -30);
  assert.equal(handles.points.length, 9);
  assert.ok(handles.points[1].pos[1] > handles.points[1].rest[1]);
  const raw = JSON.stringify({
    format: 'mochi-project/1',
    id: doc.id,
    groups: doc.groups,
    layers: {},
    warps: w,
  });
  const parsed = readSettings(doc, raw);
  assert.deepEqual(parsed.warps.head.down[1], [0, 15]);
  assert.throws(() => readWarps({ head: { left: [[999, 0]] } }));
  assert.deepEqual(evalGrid(w.head.down, [0, 0, 100, 100], 50, 0), [0, 7.5]);
});

test('A one-sided sculpt only affects adjacent poses, including midpoints', () => {
  const w = emptyWarps();
  w.face.left[4] = [40, 0];
  const center = (yaw, pitch) =>
    createWarpEvaluator(w, yaw, pitch)?.('face', 874, 377.5) ?? [0, 0];
  assert.deepEqual(center(-30, 0), [10, 0]);
  assert.deepEqual(center(-15, 0), [5, 0]);
  assert.deepEqual(center(-15, 15), [2.5, 0]);
  for (let y = 0; y <= 30; y++)
    for (let p = -30; p <= 30; p += 3)
      assert.deepEqual(center(y, p), [0, 0]);
});

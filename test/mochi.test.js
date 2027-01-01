import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createCanvas, loadImage } from '@napi-rs/canvas';
import { initializeCanvas, readPsd } from 'ag-psd';
import {
  Dynamics,
  neutral,
  mouth,
  performancePose,
  readSettings,
  LIFT_LIMIT,
} from '../src/motion.js';
import { createRenderer } from '../src/render.js';
const doc = JSON.parse(readFileSync('dist/mochi.model.json', 'utf8'));
const textures = Object.fromEntries(
  await Promise.all(
    doc.parts.map(async (p) => [
      p.id,
      await loadImage(Buffer.from(p.url.split(',')[1], 'base64')),
    ]),
  ),
);
const render = createRenderer(doc, textures, createCanvas);
const at = (img, x, y) =>
  img.data.slice((y * img.width + x) * 4, (y * img.width + x) * 4 + 4);
function eyes(img) {
  const [r, g, b, a] = at(img, 810, 420),
    [r2, g2, b2, a2] = at(img, 930, 420);
  assert.ok(r > g + 70 && r > b + 70 && a === 255, 'red iris');
  assert.ok(b2 > r2 + 70 && b2 > g2 && a2 === 255, 'blue iris');
}
test('Parts are unique, calibrated and within the original canvas', () => {
  assert.equal(doc.parts.length, 74);
  assert.equal(Object.keys(textures).length, 74);
  for (const p of doc.parts) {
    assert.ok(
      p.x >= 0 && p.y >= 0 && p.x + p.width <= doc.w && p.y + p.height <= doc.h,
    );
    assert.deepEqual(
      [p.width, p.height],
      [textures[p.id].width, textures[p.id].height],
    );
  }
  assert.deepEqual(
    doc.parts.filter((p) => p.edited).map((p) => p.id),
    ['back', 'armR', 'armL', 'body', 'irisR', 'irisL', 'tongue'],
  );
});
test('PSD has clipping bases, sleeves behind thighs and both eye colors', () => {
  initializeCanvas(createCanvas);
  const psd = readPsd(readFileSync('dist/Mochi.psd'), { useImageData: true });
  assert.deepEqual(
    [psd.width, psd.height, psd.children.length],
    [1750, 2336, 74],
  );
  const ids = psd.children.map((p) => p.name.split(' ')[0]);
  for (const side of ['L', 'R'])
    assert.ok(ids.indexOf('arm' + side) < ids.indexOf('thigh' + side));
  let base;
  for (const [i, layer] of psd.children.entries()) {
    const p = doc.parts.find((p) => p.id === ids[i]);
    if (!layer.clipping) base = p.id;
    assert.equal(p.mask, layer.clipping ? base : null);
    assert.equal(layer.hidden, p.hidden);
    assert.ok(layer.imageData.data.length);
  }
  eyes(psd.imageData);
});
test('Renderer preserves irises and respects visibility and mouth clipping', () => {
  const c = createCanvas(doc.w, doc.h).getContext('2d'),
    motion = new Dynamics().positions();
  function draw(pose, layers) {
    c.clearRect(0, 0, doc.w, doc.h);
    render(c, { ...neutral, ...pose }, motion, layers);
    return c.getImageData(0, 0, doc.w, doc.h);
  }
  const still = draw({});
  eyes(still);
  assert.equal(at(still, 0, 0)[3], 0);
  const noIris = draw({}, { irisR: { visible: false } });
  assert.ok(at(noIris, 810, 420)[1] > 200);
  const open = draw({ open: 1 }),
    empty = draw(
      { open: 1 },
      { tongue: { visible: false }, teeth: { visible: false } },
    );
  let changed = 0;
  for (let y = 445; y < 530; y++)
    for (let x = 830; x < 920; x++) {
      if (at(open, x, y).some((v, k) => v !== at(empty, x, y)[k])) {
        changed++;
        assert.ok(x >= 850 && x < 900 && y >= 466 && y < 496);
      }
    }
  assert.ok(changed > 40);
});
test('Three mouth weights add up to one, round requires an open mouth', () => {
  assert.deepEqual(mouth({ ...neutral, round: 1 }), [1, 0, 0]);
  for (let i = 0; i <= 100; i++) {
    const mix = mouth({ ...neutral, round: i / 100, open: i / 100 });
    assert.ok(mix.every((v) => v >= 0 && v <= 1));
    assert.ok(Math.abs(mix.reduce((x, y) => x + y) - 1) < 1e-8);
  }
});
test('A round mouth that is drawn in says "u" and is smaller all around than an "o"', () => {
  const c = createCanvas(doc.w, doc.h).getContext('2d'),
    motion = new Dynamics().positions(),
    without = { round: { visible: false } };
  // How wide and high the round mouth is, by what is gone without it.
  function sizeOf(pose) {
    const [shown, hidden] = [{}, without].map((layers) => {
      c.clearRect(0, 0, doc.w, doc.h);
      render(c, { ...neutral, open: 0.4, round: 1, ...pose }, motion, layers);
      return c.getImageData(780, 420, 180, 130);
    });
    const changed = [];
    for (let i = 0; i < shown.data.length; i += 4)
      if (shown.data[i] !== hidden.data[i]) changed.push([(i / 4) % 180, Math.floor(i / 4 / 180)]);
    return [0, 1].map((axis) => {
      const places = changed.map((place) => place[axis]);
      return Math.max(...places) - Math.min(...places);
    });
  }
  const [wide, high] = sizeOf({}),
    [narrow, low] = sizeOf({ mouthW: -1 });
  assert.ok(wide > 10 && high > 10, `${wide}, ${high}`);
  assert.ok(narrow < wide * 0.72 && low < high * 0.8, `${narrow} of ${wide}, ${low} of ${high}`);
  assert.ok(sizeOf({ mouthW: 1 })[0] > wide);
});
test('Nodding swings the hair vertically, a pure turn does not, and both reset', () => {
  const dyn = new Dynamics(),
    peak = {};
  for (let i = 0; i <= 240; i++) {
    const pitch = 30 * Math.sin((Math.PI * i) / 60);
    const { lift } = dyn.step({ ...neutral, pitch }, doc.groups, 1 / 60);
    for (const [key, chain] of Object.entries(lift)) {
      assert.equal(chain[0], 0);
      assert.ok(chain.every((v) => Math.abs(v) <= LIFT_LIMIT));
      peak[key] = Math.max(peak[key] || 0, Math.abs(chain[3]));
    }
  }
  assert.deepEqual(Object.keys(peak).sort(), [
    'back',
    'bangs',
    'bust',
    'sideL',
    'sideR',
  ]);
  assert.ok(Object.values(peak).every((v) => v > 1.5));
  // Looking up leaves the tips behind, below their rest position.
  const up = new Dynamics();
  let lift;
  for (let i = 0; i < 12; i++)
    lift = up.step({ ...neutral, pitch: i * 2 }, doc.groups, 1 / 60).lift;
  assert.ok(lift.back[3] > 0);
  const turn = new Dynamics();
  for (let i = 0; i <= 120; i++) {
    const out = turn.step(
      { ...neutral, yaw: 30 * Math.sin((Math.PI * i) / 60) },
      doc.groups,
      1 / 60,
    );
    assert.ok(Object.values(out.lift).every((c) => c.every((v) => v === 0)));
  }
  assert.deepEqual(
    dyn.step(neutral, doc.groups, 1),
    new Dynamics().positions(),
  );
});
test('All physics groups move with fixed roots, stay bounded and reset after a long pause', () => {
  // The sleeves hang on the arms, which stay where they are here.
  const { sleeves, ...groups } = doc.groups;
  const dyn = new Dynamics(),
    active = new Set();
  for (let i = 0; i < 960; i++) {
    const p = dyn.step(performancePose(i / 60), doc.groups, 1 / 60);
    for (const key of Object.keys(groups)) {
      const chain = p[key];
      assert.equal(chain[0], 0);
      assert.ok(chain.every((v) => Math.abs(v) <= 95));
      if (Math.abs(chain[3]) > 1) active.add(key);
    }
  }
  assert.ok(sleeves);
  assert.deepEqual(active, new Set(Object.keys(groups)));
  assert.deepEqual(
    dyn.step(neutral, doc.groups, 1),
    new Dynamics().positions(),
  );
  assert.deepEqual(
    dyn.step(neutral, doc.groups, 0.1, false),
    new Dynamics().positions(),
  );
});
test('Settings round trip and reject foreign or invalid data', () => {
  const data = {
    format: 'mochi-project/1',
    id: doc.id,
    hands: true,
    groups: structuredClone(doc.groups),
    layers: { armR: { visible: false, x: -10, y: 6 } },
  };
  const read = () => readSettings(doc, JSON.stringify(data));
  assert.deepEqual(read(), { groups: data.groups, layers: data.layers });
  data.layers.armR.x = 200;
  assert.throws(read);
  data.layers.armR.x = 0;
  data.id = 'other';
  assert.throws(read);
  data.id = doc.id;
  data.groups.tail[1] = 0;
  assert.throws(read);
});

test('Older settings inherit accessory defaults without replacing skirt edits', () => {
  const groups = structuredClone(doc.groups);
  delete groups.belt;
  delete groups.flower;
  groups.skirt[0] = 1.37;
  const read = () => readSettings(doc, JSON.stringify({
    format: 'mochi-project/1', id: doc.id, layers: {}, groups,
  })).groups;
  const restored = read();
  assert.equal(restored.skirt[0], 1.37);
  for (const id of ['belt', 'flower']) {
    assert.deepEqual(restored[id], doc.groups[id]);
    assert.notEqual(restored[id], doc.groups[id]);
  }
  groups.belt = [0.45, 1.1, 0.8, 1];
  assert.deepEqual(read().belt, groups.belt);
  groups.flower = [1, -1, 1, 1];
  assert.throws(read, /error.physics/);
});

test('Skirt and tassel bend below the waistband and clasp only', () => {
  for (const [id, root] of [['skirt', 925], ['belt', 946]]) {
    const { x, y, width, height } = doc.parts.find((part) => part.id === id);
    const ctx = createCanvas(width + 200, height).getContext('2d');
    ctx.translate(100 - x, -y);
    const layers = Object.fromEntries(doc.parts.map((p) => [p.id, { visible: id === p.id }]));
    const still = new Dynamics().positions();
    function sample(curve) {
      ctx.clearRect(x - 100, y, width + 200, height);
      render(ctx, neutral, { ...still, [id]: curve }, layers);
      return ctx.getImageData(0, 0, width + 200, height).data;
    }
    const base = sample([0, 0, 0, 0]);
    const seam = (root - y) * (width + 200) * 4;
    for (const sign of [-1, 1]) {
      const moved = sample([0, 10, 25, 40].map((n) => sign * n));
      assert.ok(base.subarray(0, seam).every((v, i) => v === moved[i]), id);
      assert.ok(base.subarray(seam).some((v, i) => Math.abs(v - moved[i + seam]) > 100), id);
    }
  }
});

test('Skirt, tassel and head ornament respond to wind independently', () => {
  const solver = new Dynamics();
  const groups = structuredClone(doc.groups);
  groups.belt[0] = 0;
  const pose = { ...neutral, wind: 1.5 };
  const frames = Array.from({ length: 120 }, () => solver.step(pose, groups, 1 / 60));
  assert.ok(frames.every((m) => m.belt.every((x) => x === 0)));
  for (const id of ['skirt', 'flower'])
    assert.ok(frames.some((m) => Math.abs(m[id][3]) > 1));
});

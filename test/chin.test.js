import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createCanvas, loadImage } from '@napi-rs/canvas';
import { defaults, readRig } from '../src/skeleton.js';
import { neutral, Dynamics } from '../src/motion.js';
import { createRenderer } from '../src/render.js';
import { liftPose, reveal } from '../src/chin.js';

test('Earlier rigs default to full jaw control and reject invalid values', () => {
  const { jawLift, chinPaint, crownCover, ...legacy } = defaults;
  assert.deepEqual(readRig(legacy), defaults);
  assert.throws(() => readRig({ ...defaults, chinPaint: 2 }));
  assert.throws(() => readRig({ ...defaults, jawLift: -1 }));
});
test('The correction ramps up progressively and the nod returns to rest', () => {
  assert.ok(reveal({ pitch: 5 }) < 0.05);
  assert.equal(reveal({ pitch: 30 }), 1);
  for (let i = 0; i < 300; i++)
    assert.ok(reveal({ pitch: i / 10 }) <= reveal({ pitch: (i + 1) / 10 }));
  assert.deepEqual(liftPose(0), liftPose(10));
  assert.equal(liftPose(7.5).open, 0.8);
});
test('The user patch is visible only on lifted poses and remains inside the neck', async () => {
  const doc = JSON.parse(readFileSync('dist/mochi.model.json', 'utf8'));
  const textures = Object.fromEntries(
    await Promise.all(
      doc.parts.map(async (p) => [p.id, await loadImage(p.url)]),
    ),
  );
  textures.chin = await loadImage(doc.chin);
  assert.equal(textures.chin.width, 2048);
  const render = createRenderer(doc, textures, createCanvas);
  const motion = new Dynamics().positions();
  const c = createCanvas(300, 220).getContext('2d');
  c.translate(-725, -405);
  function draw(yaw, pitch, opts = {}, layers = {}) {
    c.clearRect(725, 405, 300, 220);
    render(c, { ...neutral, pitch, yaw }, motion, layers, {
      ...defaults,
      ...opts,
    });
    return c.getImageData(0, 0, 300, 220).data;
  }
  for (const pitch of [-30, 0])
    assert.deepEqual(draw(0, pitch), draw(0, pitch, { jawLift: 0 }));
  for (const yaw of [-30, 0, 30]) {
    const on = draw(yaw, 30),
      off = draw(yaw, 30, { chinPaint: 0 });
    const neckOnly = Object.fromEntries(
      doc.parts.map((p) => [p.id, { x: 0, y: 0, visible: p.id === 'neck' }]),
    );
    const mask = draw(yaw, 30, {}, neckOnly);
    let n = 0;
    for (let i = 0; i < on.length; i += 4) {
      assert.equal(on[i + 3], off[i + 3]);
      if (Math.abs(on[i + 1] - off[i + 1]) > 2) {
        n++;
        assert.ok(mask[i + 3] > 0);
      }
    }
    assert.ok(n > 20);
  }
});

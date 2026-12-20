import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createCanvas, loadImage } from '@napi-rs/canvas';
import { defaults, readRig } from '../src/skeleton.js';
import { neutral, Dynamics } from '../src/motion.js';
import { createRenderer } from '../src/render.js';
import { localFace } from '../src/turns.js';
import { liftPose, reveal } from '../src/chin.js';

test('Earlier rigs inherit jaw defaults and preserve disabled corrections', () => {
  const { jawLift, jawShadow, jawFade, crownCover, ...legacy } = defaults;
  assert.deepEqual(readRig(legacy), defaults);
  const disabled = readRig({ ...legacy, jawLift: 0 });
  assert.equal(disabled.jawShadow, 0);
  assert.equal(disabled.jawFade, 0);
  assert.throws(() => readRig({ ...defaults, jawShadow: 1.1 }));
  assert.throws(() => readRig({ ...defaults, jawFade: -0.1 }));
  // The chin patch slider was removed. Saved files may still carry its value.
  assert.deepEqual(readRig({ ...defaults, chinPaint: 0.4 }), defaults);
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
test('Looking up rounds the chin into the jaw without changing the front view', () => {
  // How far the tip hangs below the jaw line on either side.
  const drop = (pitch, yaw = 0) => {
    const y = (x, bindY) => localFace(x, bindY, { ...neutral, pitch, yaw, jawLift: 1 }, 1)[1];
    return y(874, 524) - (y(874 - 46, 505) + y(874 + 46, 505)) / 2;
  };
  assert.ok(Math.abs(drop(0) - 19) < 0.01);
  assert.ok(drop(30) < 0.65 * drop(0), String(drop(30)));
  assert.ok(drop(15) < drop(0) && drop(15) > drop(30));
  assert.ok(Math.abs(drop(30, -30) - drop(30, 30)) < 1);
});
test('The independent underside extends below the face and follows its skin tone', async () => {
  const doc = JSON.parse(readFileSync('dist/mochi.model.json', 'utf8'));
  assert.equal(doc.chin, undefined);
  const textures = Object.fromEntries(
    await Promise.all(
      doc.parts.map(async (p) => [p.id, await loadImage(p.url)]),
    ),
  );
  const motion = new Dynamics().positions();
  const c = createCanvas(300, 220).getContext('2d');
  c.translate(-725, -405);
  const draw = (render, pitch, rig = {}, yaw = 0) => {
    c.clearRect(725, 405, 300, 220);
    render(c, { ...neutral, pitch, yaw }, motion, {}, { ...defaults, ...rig });
    return c.getImageData(0, 0, 300, 220).data;
  };
  const render = createRenderer(doc, textures, createCanvas);
  const off = { jawLift: 0, jawShadow: 0, jawFade: 0 };
  for (const pitch of [-30, 0])
    assert.deepEqual(draw(render, pitch), draw(render, pitch, off));
  const baseline = draw(render, 30, off);
  for (const key of Object.keys(off)) {
    const corrected = draw(render, 30, { ...off, [key]: 1 });
    assert.ok(baseline.some((v, i) => v !== corrected[i]), key);
  }

  // Scan down the middle of the face: lit skin first, then the underside.
  const column = (data) => Array.from({ length: 100 }, (_, y) => {
    const i = 4 * (300 * (y + 30) + 149);
    return [data[i], data[i + 1], data[i + 2]];
  });
  const at = (data, y) => column(data)[y - 435];
  const hidden = { neck: { visible: false }, body: { visible: false } };
  const { meshes } = render(c, { ...neutral, pitch: 30 }, motion, hidden, defaults);
  assert.equal(meshes.jaw.vertices.length, 294);
  const tip = Math.round(meshes.jaw.vertices.at(-25)[1]);
  const faceOnly = Object.fromEntries(doc.parts.map(({id}) => [id, { visible: id === 'face' }]));
  for (const yaw of [-30, 0, 30]) {
    c.clearRect(725, 405, 300, 220);
    const pose = { ...neutral, pitch: 30, yaw };
    const { meshes: { jaw } } = render(c, pose, motion, faceOnly);
    const [x, y] = jaw.vertices.at(-25);
    const alpha = () => c.getImageData(Math.floor(x) - 725, Math.floor(y) - 405 - 3, 1, 1).data[3];
    assert.ok(alpha() > 200);
    c.clearRect(725, 405, 300, 220);
    const noLift = render(c, pose, motion, faceOnly, { ...defaults, jawLift: 0 });
    assert.equal(noLift.meshes.jaw, undefined);
  }
  const lit = at(draw(render, 30), tip - 20);
  const under = at(draw(render, 30), tip - 3);
  assert.ok(lit[1] - under[1] > 25, `${lit} / ${under}`);
  const flat = draw(render, 30, { shade: 0 });
  assert.ok(Math.abs(at(flat, tip - 20)[1] - at(flat, tip - 3)[1]) < 12);

  // The same artwork in a cool skin tone must stay cool.
  const face = createCanvas(textures.face.width, textures.face.height);
  const g = face.getContext('2d');
  g.drawImage(textures.face, 0, 0);
  g.globalCompositeOperation = 'source-atop';
  g.fillStyle = '#7fa8d8';
  g.fillRect(0, 0, face.width, face.height);
  const cool = createRenderer(doc, { ...textures, face }, createCanvas);
  const [r, , b] = at(draw(cool, 30), tip - 3);
  assert.ok(b > r, `${r} / ${b}`);
});

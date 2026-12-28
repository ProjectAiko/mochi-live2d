import assert from 'node:assert/strict';
import test from 'node:test';
import { createCanvas } from '@napi-rs/canvas';
import { modelFor } from '../src/character-model.js';
import { hairSurface } from '../src/head-shape.js';
import { Dynamics, neutral } from '../src/motion.js';
import { createRenderer } from '../src/render.js';
import { defaults } from '../src/skeleton.js';
import { measureTemples } from '../src/temples.js';
import { blendTurn } from '../src/turns.js';
import { doc, resized } from './other-character.js';

const SIZE = 0.6, LEFT = 500, TOP = 300, HAIR = ['bangs', 'sideR', 'sideL'];
const still = new Dynamics().positions();
const wide = resized(SIZE, LEFT, TOP);
const partOf = (id) => wide.parts.find((part) => part.id === id);
const model = modelFor(doc, wide.parts, doc.parts, wide.joints), { head } = model.frame;
const pixelsOf = (canvas) => canvas.getContext('2d').getImageData(0, 0, canvas.width, canvas.height).data;

// The same character with hair that ends where her face does, or not far beyond, and with a face in a colour of its own.
function trimmed(beyond) {
  const face = partOf('face'), ink = pixelsOf(wide.textures.face), textures = { ...wide.textures };
  for (const id of HAIR) {
    const part = partOf(id), canvas = createCanvas(part.width, part.height), c = canvas.getContext('2d');
    const isFace = (x, row) => ink[4 * ((row - face.y) * face.width + x) + 3] > 127;
    c.drawImage(wide.textures[id], 0, 0);
    for (let row = Math.round(head.from(0, 240)[1]); row < head.from(0, 470)[1]; row++) {
      const solid = Array.from({ length: face.width }, (_, x) => x).filter((x) => isFace(x, row)),
        left = face.x + solid[0] - beyond - part.x, right = face.x + solid.at(-1) + 1 + beyond - part.x;
      c.clearRect(0, row - part.y, Math.max(0, left), 1);
      c.clearRect(right, row - part.y, part.width, 1);
    }
    textures[id] = canvas;
  }
  const skin = createCanvas(face.width, face.height), c = skin.getContext('2d');
  c.drawImage(wide.textures.face, 0, 0);
  c.globalCompositeOperation = 'source-in';
  c.fillStyle = '#ff00ff';
  c.fillRect(0, 0, face.width, face.height);
  return { ...textures, face: skin };
}
const only = (ids) => Object.fromEntries(doc.parts.map(({ id }) => [id, { x: 0, y: 0, visible: ids.includes(id) }]));

// How wide the strip of skin beside the hair is at the most, on the side that a turn shows.
function stripOf(textures, yaw) {
  const draw = createRenderer(model, textures, createCanvas), canvas = createCanvas(1050, 700), c = canvas.getContext('2d');
  c.translate(-LEFT, -TOP);
  draw(c, { ...neutral, yaw }, still, only(['face', ...HAIR]), { ...defaults, shade: 0 });
  const data = pixelsOf(canvas), d = -Math.sign(yaw);
  let widest = 0;
  for (let y = 290; y <= 400; y += 10) {
    const row = Math.round(head.from(0, y)[1] - TOP), at = (x) => data.subarray(4 * (row * 1050 + x), 4 * (row * 1050 + x) + 4);
    let x = d < 0 ? 0 : 1049;
    while (at(x)[3] < 128) x -= d;
    let bare = 0;
    while (at(x)[0] > 200 && at(x)[1] < 80 && at(x)[2] > 200) [x, bare] = [x - d, bare + 1];
    widest = Math.max(widest, bare);
  }
  return widest;
}

test('Hair that ends at the edge of a face still covers the temples when the head turns', () => {
  const textures = trimmed(2);
  for (const yaw of [10, 20, 30, -10, -20, -30]) {
    const strip = stripOf(textures, yaw);
    assert.ok(strip <= 2, `${strip} pixels of the temple are bare at ${yaw} degrees`);
  }
});

test('Only hair that would not cover the temples is held back', () => {
  const index = Object.fromEntries(wide.parts.map((part) => [part.id, part])),
    enough = measureTemples(index, wide.textures, createCanvas, head),
    short = measureTemples(index, trimmed(2), createCanvas, head);
  const at = (temples, yaw, [x, y]) => {
    const p = { ...neutral, yaw };
    return hairSurface(p, defaults, blendTurn(yaw, 0), still, temples).sideR(x, y);
  };
  const [temple, middle] = [[760, 340], [871, 340]];

  assert.deepEqual(at(enough, 30, temple), at(null, 30, temple));
  assert.ok(at(short, 30, temple)[0] < at(null, 30, temple)[0] - 10);
  assert.deepEqual(at(short, 30, middle), at(null, 30, middle));
  assert.deepEqual(at(short, 0, temple), at(null, 0, temple));
});

test('A face that no hair covers is left alone', () => {
  const index = Object.fromEntries(wide.parts.map((part) => [part.id, { ...part, missing: HAIR.includes(part.id) }]));

  for (const { rows } of measureTemples(index, wide.textures, createCanvas, head)) assert.deepEqual(rows, []);
});

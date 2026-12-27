import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createCanvas } from '@napi-rs/canvas';
import { cover, grid } from '../src/mesh.js';
import { Dynamics, neutral } from '../src/motion.js';
import { createRenderer } from '../src/render.js';

const template = JSON.parse(readFileSync('dist/mochi.model.json', 'utf8'));
const paint = (width, height, color) => {
  const canvas = createCanvas(width, height), c = canvas.getContext('2d');
  c.fillStyle = color;
  c.fillRect(0, 0, width, height);
  return canvas;
};
// A character that only has these parts: [left, top, width, height, color].
function draw(shapes, pose = {}) {
  const doc = structuredClone(template), textures = {}, layers = {};
  for (const part of doc.parts) {
    const [x, y, width, height, color] = shapes[part.id] ?? [part.x, part.y, part.width, part.height, 'transparent'];
    Object.assign(part, { x, y, width, height });
    textures[part.id] = paint(width, height, color);
    if (!shapes[part.id]) layers[part.id] = { visible: false };
  }
  const stage = createCanvas(doc.w, doc.h), c = stage.getContext('2d');
  createRenderer(doc, textures, createCanvas)(c, { ...neutral, ...pose }, new Dynamics().positions(), layers);
  return (x, y) => [...c.getImageData(x, y, 1, 1).data];
}

test('A grid gets more lines until it holds a larger picture, and stays as it is for its own', () => {
  const spec = { xs: [100, 150, 200], ys: [10, 60] };
  assert.deepEqual(cover(spec, { x: 110, y: 20, width: 80, height: 30 }), spec);
  const wider = cover(spec, { x: 20, y: 10, width: 190, height: 150 });
  assert.deepEqual(wider.xs, [20, 60, 100, 150, 200, 210]);
  assert.deepEqual([wider.ys[0], wider.ys.at(-1)], [10, 160]);
  assert.equal(grid(wider).uv.length, wider.xs.length * wider.ys.length);
  assert.deepEqual(cover(template.meshes.body, template.parts.find(({ id }) => id === 'body')), template.meshes.body);
});

test('A face, a neck and a body of any size are drawn as a whole', () => {
  const at = draw({ face: [600, 100, 560, 520, '#fcc'], neck: [780, 560, 200, 260, '#cfc'], body: [500, 760, 760, 700, '#ccf'] });
  for (const [x, y] of [[604, 104], [1156, 104], [604, 616], [880, 360]]) assert.equal(at(x, y)[3], 255, `the face at ${x}, ${y}`);
  assert.deepEqual(at(880, 700).slice(0, 3), [204, 255, 204]);
  for (const [x, y] of [[504, 764], [1256, 1456], [880, 1100]]) assert.deepEqual(at(x, y), [204, 204, 255, 255], `the body at ${x}, ${y}`);
});

test('A large eye is not cut off by the canvas on which it is put together', () => {
  const at = draw({ whiteR: [560, 300, 300, 240, '#fff'], irisR: [560, 300, 300, 240, '#00f'] });
  for (const [x, y] of [[566, 306], [854, 306], [854, 534], [700, 420]]) assert.deepEqual(at(x, y).slice(0, 3), [0, 0, 255], `${x}, ${y}`);
});

test('A collar that lies on a neck is not faded into it', () => {
  const at = draw({ neck: [845, 470, 60, 100, '#cfc'], body: [700, 500, 350, 400, '#ccf'] });
  assert.deepEqual(at(740, 505), [204, 204, 255, 255]);
  assert.deepEqual(at(875, 520), [204, 204, 255, 255]);
});

import test from 'node:test';
import assert from 'node:assert/strict';
import { createCanvas } from '@napi-rs/canvas';
import { createPreview, thumbnailOf } from '../src/part-preview.js';

const layer = (color, left, top, width, height, more = {}) => {
  const canvas = createCanvas(width, height), c = canvas.getContext('2d');
  c.fillStyle = color;
  c.fillRect(0, 0, width, height);
  return { canvas, left, top, opacity: 1, clip: null, box: { left, top, right: left + width, bottom: top + height }, ...more };
};
const colorAt = (c, x, y) => [...c.getImageData(x, y, 1, 1).data];

test('The preview shows the layers where they are, and points one out by fading the others', () => {
  const psd = { width: 200, height: 400, layers: [layer('#f00', 20, 40, 60, 80), layer('#00f', 120, 300, 40, 60)] };
  const preview = createPreview(psd, 200, createCanvas), c = createCanvas(preview.width, preview.height).getContext('2d');
  preview.draw(c, () => true);
  assert.deepEqual([preview.width, colorAt(c, 25, 40), colorAt(c, 70, 165), colorAt(c, 5, 5)[3]],
    [100, [255, 0, 0, 255], [0, 0, 255, 255], 0]);
  preview.draw(c, () => true, 1);
  assert.ok(colorAt(c, 25, 40)[3] < 60);
  assert.equal(colorAt(c, 70, 165)[3], 255);
});

test('A clipped layer shows only on the layer below it', () => {
  const psd = { width: 100, height: 100, layers: [layer('#f00', 10, 10, 30, 30), layer('#0f0', 20, 20, 60, 60, { clip: [0] })] };
  const preview = createPreview(psd, 100, createCanvas), c = createCanvas(100, 100).getContext('2d');
  preview.draw(c, () => true);
  assert.deepEqual([colorAt(c, 15, 15), colorAt(c, 30, 30), colorAt(c, 60, 60)[3]], [[255, 0, 0, 255], [0, 255, 0, 255], 0]);
});

test('A layer takes only the room of what is painted, so that hundreds of them fit into the memory', () => {
  const sizes = [], psd = { width: 1000, height: 2000, layers: [layer('#f00', 100, 100, 50, 50), { ...layer('#f00', 0, 0, 5, 5), box: null }] };
  createPreview(psd, 900, (w, h) => (sizes.push([w, h]), createCanvas(w, h)));
  // One picture for the first layer, none for the empty one, and two to work on.
  assert.equal(sizes.length, 3);
  assert.ok(sizes[0][0] <= 26 && sizes[0][1] <= 26, String(sizes[0]));
});

test('A thumbnail fills its square with what is painted', () => {
  const tile = thumbnailOf(layer('#f00', 500, 700, 40, 20), 40, createCanvas), c = tile.getContext('2d');
  assert.deepEqual([colorAt(c, 20, 20), colorAt(c, 20, 3)[3]], [[255, 0, 0, 255], 0]);
});

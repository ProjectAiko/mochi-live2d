import test from 'node:test';
import assert from 'node:assert/strict';
import { createCanvas } from '@napi-rs/canvas';
import { initializeCanvas, readPsd, writePsd } from 'ag-psd';
import { readLayers } from '../src/psd-layers.js';

initializeCanvas(createCanvas);
const paint = (width, height, color = '#f00', { x = 0, y = 0, w = width, h = height } = {}) => {
  const canvas = createCanvas(width, height), c = canvas.getContext('2d');
  c.fillStyle = color;
  c.fillRect(x, y, w, h);
  return canvas;
};
const read = (children) => readLayers(readPsd(writePsd({ width: 100, height: 80, children })), createCanvas);
const alphaAt = ({ canvas }, x, y) => canvas.getContext('2d').getImageData(x, y, 1, 1).data[3];

test('Layers come from the lowest to the highest, with their groups and what those pass on', () => {
  const layers = read([
    { name: 'back', left: 10, top: 5, canvas: paint(20, 30) },
    { name: 'Head', opacity: 0.5, children: [
      { name: 'face', opacity: 0.5, canvas: paint(10, 10) },
      { name: 'Eyes', hidden: true, children: [{ name: 'iris', canvas: paint(4, 4) }] },
    ] },
    { name: 'nothing', children: [] },
  ]);
  assert.deepEqual(layers.map(({ name, groups, hidden }) => [name, groups, hidden]), [
    ['back', [], false], ['face', ['Head'], false], ['iris', ['Head', 'Eyes'], true],
  ]);
  assert.ok(Math.abs(layers[1].opacity - 0.25) < 0.01);
  assert.deepEqual(layers[0].box, { left: 10, top: 5, right: 30, bottom: 35 });
});

test('The box holds what is painted and lies on the canvas, and the columns tell how much is where', () => {
  const [layer, empty] = read([
    { name: 'a', left: -10, top: 0, canvas: paint(50, 20, '#00f', { x: 5, y: 4, w: 20, h: 10 }) },
    { name: 'empty', canvas: createCanvas(8, 8) },
  ]);
  assert.deepEqual(layer.box, { left: 0, top: 4, right: 15, bottom: 14 });
  assert.equal(layer.ink, 150);
  assert.equal(layer.columns[14], 10);
  assert.equal(layer.columns[15], 0);
  assert.ok(Math.abs(layer.cells.reduce((sum, n) => sum + n, 0) - 150) < 0.01);
  assert.equal(empty.box, null);
  assert.equal(empty.ink, 0);
});

test('A mask is applied to its layer, and the mask of a group to all layers in it', () => {
  const half = { left: 0, top: 0, right: 10, bottom: 20, defaultColor: 0, canvas: paint(10, 20, '#fff') };
  const layers = read([
    { name: 'masked', canvas: paint(20, 20), mask: half },
    { name: 'off', canvas: paint(20, 20), mask: { ...half, disabled: true } },
    { name: 'group', mask: half, children: [{ name: 'inside', left: 5, top: 0, canvas: paint(20, 20) }] },
  ]);
  assert.deepEqual(layers.map(({ box }) => box.right), [10, 20, 10]);
  assert.equal(alphaAt(layers[0], 15, 5), 0);
  assert.equal(alphaAt(layers[0], 5, 5), 255);
});

test('A clipped layer knows the layers that it is clipped to', () => {
  const layers = read([
    { name: 'white', canvas: paint(9, 9) },
    { name: 'iris', clipping: true, canvas: paint(9, 9) },
    { name: 'glint', clipping: true, canvas: paint(9, 9) },
    { name: 'hair', children: [{ name: 'one', canvas: paint(9, 9) }, { name: 'two', canvas: paint(9, 9) }] },
    { name: 'shade', clipping: true, canvas: paint(9, 9) },
  ]);
  assert.deepEqual(layers.map(({ clip }) => clip), [null, [0], [0], null, null, [3, 4]]);
});

test('A name of any length is cut, so that reading it takes no time', () => {
  const [layer] = read([{ name: '髪'.repeat(5000), children: [{ name: '髪'.repeat(40000), canvas: paint(4, 4) }] }]);
  assert.equal(layer.name.length, 200);
  assert.equal(layer.groups[0].length, 200);
});

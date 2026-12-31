import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createCanvas } from '@napi-rs/canvas';
import { initializeCanvas, writePsd } from 'ag-psd';
import { SIGNS } from '../src/hands.js';
import { isCertain } from '../src/part-finder.js';
import { openPsd } from '../src/psd.js';
import { makeParts } from '../src/part-maker.js';

initializeCanvas(createCanvas);
const template = JSON.parse(readFileSync('dist/mochi.model.json', 'utf8'));
const doc = { ...template, w: 200, h: 300, splitX: 100 };
const paint = (width, height, color) => {
  const canvas = createCanvas(width, height), c = canvas.getContext('2d');
  c.fillStyle = color;
  c.fillRect(0, 0, width, height);
  return canvas;
};
const layer = (name, [left, top, width, height], color = '#f00', more = {}) => ({ name, left, top, canvas: paint(width, height, color), ...more });
function make(children, choices, size = { width: 200, height: 300 }) {
  const opened = openPsd(writePsd({ ...size, children }), doc, createCanvas, choices), made = makeParts(opened, opened.found, doc, createCanvas);
  return { ...made, isCertain: isCertain(opened), of: (id) => made.updates.find((update) => update.id === id) };
}
const colorAt = ({ x, y, canvas }, u, v) => [...canvas.getContext('2d').getImageData(u - x, v - y, 1, 1).data];
const FACE = layer('face', [70, 40, 60, 60], '#fdd');

test('The layers of a part are put on each other in their order', () => {
  const { of, isCertain } = make([FACE, layer('front hair', [60, 30, 80, 30], '#00f'), layer('bangs light', [80, 40, 10, 10], '#fff', { opacity: 0.5 })]);
  assert.equal(isCertain, false);
  const { x, y, width, height } = of('bangs');
  assert.deepEqual([x, y, width, height], [56, 26, 88, 38]);
  assert.deepEqual(colorAt(of('bangs'), 65, 35), [0, 0, 255, 255]);
  const [r, , b] = colorAt(of('bangs'), 85, 45);
  assert.ok(Math.abs(r - 128) < 3 && b === 255);
});

test('A layer is cut to what it is clipped to, and a shade darkens what lies below it', () => {
  const { of } = make([FACE, layer('shade', [60, 80, 80, 40], '#808080', { clipping: true, blendMode: 'multiply' })]);
  const { width, height } = of('face');
  assert.deepEqual([width, height], [68, 68]);
  assert.deepEqual(colorAt(of('face'), 100, 50), [255, 221, 221, 255]);
  assert.deepEqual(colorAt(of('face'), 100, 90), [128, 111, 111, 255]);
});

test('One layer for both eyes becomes two pictures', () => {
  const eyes = createCanvas(60, 10), c = eyes.getContext('2d');
  c.fillRect(0, 0, 20, 10);
  c.fillRect(38, 0, 20, 10);
  const { of } = make([FACE, { name: 'eyewhite', left: 71, top: 60, canvas: eyes }]);
  assert.deepEqual([of('whiteR').x, of('whiteR').width], [67, 28]);
  assert.deepEqual([of('whiteL').x, of('whiteL').width], [105, 28]);
});

test('A mouth that is only painted open or closed is lent to the other shapes', () => {
  const open = make([FACE, layer('口中', [95, 85, 10, 6]), layer('上唇', [93, 83, 14, 3])]);
  assert.deepEqual(open.borrowed, { smile: 'cavity', round: 'cavity' });
  assert.deepEqual([open.of('smile').width, open.of('cavity').width], [22, 18]);
  const closed = make([FACE, layer('mouth', [93, 83, 14, 3])]);
  assert.deepEqual(closed.borrowed, { cavity: 'smile', round: 'smile' });
  assert.deepEqual(make([FACE]).borrowed, {});
});

test('What the template has exported comes back as it is, without anything lent or put on each other', () => {
  const made = make([layer('smile · 口', [93, 83, 14, 3], '#f00', { opacity: 0.5 }), layer('smile · 口', [90, 80, 10, 10], '#0f0', { hidden: true })]);
  assert.equal(made.isCertain, true);
  assert.deepEqual(made.borrowed, {});
  assert.equal(made.layerOrder, undefined);
  assert.deepEqual(made.updates.map(({ id, width }) => [id, width]), [['smile', 18]]);
  assert.deepEqual(colorAt(made.of('smile'), 95, 85), [0, 255, 0, 255]);
});

test('The parts keep the order that they have in the file', () => {
  const body = layer('body', [60, 110, 80, 80]), skirt = layer('skirt', [60, 180, 80, 50]);
  const usual = make([skirt, body, FACE, layer('横髪_l', [120, 40, 10, 60]), layer('bangs', [60, 30, 80, 30])]);
  assert.equal(usual.layerOrder, undefined);
  const { layerOrder } = make([body, skirt, FACE, layer('bangs', [60, 30, 80, 30]), layer('横髪_l', [120, 40, 10, 60])]);
  const at = (id) => layerOrder.indexOf(id);
  assert.ok(at('body') < at('skirt') && at('skirt') < at('face') && at('bangs') < at('sideL'));
  // Eyes and mouth stay with the face, and hands with their arms.
  assert.ok(at('face') < at('nose') && at('smile') < at('bangs'));
  assert.ok(at('handR') < at('armR') && at('armR') - at('foreR') <= 2 + 2 * SIGNS.length);
  assert.equal(new Set(layerOrder).size, template.parts.filter(({ mask }) => !mask).length);
});

test('Layers that are left out are named, and a choice brings them back', () => {
  const sword = [FACE, layer('weapon', [20, 20, 20, 200])];
  assert.deepEqual(make(sword).unmatched, ['weapon']);
  const { of, unmatched } = make(sword, new Map([[1, { part: 'hand', side: 'R' }]]));
  assert.deepEqual(unmatched, []);
  assert.equal(of('handR').height, 208);
});

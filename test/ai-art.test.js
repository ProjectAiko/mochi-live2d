import test from 'node:test';
import assert from 'node:assert/strict';
import { createCanvas } from '@napi-rs/canvas';
import { frameFor, keepPivot, orderFor, picturesFrom, sheetOf } from '../src/ai-art.js';
import { earlierWithout, withEarlier, withPictures } from '../src/ai-records.js';

const DOC = { w: 600, h: 800 };
function layer(id, x, y, width, height, color = '#c33') {
  const canvas = createCanvas(width, height), c = canvas.getContext('2d');
  c.fillStyle = color;
  c.fillRect(4, 4, width - 8, height - 8);
  return { part: { id, x, y, width, height }, canvas };
}
const texturesOf = (layers) => Object.fromEntries(layers.map(({ part, canvas }) => [part.id, canvas]));
const partsOf = (layers) => layers.map(({ part }) => part);
const pixel = (canvas, x, y) => [...canvas.getContext('2d').getImageData(x, y, 1, 1).data];

test('A layer fills most of a sheet of its shape', () => {
  for (const [width, height, name] of [[200, 210, 'square'], [500, 300, 'landscape'], [200, 600, 'portrait']]) {
    const frame = frameFor([{ x: 50, y: 60, width, height }]);
    assert.ok(frame.name.startsWith(name));
    assert.ok(frame.left > 0 && frame.top > 0);
    assert.ok(Math.max(width * frame.scale / frame.width, height * frame.scale / frame.height) >= 0.79);
  }
});

test('What comes back unchanged is where it was, also from a larger picture', () => {
  const layers = [layer('skirt', 130, 300, 300, 180)], frame = frameFor(partsOf(layers)), sheet = sheetOf(frame, partsOf(layers), texturesOf(layers), createCanvas);
  const large = createCanvas(Math.round(frame.width * 1.2), Math.round(frame.height * 1.2));
  large.getContext('2d').drawImage(sheet, 0, 0, large.width, large.height);
  for (const drawn of [sheet, large]) {
    const { skirt } = picturesFrom(drawn, frame, partsOf(layers), DOC, createCanvas);
    for (const [key, value] of Object.entries(layers[0].part)) if (key !== 'id') assert.ok(Math.abs(skirt[key] - value) <= 2, `${key} ${skirt[key]} ${value}`);
    assert.ok(pixel(skirt.canvas, 150, 90)[0] > 190);
    assert.ok(skirt.url.startsWith('data:image/png;base64,'));
  }
});

test('Both sides are drawn together and cut apart between them', () => {
  const layers = [layer('irisR', 200, 200, 40, 44, '#22c'), layer('irisL', 300, 200, 40, 44, '#2c2')],
    frame = frameFor(partsOf(layers)), sheet = sheetOf(frame, partsOf(layers), texturesOf(layers), createCanvas),
    { irisR, irisL } = picturesFrom(sheet, frame, partsOf(layers), DOC, createCanvas);
  assert.ok(irisR.x + irisR.width <= 270 && irisL.x >= 270);
  assert.ok(pixel(irisR.canvas, 20, 20)[2] > 190);
  assert.ok(pixel(irisL.canvas, 20, 20)[1] > 190);
});

test('A veil is nothing, a painted background and an empty picture are refused', () => {
  const layers = [layer('skirt', 130, 300, 300, 180)], parts = partsOf(layers), frame = frameFor(parts), sheet = sheetOf(frame, parts, texturesOf(layers), createCanvas), c = sheet.getContext('2d');
  c.globalCompositeOperation = 'destination-over';
  c.fillStyle = 'rgb(0 0 0 / 6%)';
  c.fillRect(0, 0, frame.width, frame.height);
  const { skirt } = picturesFrom(sheet, frame, parts, DOC, createCanvas);
  assert.ok(Math.abs(skirt.width - 300) <= 2);
  c.fillStyle = '#fff';
  c.fillRect(0, 0, frame.width, frame.height);
  assert.throws(() => picturesFrom(sheet, frame, parts, DOC, createCanvas), /ai\.error\.background/);
  assert.throws(() => picturesFrom(createCanvas(frame.width, frame.height), frame, parts, DOC, createCanvas), /ai\.error\.empty/);
});

test('A picture of another shape is refused, and a few pixels do not matter', () => {
  const layers = [layer('skirt', 130, 300, 300, 180)], parts = partsOf(layers), frame = frameFor(parts), sheet = sheetOf(frame, parts, texturesOf(layers), createCanvas);
  const resized = (width, height) => {
    const canvas = createCanvas(width, height);
    canvas.getContext('2d').drawImage(sheet, 0, 0, width, height);
    return canvas;
  };
  assert.throws(() => picturesFrom(resized(1024, 1024), frame, parts, DOC, createCanvas), /ai\.error\.shape/);
  const { skirt } = picturesFrom(resized(frame.width - 8, frame.height), frame, parts, DOC, createCanvas);
  assert.ok(Math.abs(skirt.width - 300) <= 2);
});

test('A picture at the edge ends where the canvas does', () => {
  const layers = [layer('tail', 0, 700, 200, 100)], parts = partsOf(layers), frame = frameFor(parts), sheet = createCanvas(frame.width, frame.height), c = sheet.getContext('2d');
  c.fillRect(20, 20, frame.width - 40, frame.height - 40);
  const { tail } = picturesFrom(sheet, frame, parts, DOC, createCanvas);
  assert.ok(tail.x >= 0 && tail.y + tail.height <= DOC.h);
});

test('A layer keeps turning around the same place', () => {
  const before = { x: 100, y: 100, width: 200, height: 100 }, after = { x: 80, y: 100, width: 250, height: 200 };
  const next = keepPivot({ x: 3, rotation: 20, pivotX: 0.5, pivotY: 1 }, before, after);
  assert.deepEqual(next, { x: 3, rotation: 20, pivotX: 0.48, pivotY: 0.5 });
  assert.equal(keepPivot(undefined, before, after), undefined);
});

test('The words of the user are in the order, which asks for one layer on a transparent background', () => {
  const text = orderFor({ frame: frameFor([{ x: 0, y: 0, width: 10, height: 10 }]), name: 'Iris', count: 2, wish: 'green eyes' });
  assert.match(text, /"Iris" alone, the one of both sides/);
  assert.match(text, /\ngreen eyes\n/);
  assert.match(text, /1024 x 1024/);
  assert.match(text, /^Edit attached image 1/);
});

test('The first picture of a layer comes back, however often it was drawn again', () => {
  const at = (url) => ({ x: 1, y: 2, width: 3, height: 4, url }), put = (record, { removed = [], ...patch }) => ({
    ...record, ...patch,
    partOverrides: Object.fromEntries(Object.entries({ ...record.partOverrides, ...patch.partOverrides }).filter(([id]) => !removed.includes(id))),
  });
  const first = { partOverrides: { skirt: at('a'), face: at('f') } };
  const second = put(first, withPictures(first, { skirt: { ...at('b'), canvas: {} } })), third = put(second, withPictures(second, { skirt: at('c') }));
  assert.deepEqual(third.partOverrides, { skirt: at('c'), face: at('f') });
  assert.deepEqual(put(third, withEarlier(third, ['skirt', 'face'])), { ...first, earlier: {} });
  assert.deepEqual(earlierWithout(third, ['skirt']), {});

  const copy = { isAiko: true }, drawn = put(copy, withPictures(copy, { skirt: at('b') }));
  assert.deepEqual(drawn.earlier, { skirt: null });
  assert.deepEqual(put(drawn, withEarlier(drawn, ['skirt'])).partOverrides, {}, 'the built-in picture shows again');
});

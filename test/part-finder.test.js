import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { findParts, idsOf } from '../src/part-finder.js';
import { gridOf } from '../src/psd-layers.js';

const { w, h, splitX, parts } = JSON.parse(readFileSync('dist/mochi.model.json', 'utf8')), doc = { w, h, splitX, parts };
const psd = { width: 200, height: 300 };

// A layer whose painted rectangles are [left, top, width, height].
function layer(name, rects, more = {}) {
  const { size, across, down } = gridOf(psd), columns = new Float32Array(psd.width), cells = new Float32Array(across * down);
  let ink = 0;
  for (const [left, top, width, height] of rects)
    for (let y = top; y < top + height; y++)
      for (let x = left; x < left + width; x++) {
        ink++;
        columns[x]++;
        cells[Math.floor(y / size) * across + Math.floor(x / size)]++;
      }
  const box = ink ? {
    left: Math.min(...rects.map((r) => r[0])), top: Math.min(...rects.map((r) => r[1])),
    right: Math.max(...rects.map((r) => r[0] + r[2])), bottom: Math.max(...rects.map((r) => r[1] + r[3])),
  } : null;
  return { name, groups: [], hidden: false, opacity: 1, clip: null, blendMode: 'normal', ink, columns, cells, box, ...more };
}
const FACE = layer('face', [[70, 40, 60, 60]]), BODY = layer('topwear', [[60, 110, 80, 80]]);
const find = (layers, choices) => findParts(layers, psd, doc, choices);
const idsIn = (layers, choices) => find(layers, choices).map((entry) => idsOf(entry).join('+') || null);

test('Exact names of the template are certain, and a layer with an ID needs no other clue', () => {
  const found = find([layer('back · whatever', [[0, 0, 9, 9]]), layer('後ろ髪', [[0, 0, 9, 9]]), layer('ArmL', [[0, 0, 9, 9]])]);
  assert.deepEqual(found.map(({ by, isSure }) => [by, isSure]), [['id', true], ['label', true], ['label', true]]);
  assert.deepEqual(found.map(idsOf), [['back'], ['back'], ['armL']]);
});

test('A layer that shows both sides is split where there is least of it', () => {
  const [, eyes] = find([FACE, layer('eyewhite', [[80, 60, 12, 8], [104, 60, 14, 8]])]);
  assert.deepEqual(idsOf(eyes), ['whiteR', 'whiteL']);
  assert.ok(eyes.split >= 92 && eyes.split <= 104);
});

test('A layer of the face lies on the side where it is painted, whatever its name says', () => {
  assert.deepEqual(idsIn([FACE, layer('左まつげ', [[80, 60, 12, 8]]), layer('白目', [[110, 60, 12, 8]])]), ['face', 'upperR', 'whiteL']);
});

test('Names that mean the sides of the viewer are turned around in the whole file', () => {
  const eyes = [layer('brow_l', [[78, 50, 12, 4]]), layer('brow_r', [[110, 50, 12, 4]])];
  // The arms cross, so that only the names can tell them apart.
  const arms = [layer('arm_l', [[60, 120, 70, 9]]), layer('arm_r', [[70, 130, 70, 9]])];
  assert.deepEqual(idsIn([BODY, FACE, ...eyes, ...arms]), ['body', 'face', 'browR', 'browL', 'armR', 'armL']);
  const [r, l] = eyes, right = [{ ...r, name: 'brow_r' }, { ...l, name: 'brow_l' }];
  assert.deepEqual(idsIn([BODY, FACE, ...right, ...arms]), ['body', 'face', 'browR', 'browL', 'armL', 'armR']);
});

test('Hair of no kind is in front or behind, as it lies before or after the face', () => {
  const hair = layer('hair', [[60, 20, 80, 60]]), found = find([hair, FACE, hair]);
  assert.deepEqual(found.map(({ part }) => part), ['back', 'face', 'bangs']);
  assert.deepEqual(found.map(({ isSure }) => isSure), [false, true, false]);
});

test('A hand belongs to its arm if the arm has no layer, and low feet are shoes', () => {
  const hand = layer('left hand', [[150, 180, 10, 10]]), arm = layer('left arm', [[140, 110, 12, 70]]);
  assert.deepEqual(idsIn([BODY, FACE, hand]).at(-1), 'armL');
  assert.deepEqual(idsIn([BODY, FACE, arm, hand]).slice(-2), ['armL', 'handL']);
  const leg = layer('左足', [[104, 190, 20, 105]]), foot = layer('右足', [[76, 275, 20, 20]]);
  assert.deepEqual(idsIn([BODY, FACE, leg, foot]).slice(-2), ['thighL', 'shoeR']);
});

test('What hangs behind the legs or the neck does not come to lie in front of them', () => {
  const skirt = [[60, 180, 80, 50]], legs = layer('legs', [[80, 190, 40, 100]]), neck = layer('neck', [[90, 95, 20, 30]]);
  assert.deepEqual(idsIn([layer('skirt_b', skirt), legs, layer('skirt_f', skirt), FACE]), ['tail', 'thighR+thighL', 'skirt', 'face']);
  assert.deepEqual(idsIn([layer('collar back', [[80, 100, 40, 20]]), neck, BODY, FACE]), ['neck', 'neck', 'body', 'face']);
  // The bow of a sash lies on the skirt, which hides the rest of the body.
  assert.deepEqual(idsIn([BODY, layer('skirt', skirt), layer('body ribbon', [[90, 185, 20, 30]]), FACE]), ['body', 'skirt', 'belt', 'face']);
  // With nothing of it in front, it stays what it is.
  assert.deepEqual(idsIn([layer('skirt', skirt), legs, FACE]), ['skirt', 'thighR+thighL', 'face']);
});

test('A clipped layer without a clear name goes with what it is clipped to', () => {
  const found = find([FACE, layer('shade 3', [[70, 40, 60, 60]], { clip: [0] }), layer('iris', [[80, 60, 8, 8]], { clip: [0] })]);
  assert.deepEqual(found.map(({ part, by }) => [part, by]), [['face', 'label'], ['face', 'clip'], ['iris', 'label']]);
});

test('A layer with a name that says nothing goes with what lies below it, or else above it', () => {
  const found = find([layer('Layer 1', [[60, 110, 80, 80]]), FACE, BODY, layer('Layer 2', [[90, 120, 20, 20]]),
    layer('Layer 3', [[0, 0, 5, 5]])]);
  assert.deepEqual(found.map(({ part, by, isSure }) => [part, by, isSure]), [
    ['body', 'place', false], ['face', 'label', true], ['body', 'name', true], ['body', 'place', false], [null, null, false],
  ]);
});

test('Backgrounds and tools are left out', () => {
  assert.deepEqual(idsIn([layer('Layer 1', [[0, 0, 200, 300]]), FACE, layer('weapon', [[70, 40, 60, 60]])]), [null, 'face', null]);
});

test('Hidden layers only serve where the template hides its own', () => {
  const hidden = { hidden: true }, found = find([FACE, layer('前髪 旧', [[70, 40, 60, 20]], hidden), layer('口中', [[95, 85, 10, 6]], hidden)]);
  assert.deepEqual(found.map(({ part, by }) => [part, by]), [['face', 'label'], [null, 'hidden'], ['cavity', 'name']]);
});

test('Of several pictures for the same place only one is taken', () => {
  const mouth = [[92, 85, 16, 6]];
  const found = find([FACE, layer('mouth_closed', mouth), layer('mouth_01', mouth), layer('mouth_02', mouth), layer('mouth_open', mouth)]);
  assert.deepEqual(found.map(({ part, by }) => [part, by]), [
    ['face', 'label'], ['smile', 'label'], [null, 'spare'], [null, 'spare'], ['cavity', 'name'],
  ]);
});

test('What somebody chose is kept, and what depends on it follows', () => {
  const layers = [layer('x1', [[70, 40, 60, 60]]), layer('x2', [[75, 60, 10, 8], [115, 60, 10, 8]]), layer('x3', [[78, 62, 4, 4]])];
  const found = find(layers, new Map([[0, { part: 'face' }], [1, { part: 'white', side: 'both' }]]));
  assert.deepEqual(found.map(({ by }) => by), ['you', 'you', 'place']);
  assert.deepEqual(found.map(idsOf), [['face'], ['whiteR', 'whiteL'], ['whiteR']]);
  assert.deepEqual(idsIn(layers, new Map([[0, { part: 'face' }], [1, { part: null }]])), ['face', null, 'face']);
});

test('A layer with nothing painted on it finds no part', () => {
  assert.deepEqual(find([layer('face', [])]).map(({ part, by }) => [part, by]), [[null, 'empty']]);
});

test('Hundreds of layers without a name are placed at once', () => {
  const layers = Array.from({ length: 300 }, (_, i) => layer(i % 2 ? 'body' : 'Layer', [[(i % 20) * 10, Math.floor(i / 20) * 20, 9, 19]]));
  const start = performance.now();
  find(layers);
  assert.ok(performance.now() - start < 2000);
});

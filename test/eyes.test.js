import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createCanvas, loadImage } from '@napi-rs/canvas';
import { Dynamics, neutral } from '../src/motion.js';
import { createRenderer } from '../src/render.js';

const doc = JSON.parse(readFileSync('dist/mochi.model.json', 'utf8'));
const textures = Object.fromEntries(await Promise.all(
  doc.parts.map(async ({ id, url }) => [id, await loadImage(Buffer.from(url.split(',')[1], 'base64'))]),
));
const render = createRenderer(doc, textures, createCanvas),
  canvas = createCanvas(doc.w, doc.h), ctx = canvas.getContext('2d'), still = new Dynamics().positions();
// The middle of each iris
const MIDDLE = { R: 817, L: 931 }, ROWS = 75, FROM = 375;
const layer = (id) => {
  const { width, height } = textures[id], c = createCanvas(width, height).getContext('2d');
  c.drawImage(textures[id], 0, 0);
  return c.getImageData(0, 0, width, height);
};
const column = (side, pose, layers) => {
  ctx.clearRect(0, 0, doc.w, doc.h);
  render(ctx, { ...neutral, ...pose }, still, layers);
  const { data } = ctx.getImageData(MIDDLE[side], FROM, 1, ROWS);
  return Array.from({ length: ROWS }, (_, y) => [...data.slice(y * 4, y * 4 + 3)]);
};
/** How many rows of the white lie between the upper lashes and the iris. */
function gapAbove(side, pose) {
  const seen = column(side, pose, {}),
    bare = column(side, pose, { ['iris' + side]: { visible: false }, ['glint' + side]: { visible: false } }),
    lashes = bare.findIndex((at) => Math.max(...at) < 130),
    white = bare.findIndex((at, y) => y > lashes && Math.min(...at) > 150),
    iris = seen.findIndex((at, y) => at.some((value, i) => Math.abs(value - bare[y][i]) > 60));
  assert.ok(lashes >= 0 && white > lashes && iris > 0, `${side}: ${lashes}, ${white}, ${iris}`);
  return iris - white;
}

test('An iris is a whole oval, also where the lids lie on it', () => {
  for (const side of ['R', 'L']) {
    const { width, height, data } = layer('iris' + side), wide = [];
    for (let y = 0; y < height; y++) {
      let n = 0;
      for (let x = 0; x < width; x++) n += data[(y * width + x) * 4 + 3] / 255;
      if (n > 1) wide.push(n);
    }
    const most = Math.max(...wide);
    assert.ok(wide.length > most * 1.2, `${side}: ${wide.length} rows, ${most} wide`);
    // A lid had left an edge of half the width.
    for (const end of [wide[0], wide.at(-1)]) assert.ok(end < most * 0.35, `${side}: ends ${end} wide`);
    for (let i = 1; i < wide.length; i++)
      assert.ok(Math.abs(wide[i] - wide[i - 1]) < most * 0.25, `${side}: a step in row ${i}`);
  }
});

test('Nothing of the white is above an iris that looks down', () => {
  for (const side of ['R', 'L'])
    for (const gazeY of [-0.5, -1]) {
      const gap = gapAbove(side, { gazeY });
      assert.ok(gap <= 1, `${side} at ${gazeY}: ${gap} rows`);
    }
});

test('Nothing of the white is above an iris that looks up with the eyes wide open', () => {
  for (const side of ['R', 'L'])
    for (const eyeWide of [0.5, 1]) {
      const gap = gapAbove(side, { gazeY: 1, eyeWide });
      assert.ok(gap <= 1, `${side} at ${eyeWide}: ${gap} rows`);
    }
});

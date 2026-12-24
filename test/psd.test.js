import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createCanvas, loadImage } from '@napi-rs/canvas';
import { readPsd, writePsd, initializeCanvas } from 'ag-psd';
import { exportPsdBuffer, importPsdLayers } from '../src/psd.js';

const makeCanvas = (w, h) => createCanvas(w, h);

test('PSD export and import round-trip preserves all 62 layers and offsets', async () => {
  const doc = JSON.parse(readFileSync('dist/mochi.model.json', 'utf8'));
  const textures = {};
  await Promise.all(
    doc.parts.map(async (p) => {
      textures[p.id] = await loadImage(p.url);
    }),
  );
  const flowerOrigX = doc.parts.find((p) => p.id === 'flower').x;
  // Solo then Show All gives every part an explicit visibility patch.
  const layers = Object.fromEntries(doc.parts.map(({ id }) => [
    id, { x: 0, y: 0, visible: true },
  ]));
  layers.flower = { x: 18, y: -12, visible: true };
  const buf = exportPsdBuffer(doc, textures, layers, makeCanvas);
  const psd = readPsd(buf, { useImageData: true });
  assert.equal(psd.children.length, 62);
  for (const part of doc.parts) {
    const layer = psd.children.find((p) => p.name === part.id + ' · ' + part.label);
    assert.ok(layer?.imageData.data.length, part.id);
    assert.equal(layer.hidden, part.hidden, part.id);
    assert.equal(layer.clipping, !!part.mask, part.id);
    assert.equal(layer.left, part.x + layers[part.id].x);
    assert.equal(layer.top, part.y + layers[part.id].y);
  }
  assert.ok(buf.byteLength > 100000);

  const { updates, unmatched } = importPsdLayers(buf, doc, makeCanvas);
  assert.equal(unmatched.length, 0);
  assert.equal(updates.length, doc.parts.length);
  const flower = updates.find((u) => u.id === 'flower');
  assert.ok(flower);
  assert.equal(flower.x, flowerOrigX + 18);
});

test('PSD import auto-splits a single symmetric GIMP/Photoshop layer at splitX', () => {
  const doc = JSON.parse(readFileSync('dist/mochi.model.json', 'utf8'));
  initializeCanvas(makeCanvas);
  const layerCanvas = makeCanvas(doc.w, doc.h);
  const ctx = layerCanvas.getContext('2d');
  ctx.fillStyle = '#ff6b9d';
  ctx.fillRect(760, 240, 40, 40); // Right side (x < 875)
  ctx.fillStyle = '#38bdf8';
  ctx.fillRect(960, 240, 40, 40); // Left side (x >= 875)

  const buf = writePsd({
    width: doc.w,
    height: doc.h,
    children: [
      {
        name: '獸耳',
        left: 0,
        top: 0,
        canvas: layerCanvas,
      },
    ],
  });

  const { updates, unmatched } = importPsdLayers(buf, doc, makeCanvas);
  assert.equal(unmatched.length, 0);
  assert.equal(updates.length, 2);
  const earR = updates.find((u) => u.id === 'earR');
  const earL = updates.find((u) => u.id === 'earL');
  assert.ok(earR && earL);
  assert.ok(earR.x < 875 && earR.x + earR.width <= 875);
  assert.ok(earL.x >= 875);
});

test('All four PSD languages preserve IDs and can be read into a Japanese project', () => {
  const model = JSON.parse(readFileSync('dist/mochi.model.json', 'utf8'));
  const doc = {
    w: 24, h: 24, splitX: 12,
    parts: model.parts.map(({ id, label, mask, hidden }) =>
      ({ id, label, mask, hidden, x: 1, y: 1, width: 8, height: 8 })),
  };
  const tile = createCanvas(8, 8);
  tile.getContext('2d').fillRect(0, 0, 8, 8);
  const textures = Object.fromEntries(doc.parts.map(({ id }) => [id, tile]));
  for (const [lang, back, right] of [
    ['ja', '後ろ髪', '右獣耳・角'], ['en', 'Back Hair', 'Right Animal Ear or Horn'],
    ['zh-TW', '後髮', '右獸耳或角'], ['zh-CN', '后发', '右兽耳或角'],
  ]) {
    const buf = exportPsdBuffer(doc, textures, {}, makeCanvas, lang);
    const names = readPsd(buf, { useImageData: true }).children.map((p) => p.name);
    assert.ok(names.includes('back · ' + back));
    assert.ok(names.includes('earR · ' + right));
    assert.deepEqual(names.map((name) => name.split(' · ')[0]).sort(), Object.keys(textures).sort());
    const { updates, unmatched } = importPsdLayers(buf, doc, makeCanvas);
    assert.equal(updates.length, 62);
    assert.deepEqual(unmatched, []);
  }
});

test('Build PSD has Japanese labels and legacy label-only PSDs still load', () => {
  const doc = JSON.parse(readFileSync('dist/mochi.model.json', 'utf8'));
  const built = readPsd(readFileSync('dist/Mochi.psd'), {
    skipLayerImageData: true, skipCompositeImageData: true, skipThumbnail: true,
  });
  assert.equal(built.children.length, 62);
  for (const part of doc.parts)
    assert.ok(built.children.some((layer) => layer.name === part.id + ' · ' + part.label));
  initializeCanvas(makeCanvas);
  const canvas = createCanvas(10, 10);
  canvas.getContext('2d').fillRect(0, 0, 10, 10);
  const file = writePsd({
    width: 24, height: 24,
    children: [{ name: '後髮', canvas }, { name: 'flower · 後髮', canvas }],
  });
  const { updates } = importPsdLayers(file, { ...doc, w: 24, h: 24 }, makeCanvas);
  assert.deepEqual(updates.map((p) => p.id).sort(), ['back', 'flower']);
});

test('PSD keeps orphaned mask children editable, hidden and unclipped', () => {
  const doc = JSON.parse(readFileSync('dist/mochi.model.json', 'utf8'));
  const tile = makeCanvas(8, 8);
  tile.getContext('2d').fillRect(0, 0, 8, 8);
  const textures = {};
  for (const p of doc.parts) {
    p.missing = !['face', 'irisR', 'glintR', 'tongue', 'teeth'].includes(p.id);
    if (!p.missing) textures[p.id] = tile;
  }
  const psd = readPsd(exportPsdBuffer(doc, textures, {}, makeCanvas), { useImageData: true });
  assert.equal(psd.children.length, 5);
  for (const layer of psd.children) {
    if (layer.name.startsWith('face ')) continue;
    assert.equal(layer.clipping, false, layer.name);
    assert.equal(layer.hidden, true, layer.name);
    assert.ok(layer.imageData.data.some((v) => v > 0));
  }
  doc.parts.find((p) => p.id === 'whiteR').missing = false;
  textures.whiteR = tile;
  const repaired = readPsd(exportPsdBuffer(doc, textures, {}, makeCanvas), { useImageData: true });
  const iris = repaired.children.find((p) => p.name.startsWith('irisR '));
  assert.equal(iris.clipping, true);
  assert.equal(iris.hidden, false);
});

test('A PSD of another shape is centred by height without stretching and reported', () => {
  initializeCanvas(makeCanvas);
  const doc = { w: 1750, h: 2336, splitX: 875, parts: [{ id: 'nose', label: '鼻' }] };
  const place = (width, height, size = 100) => {
    const square = makeCanvas(size, size);
    square.getContext('2d').fillRect(0, 0, size, size);
    const file = writePsd({
      width, height,
      children: [{ name: 'nose', left: (width - size) / 2, top: (height - size) / 2, canvas: square }],
    });
    const { updates, mismatch } = importPsdLayers(file, doc, makeCanvas);
    return { ...updates[0], mismatch };
  };
  for (const [width, height] of [[2048, 2048], [2480, 3508], [3000, 2000], [1024, 1536]]) {
    const { x, y, mismatch, ...part } = place(width, height);
    const shape = `${width} × ${height}`;
    // Imported parts keep a four pixel margin on every side.
    const side = (100 * doc.h) / height + 8;
    assert.ok(Math.abs(part.width - side) <= 2, `${shape}: ${part.width} wide`);
    assert.ok(Math.abs(part.height - side) <= 2, `${shape}: ${part.height} high`);
    assert.ok(Math.abs(x + part.width / 2 - doc.w / 2) <= 1, shape);
    assert.ok(Math.abs(y + part.height / 2 - doc.h / 2) <= 1, shape);
    assert.deepEqual(mismatch, { width, height });
  }
  // Pixels outside a narrow PSD canvas must not show up beside it.
  const cropped = place(500, 1000, 3000);
  assert.equal(cropped.height, doc.h);
  assert.ok(Math.abs(cropped.width - (doc.h / 2 + 8)) <= 2, `${cropped.width} wide`);
});

test('A PSD of the same shape keeps filling the canvas at any size', () => {
  initializeCanvas(makeCanvas);
  const doc = { w: 1750, h: 2336, splitX: 875, parts: [{ id: 'nose', label: '鼻' }] };
  // 3:4 and the two extra columns of some source art are the same shape rounded.
  for (const [width, height] of [[1750, 2336], [875, 1168], [1752, 2336], [768, 1024]]) {
    const sheet = makeCanvas(width, height);
    sheet.getContext('2d').fillRect(0, 0, width, height);
    const file = writePsd({ width, height, children: [{ name: 'nose', canvas: sheet }] });
    const { updates: [part], mismatch } = importPsdLayers(file, doc, makeCanvas);
    assert.deepEqual([part.x, part.y, part.width, part.height], [0, 0, doc.w, doc.h]);
    assert.equal(mismatch, null);
  }
});

test('A narrow PSD leaves nothing of one layer behind in the next', () => {
  initializeCanvas(makeCanvas);
  const doc = {
    w: 1750, h: 2336, splitX: 875,
    parts: [{ id: 'back', label: '後ろ髪' }, { id: 'nose', label: '鼻' }, { id: 'tail', label: 'しっぽ' }],
  };
  const block = (width, height) => {
    const canvas = makeCanvas(width, height);
    canvas.getContext('2d').fillRect(0, 0, width, height);
    return canvas;
  };
  // These shapes put the edges of the fitted canvas between two pixels.
  for (const [width, height] of [[1024, 1536], [1080, 1920], [1000, 1777]]) {
    const file = writePsd({
      width, height,
      children: [
        { name: 'back', canvas: block(width, height) },
        { name: 'nose', left: width / 2, top: height / 2, canvas: block(10, 10) },
        { name: 'tail', canvas: makeCanvas(width, height) },
      ],
    });
    const { updates } = importPsdLayers(file, doc, makeCanvas);
    const nose = updates.find((p) => p.id === 'nose');
    const shape = `${width} × ${height}: ${nose.x},${nose.y} ${nose.width} × ${nose.height}`;
    assert.ok(nose.width < 30 && nose.height < 30, shape);
    assert.ok(Math.abs(nose.x - doc.w / 2) < 14, shape);
    // An empty layer must not count as artwork.
    assert.deepEqual(updates.map((p) => p.id), ['back', 'nose']);
  }
});

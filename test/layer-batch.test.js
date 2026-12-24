import test from 'node:test';
import assert from 'node:assert/strict';
import { createCanvas } from '@napi-rs/canvas';
import { createLayerBatch } from '../src/layer-batch.js';

test('Deferred tiles and ordinary layers keep their order, transforms and opacity', () => {
  const tile = createCanvas(16, 8);
  const paint = tile.getContext('2d');
  const output = () => {
    const ctx = createCanvas(48, 48).getContext('2d');
    ctx.translate(4, 3);
    ctx.scale(2, 2);
    ctx.globalAlpha = 0.8;
    return ctx;
  };
  const target = output();
  const expected = output();
  const pixels = (ctx) => ctx.getImageData(0, 0, 48, 48).data;
  const batch = createLayerBatch(target);
  function draw(ctx) {
    ctx.drawImage(tile, 0, 0, 8, 8, 2, 2, 8, 8);
    ctx.save();
    ctx.transform(1, 0, 0, 1, 4, 1);
    ctx.globalAlpha *= 0.5;
    ctx.drawImage(tile, 8, 0, 8, 8, 1, 3, 8, 8);
    ctx.restore();
    ctx.save();
    ctx.translate(16, 16);
    ctx.rotate(Math.PI);
    ctx.scale(0.5, 0.5);
    ctx.drawImage(tile, 0, 0);
    ctx.restore();
    ctx.save();
    ctx.resetTransform();
    ctx.drawImage(tile, 0, 0, 8, 8, 1, 37, 8, 8);
    ctx.restore();
  }
  paint.fillStyle = 'red';
  paint.fillRect(0, 0, 8, 8);
  draw(batch);
  assert.ok(!pixels(target).some(Boolean));
  // The second tile becomes available before the final composite.
  paint.fillStyle = 'blue';
  paint.fillRect(8, 0, 8, 8);
  draw(expected);
  batch.flush();
  assert.deepEqual(pixels(target), pixels(expected));
  assert.deepEqual(target.getTransform(), expected.getTransform());
  assert.equal(target.globalAlpha, expected.globalAlpha);
  batch.flush();
  assert.deepEqual(pixels(target), pixels(expected));
});

test('A failed composite restores the destination for the next frame', () => {
  const ctx = createCanvas(16, 16).getContext('2d');
  const batch = createLayerBatch(ctx);
  batch.save();
  batch.translate(3, 4);
  batch.globalAlpha = 0.3;
  batch.drawImage(null, 0, 0);
  batch.restore();
  assert.throws(() => batch.flush());
  assert.equal(ctx.globalAlpha, 1);
  assert.equal(ctx.getTransform().e, 0);
  assert.doesNotThrow(() => batch.flush());
});

import test from 'node:test';
import assert from 'node:assert/strict';
import { createCanvas } from '@napi-rs/canvas';
import { drawPicture } from '../src/layer-picture.js';
import { layerMatrix, point } from '../src/skeleton.js';

const part = { x: 120, y: 80, width: 60, height: 200 };
// Where a context would show the corners of a picture that is 60 pixels wide and 200 pixels high.
function cornersOf(patch, ...begin) {
  const c = createCanvas(1, 1).getContext('2d'),
    corners = [];
  c.drawImage = (picture, x, y) => {
    const { a, b, c: skew, d, e, f } = c.getTransform();
    for (const [right, down] of [[0, 0], [60, 0], [0, 200], [60, 200]])
      corners.push(point([a, b, skew, d, e, f], x + right, y + down));
  };
  drawPicture(c, null, part, patch, ...begin);
  return corners;
}

test('A picture is drawn where the settings of its layer put its places', () => {
  const patches = [
    undefined, {}, { x: 12, y: -30 }, { rotation: 90 }, { scale: 0.5 }, { rotation: -33, scale: 1.4, x: -8 },
    { rotation: 120, scale: 2, x: 5, y: 40, pivotX: 0, pivotY: 1 },
  ];
  for (const patch of patches)
    for (const [left, top] of [[part.x, part.y], [100, 60]]) {
      const placed = layerMatrix(part, patch),
        wanted = [[0, 0], [60, 0], [0, 200], [60, 200]].map(([right, down]) => point(placed, left + right, top + down)),
        shown = left === part.x ? cornersOf(patch) : cornersOf(patch, left, top);
      for (const [i, [x, y]] of shown.entries())
        assert.ok(Math.hypot(x - wanted[i][0], y - wanted[i][1]) < 1e-3, `${JSON.stringify(patch)}: ${[x, y]}, not ${wanted[i]}`);
    }
});

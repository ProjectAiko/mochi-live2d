import { createCanvas, loadImage } from '@napi-rs/canvas';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { neutral, Dynamics } from '../src/motion.js';
import { createRenderer } from '../src/render.js';

test('Neck has continuous coverage through the collar and ink at both sides of the throat', async () => {
  const doc = JSON.parse(readFileSync('dist/mochi.model.json', 'utf8'));
  const ids = ['face', 'body', 'neck'];
  const layers = Object.fromEntries(
    doc.parts.map(({ id }) => [id, { visible: ids.includes(id), x: 0, y: 0 }]),
  );
  const tex = Object.fromEntries(
    await Promise.all(
      doc.parts.map(async (p) => [p.id, await loadImage(p.url)]),
    ),
  );
  tex.chin = await loadImage(doc.chin);
  const render = createRenderer(doc, tex, createCanvas);
  const still = new Dynamics().positions();
  const c = createCanvas(260, 190).getContext('2d');
  c.translate(-745, -420);
  let checked = 0;
  for (const pitch of [-30, 0, 10, 15, 20, 25, 30])
    for (const yaw of [-30, -20, -10, 0, 10, 20, 30])
      for (const roll of [-12, 0, 12]) {
        c.clearRect(745, 420, 260, 190);
        render(c, { ...neutral, yaw, pitch, roll }, still, layers);
        const { data } = c.getImageData(0, 0, 260, 190);
        let rows = 0;
        const pose = 'yaw ' + yaw + ' pitch ' + pitch + ' roll ' + roll;
        for (let y = 45; y <= 159; y++) {
          const idx = (x) => 4 * (260 * y + x);
          let l = 0,
            r = 259;
          while (l < 260 && data[idx(l) + 3] < 151) l++;
          while (r >= 0 && data[idx(r) + 3] < 151) r--;
          assert.ok(r - l >= 45, pose + ' gap at y ' + (420 + y));
          // Ignore empty spaces outside the column, above the garment.
          const cx = Math.round((l + r) / 2);
          for (let x = cx - 12; x <= cx + 12; x++)
            assert.ok(
              data[idx(x) + 3] >= 245,
              pose + ' center at ' + [745 + x, 420 + y],
            );
          if (r - l >= 95 || y > 116) continue;
          for (const [x, step] of [
            [l, 1],
            [r, -1],
          ]) {
            let ink = 255;
            for (let j = 0; j < 5; j++)
              ink = Math.min(ink, data[idx(x + j * step) + 1]);
            assert.ok(ink <= 95, pose + ' weak ink at ' + [745 + x, 420 + y]);
          }
          rows++;
        }
        assert.ok(rows > 0, pose);
        checked++;
      }
  assert.equal(checked, 147);
});

import { isSign } from '../src/hands.js';
import { partLabel, psdLayerName } from '../src/part-labels.js';
import { readFile, writeFile, mkdir, access, readdir } from 'node:fs/promises';
import { createCanvas, loadImage } from '@napi-rs/canvas';
import { writePsdBuffer } from 'ag-psd';
import { bundle, inScript, licensesOf } from './bundle.js';

const dir = 'assets/mochi',
  spec = JSON.parse(await readFile(dir + '/rig.json', 'utf8'));
const {
  canvas: [w, h],
  splitX,
  layers,
  layerOffsets = {},
  exclude,
  ...rig
} = spec;
const files = (await readdir(dir + '/source'))
  .filter((x) => x.endsWith('.png'))
  .map((x) => x.slice(0, -4));
if (files.some((x) => !exclude.includes(x) && !layers.some(([n]) => x === n)))
  throw Error('Unassigned source image');
const sheet = createCanvas(w, h),
  ctx = sheet.getContext('2d'),
  art = createCanvas(w, h),
  paint = art.getContext('2d');
const parts = [],
  children = [];
for (const [file, key, name] of layers) {
  const edited = await access(dir + '/corrections/' + file + '.png').then(
    () => true,
    () => false,
  );
  const image = await loadImage(
    dir + '/' + (edited ? 'corrections' : 'source') + '/' + file + '.png',
  );
  if (![w, w + 2].includes(image.width) || image.height !== h)
    throw Error(file + ' canvas size mismatch');
  ctx.clearRect(0, 0, w, h);
  ctx.drawImage(image, (w - image.width) / 2, 0);
  const { data } = ctx.getImageData(0, 0, w, h);
  // A picture of both sides makes two layers. They have an entry each if something else lies between them.
  const sides = key.includes('*') ? ['R', 'L'] : [file.endsWith('_LR') ? key.at(-1) : ''];
  for (const side of sides) {
    const id = key.replace('*', side),
      min = side === 'L' ? splitX : 0,
      max = side === 'R' ? splitX : w;
    let x = max,
      y = h,
      r = 0,
      b = 0;
    for (let j = 0; j < h; j++)
      for (let i = min; i < max; i++) {
        if (data[(j * w + i) * 4 + 3] < 16) continue;
        x = Math.min(x, i);
        y = Math.min(y, j);
        r = Math.max(r, i + 1);
        b = j + 1;
      }
    if (b === 0) throw Error('Empty layer ' + id);
    x = Math.max(min, x - 4);
    y = Math.max(0, y - 4);
    r = Math.min(max, r + 4);
    b = Math.min(h, b + 4);
    const width = r - x,
      height = b - y,
      tile = createCanvas(width, height),
      tileCtx = tile.getContext('2d');
    const imageData = ctx.getImageData(x, y, width, height);
    tileCtx.putImageData(imageData, 0, 0);
    // Place the intact tile once, in the same coordinates for the model and PSD.
    const [dx, dy] = layerOffsets[id] ?? [0, 0];
    x += dx;
    y += dy;
    const hidden = /^(shut|round|cavity|tongue|teeth|lip)/.test(id) || isSign(id);
    const mask = /^(iris|glint)/.test(id)
      ? 'white' + side
      : ['teeth', 'tongue'].includes(id)
        ? 'cavity'
        : null;
    const label = (side === 'L' ? '左' : side === 'R' ? '右' : '') + name;
    if (label !== partLabel(id)) throw Error('Unexpected layer label: ' + id);
    const part = {
      id,
      label,
      x,
      y,
      width,
      height,
      mask,
      hidden,
      source: file,
      edited,
    };
    parts.push({
      ...part,
      url:
        'data:image/png;base64,' +
        tile.toBuffer('image/png').toString('base64'),
    });
    children.push({
      id,
      name: psdLayerName(id),
      left: x,
      top: y,
      right: x + width,
      bottom: y + height,
      hidden,
      clipping: !!mask,
      imageData,
    });
    if (!hidden) {
      if (mask) {
        let m = parts.find((p) => p.id === mask);
        tileCtx.globalCompositeOperation = 'destination-in';
        tileCtx.drawImage(await loadImage(m.url), m.x - x, m.y - y);
      }
      paint.drawImage(tile, x, y);
    }
  }
}
const order = parts
  .filter((p) => !p.mask)
  .flatMap((p) => [p, ...parts.filter((c) => c.mask === p.id)]);
if (
  order.length !== parts.length ||
  new Set(parts.map((p) => p.id)).size !== parts.length
)
  throw Error('Invalid mask or duplicate ID');
const doc = { ...rig, w, h, parts },
  dist = 'dist/';
await mkdir(dist, { recursive: true });
await writeFile(dist + 'mochi.model.json', JSON.stringify(doc));
await writeFile(
  dist + 'Mochi.psd',
  writePsdBuffer({
    width: w,
    height: h,
    children: order.map((p) => children.find((c) => c.id === p.id)),
    imageData: paint.getImageData(0, 0, w, h),
  }),
);
// Older versions of Safari refuse a whole script if one of its patterns looks behind. Like this, only that pattern fails there,
// and just when somebody uses it. The program for Claude has one that the page never needs.
const older = { supported: { 'regexp-lookbehind-assertions': false } };
const [program, voiceProgram] = await Promise.all([
  bundle('src/app.js', older),
  bundle('src/japanese-worker.js', { loader: { '.wasm': 'binary' } }),
]);
const licenses = await licensesOf([...program.packages, ...voiceProgram.packages]);
const styles = ['theme', 'live', 'faces', 'speech', 'chat', 'ai', 'parts', 'workspaces'].map((name) => readFile(`src/${name}.css`, 'utf8'));
const css = (await Promise.all(styles)).join('');
const html = (await readFile('src/index.html', 'utf8'))
  .replace('/*STYLE*/', () => css)
  .replace('LICENSES', () => inScript(licenses))
  .replace('VOICE_PROGRAM', () => inScript(voiceProgram.text))
  .replace('/*PROGRAM*/', () => program.text)
  .replace('MODEL_DATA', () => JSON.stringify(doc));
await writeFile(dist + 'index.html', html);
console.log(
  'Mochi Live2D Project · ' + parts.length + ' layers · ' + w + ' × ' + h,
);

import { readFileSync } from 'node:fs';
import { createCanvas, loadImage } from '@napi-rs/canvas';
import { findJoints } from '../src/joints.js';

export const doc = JSON.parse(readFileSync('dist/mochi.model.json', 'utf8'));
const images = new Map(await Promise.all(doc.parts.map(async ({ id, url }) => [id, await loadImage(url)])));
export const aiko = { parts: doc.parts, textures: Object.fromEntries(images) };

/** The template as a character of another size in another place: x, y is at `left + size * x`, `top + size * y`. */
export function resized(size, left, top) {
  const at = ([x, y]) => [left + size * x, top + size * y], textures = {};
  const parts = doc.parts.map((part) => {
    const [x, y] = at([part.x, part.y]).map(Math.floor),
      [right, bottom] = at([part.x + part.width, part.y + part.height]).map(Math.ceil),
      canvas = createCanvas(right - x, bottom - y), c = canvas.getContext('2d');
    c.imageSmoothingQuality = 'high';
    c.drawImage(images.get(part.id), ...at([part.x, part.y]).map((n, i) => n - [x, y][i]), size * part.width, size * part.height);
    textures[part.id] = canvas;
    return { ...part, x, y, width: canvas.width, height: canvas.height };
  });
  return { parts, textures, at, joints: findJoints(parts.map((part) => ({ ...part, canvas: textures[part.id] }))) };
}

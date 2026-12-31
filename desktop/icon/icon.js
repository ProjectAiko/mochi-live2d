// Paints the program's icon from the character herself: node icon/icon.js
// Then: node_modules/.bin/tauri icon icon/icon.png -o src-tauri/icons
// The one for Windows is the same without the empty edge, so that she is not smaller than her neighbours there. Of what this makes, only icon.ico counts:
// node_modules/.bin/tauri icon icon/windows.png -o /tmp/icons
import { createCanvas, loadImage } from '@napi-rs/canvas';
import { readFileSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { Dynamics, neutral } from '../../src/motion.js';
import { createRenderer } from '../../src/render.js';

const HERE = import.meta.dirname;
const MODEL = resolve(HERE, '../../dist/mochi.model.json');
const SIZE = 1024, TILE = 824, ROUND = 185; // dots, as Apple's own template has them
const EDGE = 12; // dots around the tile on Windows
const VIEW = { x: 875, y: 345, width: 610 }; // dots of the picture of her that the tile shows, around its middle
const POSE = { ...neutral, yaw: 10, tilt: 3 };
const GROUND = ['#ffe3ea', '#f08ba6', '#c93f6c'];

const doc = JSON.parse(readFileSync(MODEL, 'utf8'));
const textures = Object.fromEntries(
  await Promise.all(doc.parts.map(async ({ id, url }) => [id, await loadImage(Buffer.from(url.split(',')[1], 'base64'))])),
);
const picture = createCanvas(doc.w, doc.h);
createRenderer(doc, textures, createCanvas)(picture.getContext('2d'), POSE, new Dynamics().positions(), {});

const icon = createCanvas(SIZE, SIZE), g = icon.getContext('2d'), edge = (SIZE - TILE) / 2;
const tile = () => { g.beginPath(); g.roundRect(edge, edge, TILE, TILE, ROUND); };
Object.assign(g, { shadowColor: '#0005', shadowBlur: 24, shadowOffsetY: 12, fillStyle: GROUND[1], imageSmoothingQuality: 'high' });
tile();
g.fill();
g.shadowColor = 'transparent';
g.save();
tile();
g.clip();
const ground = g.createLinearGradient(0, edge, 0, edge + TILE);
GROUND.forEach((color, i) => ground.addColorStop(i / 2, color));
g.fillStyle = ground;
g.fillRect(edge, edge, TILE, TILE);
g.fillStyle = '#fff7f2cc';
g.beginPath();
g.arc(SIZE / 2, SIZE * 0.55, TILE * 0.42, 0, Math.PI * 2);
g.fill();
const { x, y, width } = VIEW;
g.drawImage(picture, x - width / 2, y - width / 2, width, width, edge, edge, TILE, TILE);
g.restore();
writeFileSync(join(HERE, 'icon.png'), icon.toBuffer('image/png'));

const whole = TILE + 2 * EDGE, bare = createCanvas(whole, whole);
bare.getContext('2d').drawImage(icon, EDGE - edge, EDGE - edge);
writeFileSync(join(HERE, 'windows.png'), bare.toBuffer('image/png'));

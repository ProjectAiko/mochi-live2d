// What the tests of the arms have in common: the character of the build, and a stage that shows its arms and its torso.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createCanvas, loadImage } from '@napi-rs/canvas';
export { apart, offFrom } from './limbs.js';
import { isOptional } from '../src/hands.js';
import { area } from '../src/mesh.js';
import { Dynamics, neutral } from '../src/motion.js';
import { createRenderer } from '../src/render.js';
import { defaults } from '../src/skeleton.js';

export const doc = JSON.parse(readFileSync('dist/mochi.model.json', 'utf8'));
export const still = new Dynamics().positions();
export const textures = Object.fromEntries(
  await Promise.all(doc.parts.map(async (p) => [p.id, await loadImage(p.url)])),
);
export const partOf = (id) => doc.parts.find((p) => p.id === id);
export const render = createRenderer(doc, textures, createCanvas);
// Seen from an arm, side is the direction in which it is raised.
export const sides = { armR: -1, armL: 1 };
export const bodyAndArms = ['armR', 'armL', 'body'];

export function showing(ids, patches = {}) {
  return Object.fromEntries(
    doc.parts.map(({ id }) => [id, { x: 0, y: 0, visible: ids.includes(id), ...patches[id] }]),
  );
}

// An arm whose sleeve does not hang down by itself moves like one picture, which is what most tests are about.
export const stiff = { ...defaults, sleeve: 0 };

/** Shows a part of the stage with nothing but the arms and the torso. */
export function createStage([left, top, width, height]) {
  const c = createCanvas(width, height).getContext('2d');
  c.translate(-left, -top);
  return function frame(pose, layers = showing(bodyAndArms), { draw = render, motion = still, rig = stiff } = {}) {
    c.clearRect(left, top, width, height);
    const result = draw(c, { ...neutral, ...pose }, motion, layers, rig);
    const { data } = c.getImageData(0, 0, width, height);
    const start = (x, y) => ((y - top) * width + x - left) * 4;
    return { ...result, at: (x, y) => data.subarray(start(x, y), start(x, y) + 4), data };
  };
}

const ascending = (values) => [...new Set(values)].sort((a, b) => a - b);
const known = new WeakMap();
// The triangles of a mesh by the cell that they are in. They stay the same as long as the settings of a layer do.
function cellsOf({ uv, triangles }) {
  if (known.has(triangles)) return known.get(triangles);
  const lines = [0, 1].map((n) => ascending(uv.map((place) => place[n]))),
    cellOf = (place) => lines.map((all, n) => Math.max(0, all.findLastIndex((line) => line <= place[n]))).join(),
    cells = Map.groupBy(triangles, (corners) =>
      cellOf([0, 1].map((n) => corners.reduce((sum, i) => sum + uv[i][n], 0) / 3)));
  known.set(triangles, { lines, cellOf, cells });
  return known.get(triangles);
}

/** Where a deformed mesh shows a place of its picture. */
export function shown(mesh, x, y) {
  const { uv, vertices } = mesh,
    { cellOf, cells } = cellsOf(mesh);
  // A place on a line belongs to both of its sides, and one of them may be empty.
  for (const off of [1e-7, -1e-7])
    for (const [i, j, k] of cells.get(cellOf([x + off, y + off])) ?? []) {
      const all = area(uv[i], uv[j], uv[k]),
        a = area([x, y], uv[j], uv[k]) / all,
        b = area(uv[i], [x, y], uv[k]) / all,
        rest = 1 - a - b;
      if (Math.min(a, b, rest) < -1e-6) continue;
      return [0, 1].map((n) => a * vertices[i][n] + b * vertices[j][n] + rest * vertices[k][n]);
    }
  return assert.fail(`The mesh has nothing at ${x}, ${y}`);
}

// How far the sheet of an imported arm begins beside the joint of the right one.
const BESIDE = 426;
/** An imported character may hold its arms in another way, and there may be dirt around them. Its hands have no layers. */
export function withArms(line, addDirt = () => {}, { thickness = 50, height = 520 } = {}) {
  // The sheet begins beside the right joint, so that an arm is looked at on the same grid wherever the shoulders of the template
  // are: a place is only looked at every few pixels, and an elbow is found a little differently on another grid.
  const [x, y, width] = [doc.pivots.armR[0] - BESIDE, 420, 1140],
    pictures = { ...textures };
  for (const [id, side] of Object.entries(sides)) {
    const sheet = createCanvas(width, height),
      g = sheet.getContext('2d');
    Object.assign(g, { strokeStyle: '#c66', lineWidth: thickness, lineCap: 'round', lineJoin: 'round' });
    g.translate(-x, -y);
    g.beginPath();
    // from the joint outwards
    for (const [outwards, down] of line) g.lineTo(doc.pivots[id][0] + side * outwards, doc.pivots[id][1] + down);
    g.stroke();
    addDirt(g, [x, y, width, height], id);
    pictures[id] = sheet;
  }
  const parts = doc.parts.map((part) => {
    if (isOptional(part.id)) return { ...part, missing: true };
    return pictures[part.id] === textures[part.id] ? part : { ...part, x, y, width, height };
  });
  return { x, y, part: { x, y, width, height }, pictures, draw: createRenderer({ ...doc, parts }, pictures, createCanvas) };
}

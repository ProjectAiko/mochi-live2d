import { createPainter } from './mesh.js';

// Where the torso was cut off along an arm, it has no outline. This one lies behind the arm, like the outlines that Live2D
// artists put behind everything, and shows as soon as a raised arm uncovers the armpit.

const INK_WIDTH = 3;
const LUMA = [0.3, 0.59, 0.11];
const darkness = (pixel) => LUMA.reduce((sum, weight, n) => sum + weight * pixel[n], 0);

// The colour of the outlines around a line, if the torso ends there as if it was cut off. Another character may have a torso
// that ends elsewhere, or no outlines at all.
function inkAlong(line, side, { x: left, y: top }, { data, width, height }) {
  const pixel = (x, y) => {
    const i = Math.floor(x - left),
      j = Math.floor(y - top),
      start = (j * width + i) * 4;
    return i < 0 || j < 0 || i >= width || j >= height ? [0, 0, 0, 0] : data.subarray(start, start + 4);
  };
  const cuts = line.filter(([x, y]) => pixel(x - side * 4, y)[3] > 200 && pixel(x + side * 4, y)[3] < 60);
  if (cuts.length < line.length * 0.6) return null;
  const near = line
    .flatMap(([x, y]) => Array.from({ length: 11 }, (_, i) => pixel(x + i - 5, y)))
    .filter((color) => color[3] > 200)
    .sort((a, b) => darkness(a) - darkness(b));
  const darkest = near.slice(0, Math.ceil(near.length / 10)),
    ink = [0, 1, 2].map((n) => darkest.reduce((sum, color) => sum + color[n], 0) / darkest.length);
  return darkness(ink) < 110 ? ink : null;
}

// A strip along the line, wide enough for its soft edges, and one row of its picture stretched over all of it.
function inkStrip(line, ink) {
  const size = INK_WIDTH + 6,
    data = new Uint8ClampedArray(size * 4 * 4);
  for (let i = 0; i < size * 4; i++) {
    const isInk = i % size >= 3 && i % size < 3 + INK_WIDTH;
    data.set([...ink, isInk ? 255 : 0], i * 4);
  }
  const half = size / 2 - 1,
    places = [],
    uv = [],
    triangles = [];
  for (const [i, [x, y]] of line.entries()) {
    const [ax, ay] = line[Math.max(0, i - 1)],
      [bx, by] = line[Math.min(line.length - 1, i + 1)],
      far = Math.hypot(bx - ax, by - ay) / half,
      [nx, ny] = [(by - ay) / far, (ax - bx) / far];
    places.push([x - nx, y - ny], [x + nx, y + ny]);
    uv.push([1, 2], [size - 1, 2]);
    const k = 2 * i;
    if (i) triangles.push([k - 2, k - 1, k + 1], [k - 2, k + 1, k]);
  }
  return { places, uv, triangles, source: { width: size, height: 4, data } };
}

/**
 * Creates the painter of the outline at one armpit, or nothing if the torso does not need it.
 * @param {[number, number][]} line from top to bottom, in the coordinates of the picture
 * @param {number} side the direction in which the arm is raised, -1 or 1
 * @param {{ x: number, y: number, width: number, height: number }} body where the picture of the torso lies
 * @param {{ width: number, height: number, data: Uint8ClampedArray }} image the picture of the torso
 * @param {(width: number, height: number) => HTMLCanvasElement} makeCanvas
 */
export function createArmpit(line, side, body, image, makeCanvas) {
  const ink = inkAlong(line, side, body, image);
  if (!ink) return null;
  const { places, uv, triangles, source } = inkStrip(line, ink),
    paint = createPainter(makeCanvas);
  // onBody tells where a place of the picture is shown.
  return (c, patch, opacity, onBody) => {
    if (patch?.visible === false || opacity <= 0) return;
    const vertices = places.map((place) => onBody(...place));
    c.save();
    c.globalAlpha *= opacity * (patch?.opacity ?? 1);
    paint(c, { uv, triangles, vertices }, source, 0, 0);
    c.restore();
  };
}

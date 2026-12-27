// The layers of a PSD in one row, with everything that decides how they look and where they are.

// Fainter pixels than this are taken for traces of a brush.
export const FAINT = 16;
// The coarse map of a layer has so many cells along the longer side of the canvas.
const CELLS = 256;
// Nobody writes names as long as this, and reading them would take minutes.
const NAME = 200;

const nameOf = ({ name }) => String(name ?? '').slice(0, NAME);

/** How big the cells of the coarse maps are, and how many of them are in a row. */
export function gridOf({ width, height }) {
  const size = Math.max(1, Math.max(width, height) / CELLS);
  return { size, across: Math.ceil(width / size), down: Math.ceil(height / size) };
}

const pixelsOf = (canvas) => canvas.getContext('2d', { willReadFrequently: true })
  .getImageData(0, 0, canvas.width, canvas.height).data;

// What a mask lets through of every pixel, from 0 to 255. Outside of its picture it is the same everywhere.
function lookThrough(mask) {
  const { canvas, left = 0, top = 0, defaultColor = 0 } = mask, w = canvas?.width ?? 0, h = canvas?.height ?? 0;
  const values = w && h ? pixelsOf(canvas) : null;
  return (x, y) => {
    const u = x - left, v = y - top;
    return u >= 0 && v >= 0 && u < w && v < h ? values[(v * w + u) * 4] : defaultColor;
  };
}

function masked(layer, masks, makeCanvas) {
  if (!masks.length) return layer.canvas;
  const { canvas: { width, height }, left = 0, top = 0 } = layer, canvas = makeCanvas(width, height), c = canvas.getContext('2d');
  c.drawImage(layer.canvas, 0, 0);
  const picture = c.getImageData(0, 0, width, height);
  for (const mask of masks) {
    const through = lookThrough(mask);
    for (let y = 0, i = 3; y < height; y++)
      for (let x = 0; x < width; x++, i += 4)
        if (picture.data[i]) picture.data[i] = Math.round(picture.data[i] * through(x + left, y + top) / 255);
  }
  c.putImageData(picture, 0, 0);
  return canvas;
}

// Only what is painted on the canvas counts. A layer may reach far beyond it.
function measure(canvas, left, top, psd) {
  const data = pixelsOf(canvas), { size, across, down } = gridOf(psd), columns = new Float32Array(psd.width),
    cells = new Float32Array(across * down), box = { left: psd.width, top: psd.height, right: 0, bottom: 0 };
  let ink = 0;
  for (let y = Math.max(0, top); y < Math.min(psd.height, top + canvas.height); y++) {
    const row = Math.floor(y / size) * across, line = (y - top) * canvas.width - left;
    for (let x = Math.max(0, left); x < Math.min(psd.width, left + canvas.width); x++) {
      const alpha = data[(line + x) * 4 + 3];
      if (alpha < FAINT) continue;
      const amount = alpha / 255;
      ink += amount;
      columns[x] += amount;
      cells[row + Math.floor(x / size)] += amount;
      if (x < box.left) box.left = x;
      if (x >= box.right) box.right = x + 1;
      if (y < box.top) box.top = y;
      box.bottom = y + 1;
    }
  }
  return { ink, columns, cells, box: ink ? box : null };
}

/**
 * @typedef {object} PsdLayer
 * @property {string} name
 * @property {string[]} groups the groups around it, the outermost first
 * @property {HTMLCanvasElement} canvas its picture, with all masks applied
 * @property {number} left where the picture is on the canvas of the PSD
 * @property {number} top
 * @property {boolean} hidden
 * @property {number} opacity
 * @property {string} blendMode
 * @property {number[] | null} clip the places in the row of the layers that it is clipped to
 * @property {{ left: number, top: number, right: number, bottom: number } | null} box what is painted
 * @property {number} ink how many pixels are painted
 * @property {Float32Array} columns the same for every column of the PSD
 * @property {Float32Array} cells the same for every cell of `gridOf`
 */

/**
 * @param {import('ag-psd').Psd} psd
 * @param {(width: number, height: number) => HTMLCanvasElement} makeCanvas
 * @returns {PsdLayer[]} from the lowest layer to the highest
 */
export function readLayers(psd, makeCanvas) {
  const layers = [];
  const add = (layer, { groups, hidden, opacity, masks, clip }) => {
    const canvas = masked(layer, masks, makeCanvas), left = layer.left ?? 0, top = layer.top ?? 0;
    layers.push({
      name: nameOf(layer), groups, canvas, left, top, hidden, opacity, clip,
      blendMode: layer.blendMode ?? 'normal', ...measure(canvas, left, top, psd),
    });
  };
  const visit = (children, around) => {
    let base = [];
    for (const child of children) {
      const first = layers.length, masks = child.mask && !child.mask.disabled ? [...around.masks, child.mask] : around.masks;
      const here = {
        groups: around.groups, masks, hidden: around.hidden || !!child.hidden, opacity: around.opacity * (child.opacity ?? 1),
        clip: child.clipping && base.length ? base : around.clip,
      };
      if (child.children) visit(child.children, { ...here, groups: [...around.groups, nameOf(child)] });
      else if (child.canvas?.width && child.canvas.height) add(child, here);
      if (!child.clipping) base = Array.from({ length: layers.length - first }, (_, i) => first + i);
    }
  };
  visit(psd.children ?? [], { groups: [], hidden: false, opacity: 1, masks: [], clip: null });
  return layers;
}

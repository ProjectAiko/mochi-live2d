// The picture of an arm, and what its shoulder and its elbow have to know about it.

// An arm is looked at every few pixels, wherever its alpha is at least this high.
export const SAMPLE = 6;
export const VISIBLE = 16;
// There is some room around a picture, as painters leave out its last row and its last column.
export const PAD = 2;

// The first and the last column of a row that has something in it.
function inkOf({ data, width }, row) {
  const isClear = (i) => !data[(row * width + i) * 4 + 3];
  let first = 0,
    last = width;
  while (first < width && isClear(first)) first++;
  if (first === width) return null;
  while (isClear(last - 1)) last--;
  return [first, last];
}
const inksOf = (source) => Array.from({ length: source.height }, (_, row) => inkOf(source, row));

function samplesOf({ data, width, height }, left, top) {
  const samples = [];
  for (let y = 0; y < height; y += SAMPLE)
    for (let x = 0; x < width; x += SAMPLE) if (data[(y * width + x) * 4 + 3] >= VISIBLE) samples.push([left + x, top + y]);
  return samples;
}

/**
 * @returns the pixels of a part as `source`, with their place on the stage at `left` and `top`. `ink` tells where there is
 *   something in each of its rows, and `samples` has the places of the stage where the part can be seen.
 */
export function readPicture(part, texture, makeCanvas) {
  const sheet = makeCanvas(part.width + 2 * PAD, part.height + 2 * PAD),
    ctx = sheet.getContext('2d'),
    [left, top] = [part.x - PAD, part.y - PAD];
  ctx.drawImage(texture, PAD, PAD);
  const source = ctx.getImageData(0, 0, sheet.width, sheet.height);
  return { left, top, source, ink: inksOf(source), samples: samplesOf(source, left, top) };
}

/** How much can be seen at a place of a picture, from 0 to 255. */
export const alphaIn = ({ left, top, source: { width, height, data } }) => (x, y) => {
  const [column, row] = [Math.floor(x - left), Math.floor(y - top)];
  return column >= 0 && row >= 0 && column < width && row < height ? data[(row * width + column) * 4 + 3] : 0;
};

/** The same picture with only a share of what there is at each place. */
export function onlyA({ left, top, source: { width, height, data } }, shareAt) {
  const kept = data.slice();
  for (let i = 3; i < kept.length; i += 4) {
    if (!kept[i]) continue;
    const pixel = (i - 3) / 4;
    kept[i] *= shareAt(left + (pixel % width) + 0.5, top + Math.floor(pixel / width) + 0.5);
  }
  const source = { width, height, data: kept };
  return { left, top, source, ink: inksOf(source) };
}

/** Pixels in the form that a context can put on its canvas. */
export function toImage({ width, height, data }, ctx) {
  const image = ctx.createImageData(width, height);
  image.data.set(data);
  return image;
}

/** Pixels as a canvas, for whoever draws them without a mesh. */
export function toCanvas(source, makeCanvas) {
  const sheet = makeCanvas(source.width, source.height),
    ctx = sheet.getContext('2d');
  ctx.putImageData(toImage(source, ctx), 0, 0);
  return sheet;
}

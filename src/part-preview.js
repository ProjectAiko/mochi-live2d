// Small pictures of the layers of a PSD, for finding out which is which.

/** What is painted on a layer, as large as fits into a square. */
export function thumbnailOf(layer, size, makeCanvas) {
  const { left, top, right, bottom } = layer.box, tile = makeCanvas(size, size), c = tile.getContext('2d'), wide = right - left,
    high = bottom - top, scale = Math.min(size / wide, size / high);
  c.translate((size - wide * scale) / 2 - left * scale, (size - high * scale) / 2 - top * scale);
  drawScaled(c, layer, scale);
  return tile;
}

function drawScaled(c, { canvas, left, top }, scale) {
  c.imageSmoothingQuality = 'high';
  c.drawImage(canvas, left * scale, top * scale, canvas.width * scale, canvas.height * scale);
}

// Only the place where something is painted. A file with hundreds of layers would need too much memory otherwise.
function tileOf(layer, scale, makeCanvas) {
  const { left, top, right, bottom } = layer.box, x = Math.floor(left * scale), y = Math.floor(top * scale),
    canvas = makeCanvas(Math.ceil(right * scale) - x, Math.ceil(bottom * scale) - y), c = canvas.getContext('2d');
  c.translate(-x, -y);
  drawScaled(c, layer, scale);
  return { canvas, x, y };
}

/**
 * The character as it would come out of the layers that are used.
 * @param {number} size the longest that a side may be
 * @returns `draw` paints it with the layers for which `isShown` is true. `at` is one to point out: everything else becomes faint
 */
export function createPreview(psd, size, makeCanvas) {
  const scale = size / Math.max(psd.width, psd.height), width = Math.max(1, Math.round(psd.width * scale)),
    height = Math.max(1, Math.round(psd.height * scale)),
    tiles = psd.layers.map((layer) => (layer.box ? tileOf(layer, scale, makeCanvas) : null)),
    pens = [makeCanvas(width, height), makeCanvas(width, height)].map((canvas) => canvas.getContext('2d')), [w, over] = pens;
  const put = (c, { canvas, x, y }) => c.drawImage(canvas, x, y);
  const pictureOf = (i) => {
    const bases = (psd.layers[i].clip ?? []).filter((base) => tiles[base]);
    if (!bases.length) return tiles[i];
    w.globalCompositeOperation = 'source-over';
    for (const pen of pens) pen.clearRect(0, 0, width, height);
    for (const base of bases) put(w, tiles[base]);
    // The picture must reach over the whole canvas, or else the bases would stay where it has nothing.
    put(over, tiles[i]);
    w.globalCompositeOperation = 'source-in';
    w.drawImage(over.canvas, 0, 0);
    return { canvas: w.canvas, x: 0, y: 0 };
  };
  return {
    width, height,
    draw(c, isShown, at) {
      const others = at === undefined ? 1 : 0.16;
      c.clearRect(0, 0, width, height);
      psd.layers.forEach((layer, i) => {
        if (!tiles[i] || i === at || !isShown(i)) return;
        c.globalAlpha = layer.opacity * others;
        put(c, pictureOf(i));
      });
      c.globalAlpha = 1;
      if (at !== undefined && tiles[at]) put(c, tiles[at]);
    },
  };
}

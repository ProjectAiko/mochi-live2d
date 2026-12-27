// Makes the pictures of the template's parts out of the layers of a PSD.
import { isSign } from './hands.js';
import { baseLayerOrder, completeOrder, isDefaultLayerOrder } from './layer-stage.js';
import { idsOf, isCertain } from './part-finder.js';
import { FAINT } from './psd-layers.js';

// Every picture keeps an empty edge of so many pixels.
const EDGE = 4;
// Rounded sizes such as 768 × 1024 still count as the template's shape.
const SHAPE_TOLERANCE = 0.01;

const BLENDS = {
  'linear dodge': 'lighter', multiply: 'multiply', screen: 'screen', overlay: 'overlay', darken: 'darken',
  lighten: 'lighten',
  'color dodge': 'color-dodge', 'color burn': 'color-burn', 'hard light': 'hard-light', 'soft light': 'soft-light',
  difference: 'difference', exclusion: 'exclusion', hue: 'hue', saturation: 'saturation', color: 'color',
  luminosity: 'luminosity',
};

/**
 * Where the canvas of a PSD lies on the stage. One of the template's shape fills it at any size. Any other shape is centred and
 * scaled by its height, which a standing character fills, so the artwork keeps its proportions and still meets the joints.
 */
export function placeCanvas(psd, doc) {
  const sx = doc.w / psd.width, sy = doc.h / psd.height;
  if (Math.abs(sx / sy - 1) <= SHAPE_TOLERANCE) return { sx, sy, dx: 0, mismatch: null };
  return { sx: sy, sy, dx: (doc.w - psd.width * sy) / 2, mismatch: { width: psd.width, height: psd.height } };
}

function paintedOn(c, w, h) {
  const { data } = c.getImageData(0, 0, w, h);
  let left = w, top = h, right = 0, bottom = 0;
  for (let y = 0; y < h; y++)
    for (let x = 0; x < w; x++) {
      if (data[(y * w + x) * 4 + 3] < FAINT) continue;
      if (x < left) left = x;
      if (y < top) top = y;
      if (x >= right) right = x + 1;
      bottom = y + 1;
    }
  if (!bottom) return null;
  return { left: left - EDGE, top: top - EDGE, right: right + EDGE, bottom: bottom + EDGE };
}

function cutOut(c, box, limits, lowest, makeCanvas) {
  const x = Math.max(limits.left, box.left), y = Math.max(0, box.top), width = Math.min(limits.right, box.right) - x,
    height = Math.min(lowest, box.bottom) - y, canvas = makeCanvas(width, height);
  canvas.getContext('2d').putImageData(c.getImageData(x, y, width, height), 0, 0);
  return { x, y, width, height, canvas, url: canvas.toDataURL('image/png') };
}

// A canvas of the size of the stage, on which layers are drawn where they lie in the PSD.
function createEasel(psd, doc, makeCanvas) {
  const { sx, sy, dx, mismatch } = placeCanvas(psd, doc), stage = makeCanvas(doc.w, doc.h),
    clipStage = makeCanvas(doc.w, doc.h),
    c = stage.getContext('2d', { willReadFrequently: true }), clip = clipStage.getContext('2d'),
    over = makeCanvas(doc.w, doc.h).getContext('2d');
  // Layers can reach past the canvas of the PSD. Keep those pixels out of the margins. The edges must be whole pixels: clearRect
  // only fades a column that a clip covers in part, which would leave traces of one picture in the next.
  const inside = mismatch ? [Math.ceil(dx), Math.floor(dx + psd.width * sx)] : [0, doc.w];
  for (const pen of [c, clip, over]) pen.imageSmoothingQuality = 'high';
  const put = (pen, { canvas, left, top }) =>
    pen.drawImage(canvas, dx + left * sx, top * sy, canvas.width * sx, canvas.height * sy);
  const clipped = (layer, bases) => {
    clip.globalCompositeOperation = 'source-over';
    clip.clearRect(0, 0, doc.w, doc.h);
    for (const base of bases) put(clip, base);
    clip.globalCompositeOperation = 'source-in';
    // The picture must reach over the whole stage, or else the bases would stay where it has nothing.
    over.clearRect(0, 0, doc.w, doc.h);
    put(over, layer);
    clip.drawImage(over.canvas, 0, 0);
    return clipStage;
  };
  return {
    mismatch, columnOf: (x) => Math.round(dx + x * sx),
    /** Draws layers on each other, each of them between two columns of the stage. */
    paint(pieces) {
      c.clearRect(0, 0, doc.w, doc.h);
      for (const { layer, bases, isPlain, columns: [from, to] } of pieces) {
        c.save();
        c.beginPath();
        c.rect(Math.max(from, inside[0]), 0, Math.min(to, inside[1]) - Math.max(from, inside[0]), doc.h);
        c.clip();
        c.globalAlpha = isPlain ? 1 : layer.opacity;
        c.globalCompositeOperation = (!isPlain && BLENDS[layer.blendMode]) || 'source-over';
        if (bases.length && !isPlain) c.drawImage(clipped(layer, bases), 0, 0);
        else put(c, layer);
        c.restore();
      }
      const box = paintedOn(c, doc.w, doc.h), limits = {
        left: Math.min(...pieces.map(({ columns }) => columns[0])), right: Math.max(...pieces.map(({ columns }) => columns[1])),
      };
      return box && cutOut(c, box, limits, doc.h, makeCanvas);
    },
  };
}

const MOUTHS = ['smile', 'cavity', 'round'];
// The mouths that can stand in for another one, the best first.
export const INSTEAD = { smile: ['cavity', 'round'], cavity: ['round', 'smile'], round: ['cavity', 'smile'] };
// A mouth that was only painted in one way still has to speak and to be closed.
function mouthsFor(pieces) {
  const open = ['cavity', 'tongue', 'teeth', 'lip'].flatMap((id) => pieces.get(id) ?? []).sort((a, b) => a.at - b.at);
  const shapes = { smile: pieces.get('smile') ?? [], cavity: open, round: pieces.get('round') ?? [] };
  return MOUTHS.flatMap((id) => {
    const from = !shapes[id].length && INSTEAD[id].find((other) => shapes[other].length);
    return from ? [{ id, from, own: shapes[from] }] : [];
  });
}

const RANKED = /^(tail|back|skirt|neck|body|belt|face|bangs|flower|(arm|thigh|calf|shoe|mid|ear|side)[RL])$/;
// The layers of an arm stay together, and so do those that move with the face.
function bundleOf(id) {
  if (RANKED.test(id)) return id;
  if (isSign(id)) return 'armR';
  return /^(cuff|fore|hand)[RL]$/.test(id) ? 'arm' + id.at(-1) : 'face';
}

// The order of the template's layers in which the parts lie on each other as they do in the PSD. Undefined for its usual order.
function orderOf(pieces, doc) {
  const base = baseLayerOrder(doc), present = base.filter((id) => pieces.has(id) && RANKED.test(id));
  const rank = (id) => pieces.get(id).reduce((most, piece) => (piece.layer.ink > most.layer.ink ? piece : most)).at;
  const ranked = completeOrder([...present].sort((a, b) => rank(a) - rank(b)), base.filter((id) => RANKED.test(id)));
  const order = ranked.flatMap((lead) => base.filter((id) => bundleOf(id) === lead));
  return isDefaultLayerOrder(doc, order) ? undefined : order;
}

/**
 * @param {{ width: number, height: number, layers: import('./psd-layers.js').PsdLayer[] }} psd
 * @param {import('./part-finder.js').Found[]} found
 * @returns `updates` are the new pictures. `borrowed` tells for which other part some were painted. `unmatched` are the names
 *   of the layers that are not used, `mismatch` is the size of a PSD of another shape
 */
export function makeParts(psd, found, doc, makeCanvas) {
  const easel = createEasel(psd, doc, makeCanvas), { layers } = psd, known = new Set(doc.parts.map(({ id }) => id)),
    pieces = new Map();
  const isOwn = isCertain({ found });
  found.forEach((entry, at) => {
    const isPlain = entry.by === 'id', bases = (layers[at].clip ?? []).map((base) => layers[base]), ids = idsOf(entry),
      middle = ids.length > 1 ? easel.columnOf(entry.split) : null;
    ids.forEach((id, n) => {
      if (!known.has(id)) return;
      const columns = middle === null ? [0, doc.w] : n ? [middle, doc.w] : [0, middle],
        piece = { layer: layers[at], at, bases, isPlain, columns };
      // A copy of a layer of the template takes the place of the one below it.
      pieces.set(id, [...(isPlain ? [] : pieces.get(id) ?? []), piece]);
    });
  });
  const borrowed = isOwn ? [] : mouthsFor(pieces).filter(({ id }) => known.has(id)), updates = [];
  for (const [id, own] of [...pieces, ...borrowed.map((loan) => [loan.id, loan.own])]) {
    const picture = easel.paint(own);
    if (picture) updates.push({ id, ...picture });
  }
  return {
    updates,
    borrowed: Object.fromEntries(borrowed.map(({ id, from }) => [id, from])),
    mismatch: easel.mismatch,
    layerOrder: isOwn ? undefined : orderOf(pieces, doc),
    unmatched: found.flatMap(({ part, by }, i) => (part || by === 'empty' || !layers[i].name ? [] : [layers[i].name])),
  };
}

import { psdLayerName } from './part-labels.js';
import { resolveLayerOrder } from './layer-stage.js';
import { findParts } from './part-finder.js';
import { makeParts } from './part-maker.js';
import { readLayers } from './psd-layers.js';
import { initializeCanvas, readPsd, writePsd } from 'ag-psd';

function ensureCanvas(makeCanvas) {
  initializeCanvas((w, h) => makeCanvas(w, h));
}

export function exportPsdBuffer(
  doc,
  textures,
  layersState = {},
  makeCanvas,
  lang = 'ja',
  layerOrder = null,
) {
  ensureCanvas(makeCanvas);
  const order = resolveLayerOrder(doc, layerOrder);
  const byId = new Map(doc.parts.map((p) => [p.id, p]));
  const composite = makeCanvas(doc.w, doc.h);
  const compCtx = composite.getContext('2d');
  const children = [];

  for (const p of order) {
    const tex = textures[p.id];
    if (!tex || p.missing) continue;
    const patch = layersState?.[p.id];
    const left = Math.round(p.x + (patch?.x || 0));
    const top = Math.round(p.y + (patch?.y || 0));
    const opacity = patch?.opacity ?? 1;
    // Visibility in the rig enables an expression for animation. Keep all
    // variants editable in the PSD, with only the resting pose switched on.
    // An orphaned clipping layer would attach to an unrelated layer below.
    // Keep its pixels editable but suppress it in both PSD and composite.
    const orphan = p.mask && (!textures[p.mask] || !byId.has(p.mask) || byId.get(p.mask).missing);
    const hidden = !!orphan || !!p.hidden || patch?.visible === false;

    const tile = makeCanvas(p.width, p.height);
    tile.getContext('2d').drawImage(tex, 0, 0, p.width, p.height);

    children.push({
      name: psdLayerName(p.id, lang),
      left,
      top,
      hidden,
      opacity,
      clipping: !!p.mask && !orphan,
      canvas: tile,
    });

    if (!hidden && opacity > 0) {
      compCtx.save();
      compCtx.globalAlpha *= opacity;
      const scale = patch?.scale ?? 1;
      const rotation = patch?.rotation ?? 0;
      if (scale !== 1 || rotation !== 0) {
        const px = left + p.width * (patch?.pivotX ?? 0.5);
        const py = top + p.height * (patch?.pivotY ?? 0.5);
        compCtx.translate(px, py);
        if (rotation !== 0) compCtx.rotate((rotation * Math.PI) / 180);
        if (scale !== 1) compCtx.scale(scale, scale);
        compCtx.translate(-px, -py);
      }
      if (p.mask && byId.has(p.mask) && textures[p.mask]) {
        const mp = byId.get(p.mask);
        const mPatch = layersState?.[p.mask];
        if (!mp.hidden && mPatch?.visible !== false) {
          const mLeft = Math.round(mp.x + (mPatch?.x || 0));
          const mTop = Math.round(mp.y + (mPatch?.y || 0));
          const masked = makeCanvas(p.width, p.height);
          const mCtx = masked.getContext('2d');
          mCtx.drawImage(tile, 0, 0);
          mCtx.globalCompositeOperation = 'destination-in';
          mCtx.drawImage(textures[p.mask], mLeft - left, mTop - top, mp.width, mp.height);
          compCtx.drawImage(masked, left, top);
        }
      } else {
        compCtx.drawImage(tile, left, top);
      }
      compCtx.restore();
    }
  }

  return writePsd({
    width: doc.w,
    height: doc.h,
    canvas: composite,
    children,
  });
}

/**
 * Reads a PSD and finds out what its layers are.
 * @param {Map<number, object>} [choices] what somebody chose for layers, see `findParts`
 */
export function openPsd(arrayBuffer, doc, makeCanvas, choices) {
  ensureCanvas(makeCanvas);
  const psd = readPsd(arrayBuffer, { skipCompositeImageData: true, skipThumbnail: true });
  if (!psd?.width || !psd.height) throw new Error('error.psd');
  const { width, height } = psd, layers = readLayers(psd, makeCanvas);
  return { width, height, layers, found: findParts(layers, psd, doc, choices) };
}

/** Reads a PSD and takes everything that is found in it. */
export function importPsdLayers(arrayBuffer, doc, makeCanvas) {
  const opened = openPsd(arrayBuffer, doc, makeCanvas);
  return makeParts(opened, opened.found, doc, makeCanvas);
}

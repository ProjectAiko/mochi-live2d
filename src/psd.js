import { partLabelAliases, psdLayerName } from './part-labels.js';
import { resolveLayerOrder } from './layer-stage.js';
import { LANGS } from './i18n.js';
import { initializeCanvas, readPsd, writePsd } from 'ag-psd';

function ensureCanvas(makeCanvas) {
  initializeCanvas((w, h) => makeCanvas(w, h));
}

function flattenLayers(children, out = []) {
  if (!Array.isArray(children)) return out;
  for (const child of children) {
    if (child.children && child.children.length) {
      flattenLayers(child.children, out);
    } else if (child.canvas && child.canvas.width > 0 && child.canvas.height > 0) {
      out.push(child);
    }
  }
  return out;
}

function cropRegion(ctx, w, h, minX, maxX, makeCanvas) {
  const { data } = ctx.getImageData(0, 0, w, h);
  let x = maxX,
    y = h,
    r = 0,
    b = 0;
  for (let j = 0; j < h; j++) {
    for (let i = minX; i < maxX; i++) {
      if (data[(j * w + i) * 4 + 3] < 16) continue;
      if (i < x) x = i;
      if (j < y) y = j;
      if (i + 1 > r) r = i + 1;
      if (j + 1 > b) b = j + 1;
    }
  }
  if (b === 0) return null;
  x = Math.max(minX, x - 4);
  y = Math.max(0, y - 4);
  r = Math.min(maxX, r + 4);
  b = Math.min(h, b + 4);
  const width = r - x,
    height = b - y;
  const tile = makeCanvas(width, height);
  tile.getContext('2d').putImageData(ctx.getImageData(x, y, width, height), 0, 0);
  return {
    x,
    y,
    width,
    height,
    canvas: tile,
    url: tile.toDataURL('image/png'),
  };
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

// Rounded sizes such as 768 × 1024 still count as the template's shape.
const SHAPE_TOLERANCE = 0.01;

// A PSD of the template's shape fills the canvas at any size. Any other shape
// is centred and scaled by its height, which a standing character fills, so the
// artwork keeps its proportions and still meets the joints.
function placeCanvas(psd, doc) {
  const sx = doc.w / psd.width;
  const sy = doc.h / psd.height;
  if (Math.abs(sx / sy - 1) <= SHAPE_TOLERANCE)
    return { sx, sy, dx: 0, mismatch: null };
  return {
    sx: sy,
    sy,
    dx: (doc.w - psd.width * sy) / 2,
    mismatch: { width: psd.width, height: psd.height },
  };
}

export function importPsdLayers(arrayBuffer, doc, makeCanvas) {
  ensureCanvas(makeCanvas);
  const psd = readPsd(arrayBuffer);
  if (!psd || !psd.width || !psd.height) {
    throw new Error('error.psd');
  }
  const byId = new Map();
  const byLabel = new Map();
  const bySource = new Map();
  const byPairName = new Map();

  for (const p of doc.parts) {
    byId.set(p.id.toLowerCase(), [p]);
    byLabel.set(p.label.toLowerCase(), [p]);
    for (const { id } of LANGS) {
      for (const label of partLabelAliases(p.id, id)) byLabel.set(label.toLowerCase(), [p]);
    }
    if (p.source) {
      const sk = p.source.toLowerCase();
      if (!bySource.has(sk)) bySource.set(sk, []);
      bySource.get(sk).push(p);
    }
  }
  for (const p of doc.parts) {
    const m = p.id.match(/^(.+)R$/);
    if (!m) continue;
    const partner = byId.get((m[1] + 'L').toLowerCase())?.[0];
    if (partner) {
      for (const { id } of LANGS) {
        for (const label of partLabelAliases(m[1], id)) {
          byPairName.set(label.toLowerCase(), [p, partner]);
        }
      }
    }
  }

  const resolveTargets = (rawName) => {
    const name = String(rawName || '').trim();
    if (!name) return null;
    const prefix = name.split(/[·:|]/)[0].trim().toLowerCase();
    if (byId.has(prefix)) return byId.get(prefix);
    const low = name.toLowerCase();
    if (byId.has(low)) return byId.get(low);
    if (byLabel.has(low)) return byLabel.get(low);
    const noExt = low.replace(/\.png$/i, '');
    if (bySource.has(noExt)) return bySource.get(noExt);
    if (byPairName.has(low)) return byPairName.get(low);
    return null;
  };

  const { sx, sy, dx, mismatch } = placeCanvas(psd, doc);
  const splitX = doc.splitX ?? Math.round(doc.w / 2);
  const work = makeCanvas(doc.w, doc.h);
  const wCtx = work.getContext('2d', { willReadFrequently: true });
  if (mismatch) {
    // Layers can reach past the PSD canvas. Keep those pixels out of the margins.
    // The edges must be whole pixels: clearRect only fades a column that the clip
    // covers in part, which would leave traces of one layer in the next.
    const left = Math.ceil(dx);
    const right = Math.floor(dx + psd.width * sx);
    wCtx.beginPath();
    wCtx.rect(left, 0, right - left, doc.h);
    wCtx.clip();
  }

  const flat = flattenLayers(psd.children);
  const updates = [];
  const unmatched = [];

  for (const layer of flat) {
    const targets = resolveTargets(layer.name);
    if (!targets) {
      if (layer.name) unmatched.push(layer.name);
      continue;
    }
    wCtx.clearRect(0, 0, doc.w, doc.h);
    wCtx.drawImage(
      layer.canvas,
      dx + (layer.left || 0) * sx,
      (layer.top || 0) * sy,
      layer.canvas.width * sx,
      layer.canvas.height * sy,
    );
    if (targets.length === 1) {
      const cropped = cropRegion(wCtx, doc.w, doc.h, 0, doc.w, makeCanvas);
      if (cropped) updates.push({ id: targets[0].id, ...cropped });
    } else {
      for (const tp of targets) {
        const isL = tp.id.endsWith('L');
        const cropped = cropRegion(
          wCtx,
          doc.w,
          doc.h,
          isL ? splitX : 0,
          isL ? doc.w : splitX,
          makeCanvas,
        );
        if (cropped) updates.push({ id: tp.id, ...cropped });
      }
    }
  }

  return { updates, unmatched, mismatch };
}

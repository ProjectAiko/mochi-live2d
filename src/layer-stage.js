import { isOptional, isSign, sideOfSign } from './hands.js';

// Alignment uses unposed PSD coordinates. The preview renderer still owns
// all animated geometry, so dragging never modifies a warp or a texture.
const clampOffset = (value) => Math.max(-150, Math.min(150, Math.round(value)));
const clampRange = (value, min, max) => Math.max(min, Math.min(max, value));
const roundTo = (value, decimals) => {
  const factor = 10 ** decimals;
  return Math.round(value * factor) / factor;
};

export const LAYER_DEFAULTS = {
  x: 0,
  y: 0,
  visible: true,
  scale: 1,
  rotation: 0,
  pivotX: 0.5,
  pivotY: 0.5,
  opacity: 1,
  locked: false,
};

export const LAYER_LIMITS = {
  offset: [-150, 150],
  scale: [0.25, 2.5],
  rotation: [-180, 180],
  pivot: [0, 1],
  opacity: [0, 1],
};

export const offsetOf = (layers, id) => {
  const patch = layers?.[id];
  return {
    x: patch?.x ?? 0,
    y: patch?.y ?? 0,
    visible: patch?.visible ?? true,
    scale: patch?.scale ?? 1,
    rotation: patch?.rotation ?? 0,
    pivotX: patch?.pivotX ?? 0.5,
    pivotY: patch?.pivotY ?? 0.5,
    opacity: patch?.opacity ?? 1,
    locked: patch?.locked ?? false,
    // Where somebody wants the elbow of an arm or the wrist of a hand to be in its picture.
    elbow: patch?.elbow ?? null,
    wrist: patch?.wrist ?? null,
  };
};

// Strip optional properties that equal their defaults so saved JSON stays compact
// and strictly backward-compatible with older mochi-project/1 files.
export function compactLayer(layer) {
  const x = clampOffset(layer?.x ?? 0);
  const y = clampOffset(layer?.y ?? 0);
  const visible = layer?.visible !== false;
  const out = { x, y, visible };
  const scale = roundTo(clampRange(layer?.scale ?? 1, ...LAYER_LIMITS.scale), 2);
  const rotation = roundTo(
    clampRange(layer?.rotation ?? 0, ...LAYER_LIMITS.rotation),
    1,
  );
  const pivotX = roundTo(
    clampRange(layer?.pivotX ?? 0.5, ...LAYER_LIMITS.pivot),
    2,
  );
  const pivotY = roundTo(
    clampRange(layer?.pivotY ?? 0.5, ...LAYER_LIMITS.pivot),
    2,
  );
  const opacity = roundTo(
    clampRange(layer?.opacity ?? 1, ...LAYER_LIMITS.opacity),
    2,
  );
  const locked = Boolean(layer?.locked);
  if (scale !== 1) out.scale = scale;
  if (rotation !== 0) out.rotation = rotation;
  if (pivotX !== 0.5) out.pivotX = pivotX;
  if (pivotY !== 0.5) out.pivotY = pivotY;
  if (opacity !== 1) out.opacity = opacity;
  if (locked) out.locked = true;
  for (const joint of ['elbow', 'wrist']) if (layer?.[joint]) out[joint] = layer[joint].map(Math.round);
  return out;
}

/** What is left of the settings of a layer once its offset has become a part of the picture. */
export function withoutOffset(layer, { w, h }) {
  const { x, y } = layer,
    settle = ([u, v]) => [clampRange(u + x, 0, w), clampRange(v + y, 0, h)],
    joints = ['elbow', 'wrist'].filter((joint) => layer[joint]).map((joint) => [joint, settle(layer[joint])]);
  return { ...layer, x: 0, y: 0, ...Object.fromEntries(joints) };
}

export function baseLayerOrder(doc) {
  return doc.parts.filter((p) => !p.mask).map((p) => p.id);
}

export function isDefaultLayerOrder(doc, layerOrder) {
  if (!Array.isArray(layerOrder) || !layerOrder.length) return true;
  const base = baseLayerOrder(doc);
  return (
    layerOrder.length === base.length &&
    layerOrder.every((id, idx) => id === base[idx])
  );
}

export function resolveLayerOrder(doc, layerOrder) {
  const byId = new Map(doc.parts.map((p) => [p.id, p]));
  const childrenOf = new Map();
  for (const p of doc.parts) {
    if (!p.mask) continue;
    if (!childrenOf.has(p.mask)) childrenOf.set(p.mask, []);
    childrenOf.get(p.mask).push(p);
  }
  const base = baseLayerOrder(doc);
  let orderedIds = base;
  if (Array.isArray(layerOrder) && layerOrder.length) {
    const seen = new Set();
    orderedIds = [];
    for (const id of layerOrder) {
      const part = byId.get(id);
      if (part && !part.mask && !seen.has(id)) {
        seen.add(id);
        orderedIds.push(id);
      }
    }
    for (const id of base) {
      if (!seen.has(id)) orderedIds.push(id);
    }
  }
  const out = [];
  for (const id of orderedIds) {
    const p = byId.get(id);
    if (!p) continue;
    out.push(p);
    const children = childrenOf.get(id);
    if (children) out.push(...children);
  }
  return out;
}

/** Puts whatever an order lacks right below the layer that is above it by default. */
export function completeOrder(order, base) {
  return base.reduceRight((ids, id, i) => {
    if (ids.includes(id)) return ids;
    const at = i + 1 < base.length ? ids.indexOf(base[i + 1]) : ids.length;
    return [...ids.slice(0, at), id, ...ids.slice(at)];
  }, order);
}

/** Whether a character is meant to have a layer. It can do without some, and then nobody has to know about them. */
export const isListed = (part) => !part.missing || !isOptional(part.id);

export function moveLayerOrder(doc, layerOrder, id, delta) {
  const byId = new Map(doc.parts.map((p) => [p.id, p]));
  const part = byId.get(id);
  if (!part)
    return isDefaultLayerOrder(doc, layerOrder) ? undefined : [...layerOrder];
  const baseId = part.mask || part.id;
  const listed = resolveLayerOrder(doc, layerOrder)
    .filter((p) => !p.mask && isListed(p))
    .map((p) => p.id);
  const index = listed.indexOf(baseId);
  const nextIndex = index + delta;
  if (index >= 0 && nextIndex >= 0 && nextIndex < listed.length) {
    const [moved] = listed.splice(index, 1);
    listed.splice(nextIndex, 0, moved);
  }
  const next = completeOrder(listed, baseLayerOrder(doc));
  return isDefaultLayerOrder(doc, next) ? undefined : next;
}

export function placement(part, layers) {
  const offset = offsetOf(layers, part.id);
  const x = part.x + offset.x;
  const y = part.y + offset.y;
  return {
    ...part,
    x,
    y,
    scale: offset.scale,
    rotation: offset.rotation,
    pivotNormX: offset.pivotX,
    pivotNormY: offset.pivotY,
    pivotX: x + part.width * offset.pivotX,
    pivotY: y + part.height * offset.pivotY,
    opacity: offset.opacity,
    locked: offset.locked,
  };
}

export function transformPoint(p, x, y) {
  const dx = x - p.pivotX;
  const dy = y - p.pivotY;
  const rad = (p.rotation * Math.PI) / 180;
  const cos = Math.cos(rad);
  const sin = Math.sin(rad);
  const sx = dx * p.scale;
  const sy = dy * p.scale;
  return [p.pivotX + sx * cos - sy * sin, p.pivotY + sx * sin + sy * cos];
}

export function inverseTransformPoint(p, mx, my) {
  const dx = mx - p.pivotX;
  const dy = my - p.pivotY;
  const rad = (-p.rotation * Math.PI) / 180;
  const cos = Math.cos(rad);
  const sin = Math.sin(rad);
  const rx = (dx * cos - dy * sin) / p.scale;
  const ry = (dx * sin + dy * cos) / p.scale;
  return [p.pivotX + rx, p.pivotY + ry];
}

function applyLayerTransform(c, p) {
  if (p.scale === 1 && p.rotation === 0) return;
  c.translate(p.pivotX, p.pivotY);
  if (p.rotation !== 0) c.rotate((p.rotation * Math.PI) / 180);
  if (p.scale !== 1) c.scale(p.scale, p.scale);
  c.translate(-p.pivotX, -p.pivotY);
}

export function dragOffset(
  start,
  dx,
  dy,
  { shiftKey, altKey },
  snap,
  part,
  doc,
) {
  const horizontal = shiftKey && Math.abs(dx) >= Math.abs(dy);
  const vertical = shiftKey && !horizontal;
  const next = { ...start };
  for (const axis of ['x', 'y']) {
    if (axis === 'x' ? vertical : horizontal) continue;
    let value = start[axis] + (axis === 'x' ? dx : dy);
    if (snap && !altKey) {
      const center =
        axis === 'x'
          ? (doc.w - part.width) / 2 - part.x
          : (doc.h - part.height) / 2 - part.y;
      // Snap to the original position or to the canvas centre. Don't trap
      // a layer at its starting point when making a small deliberate move.
      const target = [0, center].find(
        (n) => Math.abs(n - value) <= 3 && Math.abs(n - start[axis]) > 3,
      );
      if (target !== undefined) value = target;
    }
    next[axis] = clampOffset(value);
  }
  return next;
}

export function createLayerStage(doc, textures, makeCanvas) {
  const probe = makeCanvas(1, 1).getContext('2d', { willReadFrequently: true });
  const maskTile = makeCanvas(1, 1);
  const byId = new Map(doc.parts.map((p) => [p.id, p]));

  function visibleParts(layers, selected, layerOrder) {
    const order = resolveLayerOrder(doc, layerOrder);
    const enabled = order.filter((p) => offsetOf(layers, p.id).visible);
    const solo =
      enabled.length === 1 ||
      (enabled.length === 2 &&
        enabled[0].id.endsWith('R') &&
        enabled[1].id === enabled[0].id.slice(0, -1) + 'L');
    // A sign takes the place of the hand that it is painted for, as long as it can be seen.
    const { visible, opacity } = offsetOf(layers, selected),
      replaced = isSign(selected) && visible && opacity > 0 ? 'hand' + sideOfSign(byId.get(selected), doc.w) : null;
    const parts = [];
    for (const p of enabled) {
      if (!solo && ((p.hidden && p.id !== selected) || p.id === replaced)) continue;
      const item = placement(p, layers);
      if (p.mask && !solo) {
        const base = byId.get(p.mask);
        if (base.hidden || !offsetOf(layers, base.id).visible) {
          if (p.id !== selected) continue;
          item.mask = null;
        }
      } else item.mask = null;
      parts.push(item);
    }
    return parts;
  }

  function ink(p, mx, my) {
    if (p.opacity <= 0) return false;
    const [lx, ly] =
      p.scale !== 1 || p.rotation !== 0
        ? inverseTransformPoint(p, mx, my)
        : [mx, my];
    const x = Math.floor(lx - p.x),
      y = Math.floor(ly - p.y);
    if (x < 0 || y < 0 || x >= p.width || y >= p.height) return false;
    probe.clearRect(0, 0, 1, 1);
    probe.drawImage(textures[p.id], x, y, 1, 1, 0, 0, 1, 1);
    return probe.getImageData(0, 0, 1, 1).data[3] >= 24;
  }

  function pick(layers, selected, mx, my, layerOrder) {
    return visibleParts(layers, selected, layerOrder)
      .reverse()
      .find(
        (p) =>
          !p.locked &&
          ink(p, mx, my) &&
          (!p.mask || ink(placement(byId.get(p.mask), layers), mx, my)),
      )?.id;
  }

  function draw(c, layers, selected, unit, guides, layerOrder) {
    const parts = visibleParts(layers, selected, layerOrder);
    for (const p of parts) {
      if (p.opacity <= 0) continue;
      c.save();
      c.globalAlpha *= p.opacity;
      if (!p.mask) {
        applyLayerTransform(c, p);
        c.drawImage(textures[p.id], p.x, p.y);
        c.restore();
        continue;
      }
      const base = placement(byId.get(p.mask), layers);
      if (
        p.scale === 1 &&
        p.rotation === 0 &&
        base.scale === 1 &&
        base.rotation === 0
      ) {
        maskTile.width = p.width;
        maskTile.height = p.height;
        const m = maskTile.getContext('2d');
        m.globalCompositeOperation = 'source-over';
        m.drawImage(textures[p.id], 0, 0);
        m.globalCompositeOperation = 'destination-in';
        m.drawImage(textures[p.mask], base.x - p.x, base.y - p.y);
        c.drawImage(maskTile, p.x, p.y);
      } else {
        const corners = [
          transformPoint(p, p.x, p.y),
          transformPoint(p, p.x + p.width, p.y),
          transformPoint(p, p.x + p.width, p.y + p.height),
          transformPoint(p, p.x, p.y + p.height),
        ];
        const minX = Math.floor(Math.min(...corners.map(([x]) => x))) - 1;
        const minY = Math.floor(Math.min(...corners.map(([, y]) => y))) - 1;
        const maxX = Math.ceil(Math.max(...corners.map(([x]) => x))) + 1;
        const maxY = Math.ceil(Math.max(...corners.map(([, y]) => y))) + 1;
        maskTile.width = Math.max(1, maxX - minX);
        maskTile.height = Math.max(1, maxY - minY);
        const m = maskTile.getContext('2d');
        m.clearRect(0, 0, maskTile.width, maskTile.height);
        m.save();
        m.translate(-minX, -minY);
        applyLayerTransform(m, p);
        m.drawImage(textures[p.id], p.x, p.y);
        m.restore();
        m.save();
        m.globalCompositeOperation = 'destination-in';
        m.translate(-minX, -minY);
        applyLayerTransform(m, base);
        m.drawImage(textures[p.mask], base.x, base.y);
        m.restore();
        c.drawImage(maskTile, minX, minY);
      }
      c.restore();
    }
    // An export supplies no viewport scale and must never include editor marks.
    if (!selected || !unit) return;
    c.save();
    c.lineWidth = unit;
    const cross = (x, y, color) => {
      c.strokeStyle = color;
      c.beginPath();
      c.moveTo(x, 0);
      c.lineTo(x, doc.h);
      c.moveTo(0, y);
      c.lineTo(doc.w, y);
      c.stroke();
    };
    if (guides) cross(doc.w / 2, doc.h / 2, '#00afa6');
    const p = parts.find((item) => item.id === selected);
    if (p) {
      if (guides) {
        c.setLineDash([4 * unit, 4 * unit]);
        cross(p.pivotX, p.pivotY, '#ce467e');
        c.setLineDash([]);
      }
      const corners = [
        transformPoint(p, p.x, p.y),
        transformPoint(p, p.x + p.width, p.y),
        transformPoint(p, p.x + p.width, p.y + p.height),
        transformPoint(p, p.x, p.y + p.height),
      ];
      c.strokeStyle = p.locked ? '#64748b' : '#ec528c';
      if (p.locked) c.setLineDash([5 * unit, 3 * unit]);
      c.beginPath();
      c.moveTo(...corners[0]);
      for (let i = 1; i < corners.length; i++) c.lineTo(...corners[i]);
      c.closePath();
      c.stroke();
      c.setLineDash([]);
      c.fillStyle = p.locked ? '#e2e8f0' : '#fff';
      for (const [cx, cy] of corners) {
        c.fillRect(cx - 3 * unit, cy - 3 * unit, 6 * unit, 6 * unit);
        c.strokeRect(cx - 3 * unit, cy - 3 * unit, 6 * unit, 6 * unit);
      }
      // Draw custom pivot marker (circle + crosshair).
      const pr = 5 * unit;
      c.strokeStyle = '#00afa6';
      c.fillStyle = '#fff';
      c.lineWidth = 1.4 * unit;
      c.beginPath();
      c.arc(p.pivotX, p.pivotY, pr, 0, Math.PI * 2);
      c.fill();
      c.stroke();
      c.beginPath();
      c.moveTo(p.pivotX - pr * 1.6, p.pivotY);
      c.lineTo(p.pivotX + pr * 1.6, p.pivotY);
      c.moveTo(p.pivotX, p.pivotY - pr * 1.6);
      c.lineTo(p.pivotX, p.pivotY + pr * 1.6);
      c.stroke();
    }
    c.restore();
  }
  return { draw, pick };
}

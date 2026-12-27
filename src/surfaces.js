import { grid, deform, createPainter } from './mesh.js';
import { point } from './skeleton.js';

// One canvas per surface. Unchanging hair textures remain in memory.
// Expression tiles are recomposed before the perspective pass.
function lines(lo, hi, step) {
  const count = Math.ceil((hi - lo) / step);
  return Array.from(
    { length: count + 1 },
    (_, i) => lo + (i * (hi - lo)) / count,
  );
}
// Align the two layers to a common six-pixel lattice through the hair
// parting, regardless of how much transparent padding each PNG contained.
function detailLines(lo, hi, step, start, end, size) {
  const fine = lines(start, end, 6 * size).filter((n) => n > lo && n < hi);
  if (!fine.length) return lines(lo, hi, step);
  return [
    ...lines(lo, fine[0], step).slice(0, -1),
    ...fine,
    ...lines(fine.at(-1), hi, step).slice(1),
  ];
}
// A static texture only needs triangles that contain ink. Include the
// adjacent texels touched by bilinear filtering at the edges.
function trimMesh(mesh, image, left, top, rear, toHead) {
  const { data, width, height } = image;
  mesh.triangles = mesh.triangles.filter((indices) => {
    const [a, b, c] = indices.map((i) => mesh.uv[i]);
    if (rear && [a, b, c].map(toHead).some(([x, y]) => y < 378 && Math.abs(x - 867) < 147))
      return true;
    const x0 = Math.max(0, Math.floor(Math.min(a[0], b[0], c[0]) - left - 0.5));
    const x1 = Math.min(
      width,
      Math.ceil(Math.max(a[0], b[0], c[0]) - left + 0.5),
    );
    const y0 = Math.max(0, Math.floor(Math.min(a[1], b[1], c[1]) - top - 0.5));
    const y1 = Math.min(
      height,
      Math.ceil(Math.max(a[1], b[1], c[1]) - top + 0.5),
    );
    for (let y = y0; y < y1; y++) {
      for (let x = x0; x < x1; x++) {
        if (data[4 * (y * width + x) + 3]) return true;
      }
    }
    return false;
  });
}
/** `head` is the frame of a head with other proportions than the one of the template, see frame.js. */
export function createSurfaces(index, textures, makeCanvas, head = null) {
  // A larger head has larger triangles, as nothing on it bends more than on the template.
  const size = Math.max(1, head?.scale ?? 1);
  const cache = new Map(), toHead = ([x, y]) => (head ? head.to(x, y) : [x, y]),
    parting = [[807, 188], [927, 272]].map(([x, y]) => (head ? head.from(x, y) : [x, y]));
  return function surface(
    c,
    meshes,
    id,
    bone,
    project,
    items,
    layers,
    compose,
    mapUV,
    shaper,
  ) {
    const single = !compose;
    const shift = single ? layers[id] : undefined;
    if (shift?.visible === false) return;
    const opacity = shift?.opacity ?? 1;
    if (opacity <= 0) return;
    let left = Infinity,
      top = Infinity,
      right = -Infinity,
      bottom = -Infinity;
    for (const name of items) {
      const p = index[name],
        patch = single ? undefined : layers[name];
      // Masked texels cannot extend the aperture. Offscreen offsets must not retessellate the eyelid or lip outline.
      if (p.mask && items.length > 1) continue;
      const x = p.x + (patch?.x || 0),
        y = p.y + (patch?.y || 0);
      left = Math.min(left, x);
      top = Math.min(top, y);
      right = Math.max(right, x + p.width);
      bottom = Math.max(bottom, y + p.height);
    }
    // Leave transparent guard pixels around filtered and blinking artwork.
    const pad = single ? 2 : 6;
    left = Math.floor(left) - pad;
    top = Math.floor(top) - pad;
    right = Math.ceil(right) + pad;
    bottom = Math.ceil(bottom) + pad;
    const width = right - left,
      height = bottom - top;
    let item = cache.get(id);
    if (
      !item ||
      item.left !== left ||
      item.top !== top ||
      item.width !== width ||
      item.height !== height
    ) {
      const step = size * (
        id === 'back'
          ? 28
          : id === 'nose'
            ? 4
            : single
              ? 18
              : id.startsWith('eye')
                ? 11
                : 5);
      // The small V marks in the part span less than two ordinary rows.
      // Give the two overlapping textures the same sampling in that region.
      const crown = id === 'back' || id === 'bangs';
      const mesh = grid({
        xs: crown
          ? detailLines(left, right, step, parting[0][0], parting[1][0], size)
          : lines(left, right, step),
        ys: crown
          ? detailLines(top, bottom, step, parting[0][1], parting[1][1], size)
          : lines(top, bottom, step),
      });
      const canvas = makeCanvas(width, height),
        ctx = canvas.getContext('2d', { willReadFrequently: true });
      item = {
        left,
        top,
        width,
        height,
        mesh,
        canvas,
        ctx,
        paint: createPainter(makeCanvas),
      };
      if (single) {
        ctx.drawImage(textures[id], pad, pad);
        item.source = ctx.getImageData(0, 0, width, height);
        // The rear hair samples a moving region of its texture.
        trimMesh(mesh, item.source, left, top, id === 'back', toHead);
      }
      cache.set(id, item);
    }
    if (compose) {
      const { ctx } = item;
      ctx.clearRect(0, 0, width, height);
      ctx.save();
      ctx.translate(-left, -top);
      compose(ctx);
      ctx.restore();
      item.source = item.canvas;
    }
    const scale = shift?.scale ?? 1;
    const rotation = shift?.rotation ?? 0;
    const hasTransform = single && (scale !== 1 || rotation !== 0);
    let pivotX = 0,
      pivotY = 0,
      cos = 1,
      sin = 0;
    if (hasTransform) {
      const p = index[id];
      const rad = (rotation * Math.PI) / 180;
      cos = Math.cos(rad);
      sin = Math.sin(rad);
      pivotX = p.x + (shift?.x || 0) + p.width * (shift?.pivotX ?? 0.5);
      pivotY = p.y + (shift?.y || 0) + p.height * (shift?.pivotY ?? 0.5);
    }
    const bent = deform(item.mesh, (x, y) => {
      const [u, v] = project(x, y);
      let tx = u + (shift?.x || 0);
      let ty = v + (shift?.y || 0);
      if (hasTransform) {
        const dx = (tx - pivotX) * scale;
        const dy = (ty - pivotY) * scale;
        tx = pivotX + dx * cos - dy * sin;
        ty = pivotY + dx * sin + dy * cos;
      }
      return point(bone, tx, ty);
    });
    const mesh = shaper?.shape(id, bent) ?? bent;
    meshes[id] = mesh;
    const sampled = mapUV ? { ...mesh, uv: mesh.uv.map(mapUV) } : mesh;
    if (opacity < 1) {
      c.save();
      c.globalAlpha *= opacity;
      item.paint(c, sampled, item.source, left, top);
      c.restore();
    } else {
      item.paint(c, sampled, item.source, left, top);
    }
  };
}

// Shared indexed topology in bind coordinates. Extend the grid only if a
// manually offset layer extends beyond the calibrated region.
export function grid({ xs, ys }, bounds) {
  function extend(lines, lo, hi) {
    return [
      ...(lo < lines[0] ? [lo] : []),
      ...lines,
      ...(hi > lines.at(-1) ? [hi] : []),
    ];
  }
  if (bounds) {
    xs = extend(xs, bounds[0], bounds[2]);
    ys = extend(ys, bounds[1], bounds[3]);
  }
  const uv = [],
    triangles = [];
  for (const [j, y] of ys.entries())
    for (const [i, x] of xs.entries()) {
      const k = uv.length;
      uv.push([x, y]);
      if (i && j) {
        const a = k - xs.length - 1;
        triangles.push([a, a + 1, k], [a, k, k - 1]);
      }
    }
  return { uv, triangles };
}
export const area = ([x, y], [u, v], [a, b]) =>
  (u - x) * (b - y) - (v - y) * (a - x);
export function deform(grid, project) {
  return { ...grid, vertices: grid.uv.map(([x, y]) => project(x, y)) };
}
// Rasterize directly into a reusable RGBA buffer. Shared pixel centres are
// overwritten, never alpha blended twice along triangle boundaries.
export function rasterize(mesh, source, srcX, srcY, out, left, top) {
  const { uv, vertices, triangles } = mesh;
  const { width: w, height: h, data: src } = source;
  const { width: stride, height: rows, data: dst } = out;
  dst.fill(0);
  for (const [i, j, k] of triangles) {
    const a = vertices[i],
      b = vertices[j],
      c = vertices[k],
      det = area(a, b, c);
    if (det <= 1e-7) continue;
    const minX = Math.max(left, Math.ceil(Math.min(a[0], b[0], c[0]) - 0.5));
    const maxX = Math.min(
      left + stride - 1,
      Math.floor(Math.max(a[0], b[0], c[0]) - 0.5),
    );
    const minY = Math.max(top, Math.ceil(Math.min(a[1], b[1], c[1]) - 0.5));
    const maxY = Math.min(
      top + rows - 1,
      Math.floor(Math.max(a[1], b[1], c[1]) - 0.5),
    );
    if (minX > maxX || minY > maxY) continue;
    const bx = (c[1] - a[1]) / det,
      by = (a[0] - c[0]) / det,
      cx = (a[1] - b[1]) / det,
      cy = (b[0] - a[0]) / det;
    const [u, v] = uv[i],
      du = uv[j][0] - u,
      dv = uv[j][1] - v,
      eu = uv[k][0] - u,
      ev = uv[k][1] - v;
    for (let y = minY; y <= maxY; y++) {
      let beta = (minX + 0.5 - a[0]) * bx + (y + 0.5 - a[1]) * by;
      let gamma = (minX + 0.5 - a[0]) * cx + (y + 0.5 - a[1]) * cy;
      for (let x = minX; x <= maxX; x++, beta += bx, gamma += cx) {
        if (beta < -1e-7 || gamma < -1e-7 || beta + gamma > 1.0000001) continue;
        const sx = u - srcX - 0.5 + beta * du + gamma * eu,
          sy = v - srcY - 0.5 + beta * dv + gamma * ev;
        if (sx < 0 || sy < 0 || sx >= w - 1 || sy >= h - 1) continue;
        const ix = Math.floor(sx),
          iy = Math.floor(sy),
          tx = sx - ix,
          ty = sy - iy;
        const start = (iy * w + ix) * 4,
          next = start + w * 4,
          d = ((y - top) * stride + x - left) * 4;
        // Bilinear filtering in premultiplied alpha preserves dark line art.
        const m = (1 - ty) * (1 - tx) * src[start + 3],
          n = (1 - ty) * tx * src[start + 7],
          o = ty * (1 - tx) * src[next + 3],
          r = ty * tx * src[next + 7];
        const alpha = m + n + o + r;
        if (alpha < 0.5) continue;
        dst[d + 3] = alpha;
        for (let l = 0; l < 3; l++)
          dst[d + l] =
            (src[start + l] * m +
              src[start + l + 4] * n +
              src[next + l] * o +
              src[next + l + 4] * r) /
            alpha;
      }
    }
  }
}
export function createPainter(makeCanvas) {
  let canvas, ctx, pixels;
  return (c, mesh, src, x, y, overlay, beforePaint) => {
    const xs = mesh.vertices.map((v) => v[0]),
      ys = mesh.vertices.map((v) => v[1]);
    let left = Math.floor(Math.min(...xs)),
      top = Math.floor(Math.min(...ys)),
      right = Math.ceil(Math.max(...xs)),
      bottom = Math.ceil(Math.max(...ys));
    // Skip the lower half of long hair in the close-up camera. Keep a
    // guard band for subpixel filtering, and leave rotated canvases intact.
    if (src.height > 512) {
      const { a, b, c: skew, d, e, f } = c.getTransform();
      if (b === 0 && skew === 0 && a > 0 && d > 0) {
        left = Math.max(left, Math.floor((-e - 2) / a));
        top = Math.max(top, Math.floor((-f - 2) / d));
        right = Math.min(right, Math.ceil((c.canvas.width - e + 2) / a));
        bottom = Math.min(bottom, Math.ceil((c.canvas.height - f + 2) / d));
      }
    }
    const w = right - left,
      h = bottom - top;
    if (w <= 0 || h <= 0) return;
    if (!canvas || canvas.width < w || canvas.height < h) {
      canvas = makeCanvas(
        Math.max(canvas?.width || 0, Math.ceil(w / 64) * 64),
        Math.max(canvas?.height || 0, Math.ceil(h / 64) * 64),
      );
      ctx = canvas.getContext('2d');
      pixels = ctx.createImageData(canvas.width, canvas.height);
    }
    rasterize(mesh, src, x, y, pixels, left, top);
    beforePaint?.({pixels,left,top,w,h});
    ctx.putImageData(pixels, 0, 0);
    if (overlay) {
      ctx.save();
      ctx.translate(-left, -top);
      ctx.globalCompositeOperation = 'source-atop';
      overlay(ctx);
      ctx.restore();
    }
    c.drawImage(canvas, 0, 0, w, h, left, top, w, h);
  };
}

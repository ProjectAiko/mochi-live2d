import { grid, createPainter, rasterize } from './mesh.js';
import { localFace } from './turns.js';
import { point, rad, defaults } from './skeleton.js';

const cols = 49,
  width = 768,
  height = 160;
const strip = grid({
  xs: Array.from({ length: cols }, (_, i) => 16 * i),
  ys: [0, 40, 80, 120, 144, 160],
});
const smooth = (value) => {
  const t = Math.min(1, Math.max(0, value));
  return t * t * (3 - 2 * t);
};

// V4 texture in UV space. Scale the painted stops to the character's skin.
function paintTexture(ctx, skin, shade) {
  const wash = ctx.createLinearGradient(0, 0, 0, height);
  const reference = [255, 235, 225];
  for (const [at, color] of [
    [0, [254, 230, 219]],
    [0.32, [248, 212, 201]],
    [0.68, [240, 181, 169]],
    [1, [219, 146, 139]],
  ]) {
    const rgb = skin.map((v, i) =>
      Math.round(v * (1 + shade * (color[i] / reference[i] - 1))),
    );
    wash.addColorStop(at, 'rgb(' + rgb.join(',') + ')');
  }
  ctx.fillStyle = wash;
  ctx.fillRect(0, 0, width, height);
  const ink = ctx.createLinearGradient(0, 0, width, 0);
  for (const [at, color] of [
    [0, '#641f29'],
    [0.25, '#752434'],
    [0.37, '#ab4c5300'],
    [0.63, '#ab4c5300'],
    [0.75, '#752434'],
    [1, '#641f29'],
  ])
    ink.addColorStop(at, color);
  ctx.fillStyle = ink;
  ctx.fillRect(0, 137, width, 23);
  return ctx.getImageData(0, 0, width, height);
}

// Blend only the shared strip of face and jaw. No neck pixels participate.
function blendEdge(face, mask, left, top, w, h, strength) {
  const data = face.pixels.data;
  for (let x = 0; x < w; x++) {
    const fx = x + left - face.left;
    if (fx < 0 || fx >= face.w) continue;
    const fi = (y) => 4 * ((y + top - face.top) * face.pixels.width + fx);
    const ji = (y) => 4 * (y * mask.width + x);
    let start = 0;
    while (start < h && !mask.data[ji(start) + 3]) start++;
    if (start === h || top + start - 2 < face.top) continue;
    const base = fi(start - 2);
    if (!data[base + 3]) continue;
    const fade = strength * smooth(Math.min(x, w - 1 - x) / 20);
    for (let y = start; y < h && y + top < face.top + face.h; y++) {
      const i = fi(y),
        j = ji(y);
      if (!data[i + 3] || !mask.data[j + 3]) continue;
      const blend = smooth((y - start + 1) / 6);
      for (let k = 0; k < 3; k++) {
        const lit = data[base + k];
        const target = lit + (mask.data[j + k] - lit) * blend;
        data[i + k] += (target - data[i + k]) * fade;
      }
    }
  }
}

export function createJaw(makeCanvas, face, texture, skin) {
  const ctx = makeCanvas(face.width, face.height).getContext('2d');
  ctx.drawImage(texture, 0, 0);
  const { data } = ctx.getImageData(0, 0, face.width, face.height);
  const edge = (x) => {
    if (x < face.x || x >= face.x + face.width) return NaN;
    let y = face.height - 1;
    while (y >= 0 && data[4 * (y * face.width + x - face.x) + 3] < 128) y--;
    return y < 0 ? NaN : y + face.y;
  };
  const anchors = Array.from({ length: cols }, (_, i) => {
    const s = i / 24 - 1,
      x = 874 + Math.round(s * 78);
    return [x, (edge(x - 2) + 2 * edge(x) + edge(x + 2)) / 4, s];
  });
  if (anchors.some(([, y]) => !Number.isFinite(y))) return null;
  const brush = makeCanvas(width, height).getContext('2d');
  const paint = createPainter(makeCanvas);
  let tex, lastShade, mask;
  return (c, head, p, rig, t, tile, patch = {}, warp, neck) => {
    const shade = (rig.jawShadow * Math.min(1, rig.shade)) / defaults.jawShadow;
    if (shade !== lastShade) {
      tex = paintTexture(brush, skin, shade);
      lastShade = shade;
    }
    const yaw = p.yaw / 30,
      scale = patch.scale ?? 1,
      angle = (patch.rotation || 0) * rad;
    const px = face.x + face.width * (patch.pivotX ?? 0.5),
      py = face.y + face.height * (patch.pivotY ?? 0.5);
    const project = ([x, y]) => {
      const u =
        px +
        (patch.x || 0) +
        scale * ((x - px) * Math.cos(angle) - (y - py) * Math.sin(angle));
      const v =
        py +
        (patch.y || 0) +
        scale * ((x - px) * Math.sin(angle) + (y - py) * Math.cos(angle));
      const [a, b] = localFace(u, v, p, rig.depth);
      const [dx, dy] = warp ? warp('face', u, v) : [0, 0];
      return [a + dx, b + dy];
    };
    const front = anchors.map(project);
    const lift = (t * rig.jawLift) / defaults.jawLift;
    const vertices = strip.uv.map(([, v], i) => {
      const col = i % cols,
        s = anchors[col][2],
        [a, b] = front[col];
      const w = 1 - s * s,
        depth = lift * w * (10 + 5 * s * s - 2 * s * yaw),
        f = v / height;
      const dx = -10 * yaw * lift * w * f * scale,
        dy = (-7 + (depth + 6) * f) * scale;
      return point(
        head,
        a + dx * Math.cos(angle) - dy * Math.sin(angle),
        b + dx * Math.sin(angle) + dy * Math.cos(angle),
      );
    });
    // Smooth the sampled pixel staircase without moving the two jaw corners.
    const jaw = {
      ...strip,
      vertices: vertices.map((v, i) => {
        const radius = Math.min(3, i % cols, cols - 1 - (i % cols));
        let x = 0,
          y = 0;
        for (let j = i - radius; j <= i + radius; j++) {
          x += vertices[j][0];
          y += vertices[j][1];
        }
        return [x / (2 * radius + 1), y / (2 * radius + 1)];
      }),
    };
    if (rig.jawFade) {
      const xs = jaw.vertices.map((v) => v[0]),
        ys = jaw.vertices.map((v) => v[1]);
      const left = Math.floor(Math.min(...xs)),
        top = Math.floor(Math.min(...ys));
      const w = Math.ceil(Math.max(...xs)) - left,
        h = Math.ceil(Math.max(...ys)) - top;
      if (!mask || mask.width < w || mask.height < h)
        mask = ctx.createImageData(w + 16, h + 16);
      rasterize(jaw, tex, 0, 0, mask, left, top);
      blendEdge(
        tile,
        mask,
        left,
        top,
        w,
        h,
        smooth((t * 2.35 * rig.jawFade) / defaults.jawFade) *
          Math.min(1, rig.jawFade / defaults.jawFade),
      );
    }
    if (!lift) return;
    const S = 4;
    c.save();
    c.globalAlpha *= (patch.opacity ?? 1) * smooth(lift * 4);
    c.scale(1 / S, 1 / S);
    paint(
      c,
      { ...jaw, vertices: jaw.vertices.map(([x, y]) => [x * S, y * S]) },
      tex,
      0,
      0,
      null,
      // Ink only the exposed outer edge. Never clip the jaw to the neck.
      neck &&
        (({ pixels, left, top, w, h }) => {
          const { data, width } = pixels;
          for (let x = 0; x < w; x++) {
            let y = h - 1;
            while (y >= 0 && !data[4 * (y * width + x) + 3]) y--;
            if (y < 0) continue;
            const nx = Math.floor((x + left) / S) - neck.left;
            const ny = Math.floor((y + top) / S) - neck.top;
            if (
              nx >= 2 &&
              nx < neck.w - 2 &&
              ny >= 0 &&
              ny < neck.h &&
              [-2, 2].every(
                (offset) =>
                  neck.pixels.data[
                    4 * (ny * neck.pixels.width + nx + offset) + 3
                  ] > 150,
              )
            )
              continue;
            for (let j = 0; j < 2 * S && y >= 0; j++, y--) {
              const i = 4 * (y * width + x);
              const amount = smooth((2 * S - j) / S);
              for (let k = 0; k < 3; k++)
                data[i + k] +=
                  amount * Math.min(0, [90, 23, 35][k] - data[i + k]);
            }
          }
        }),
    );
    c.restore();
    return jaw;
  };
}

// All angles are in degrees. The underside fades in after the initial lift.
const smooth = (x) => {
  const t = Math.min(1, Math.max(0, x));
  return t * t * (3 - 2 * t);
};

export function jawLift(p) {
  return smooth(p.pitch / 30) * (p.jawLift ?? 1);
}

export function reveal(p) {
  return smooth((p.pitch - 3) / 24) * (p.jawLift ?? 1);
}

// Match pixels in model space after both meshes have been projected.
// Fade the jaw ink only over the actual neck, shifting naturally with yaw
// so UP-LEFT and UP-RIGHT soften along the throat side while keeping the
// outer cheek line crisp.
export function softenContour(face, neck, amount, yaw = 0) {
  const { data, width } = face.pixels;
  const mask = neck.pixels;
  const left = Math.max(face.left, neck.left);
  const right = Math.min(face.left + face.w, neck.left + neck.w);
  const top = Math.max(face.top, neck.top);
  const bottom = Math.min(face.top + face.h, neck.top + neck.h);
  // Shift sampling bias slightly toward the throat side during diagonal lifts.
  const bias = Math.round(-yaw * 4);
  for (let y = top; y < bottom; y++) {
    for (let x = left; x < right; x++) {
      const i = 4 * ((y - face.top) * width + x - face.left);
      if (!data[i + 3] || data[i + 1] > 218) continue;
      const nx = x - neck.left;
      const j = 4 * ((y - neck.top) * mask.width + nx);
      const here = mask.data[j + 3] / 255;
      if (here < 0.15) continue;
      let support = 0;
      for (let dx = 2; dx <= 10; dx += 2) {
        const lx = x - dx + bias;
        const rx = x + dx + bias;
        if (lx < neck.left || rx >= neck.left + neck.w) break;
        const lj = 4 * ((y - neck.top) * mask.width + (lx - neck.left));
        const rj = 4 * ((y - neck.top) * mask.width + (rx - neck.left));
        support += Math.min(mask.data[lj + 3], mask.data[rj + 3]) / 255;
      }
      const fade =
        amount *
        smooth(support / 4.2) *
        here *
        smooth((218 - data[i + 1]) / 95) *
        0.95;
      data[i] += (248 - data[i]) * fade;
      data[i + 1] += (210 - data[i + 1]) * fade;
      data[i + 2] += (198 - data[i + 2]) * fade;
    }
  }
}

// The renderer clips this pass to the skinned neck. Keep the texture attached
// to the jaw, with only a fraction of its lateral travel at the throat.
export function paintUnderside(ctx, head, chin, p, texture, rig) {
  const t = reveal(p);
  if (!t) return;
  const yaw = p.yaw / 30;
  ctx.save();
  ctx.transform(...head);
  ctx.translate(chin[0] - yaw * 14, chin[1] + 2);
  ctx.rotate(0.18 * yaw);
  ctx.globalAlpha = t * (rig.chinPaint ?? 1);
  // Use only the painted part of the supplied 2048px registration sheet.
  if (texture) ctx.drawImage(texture, 753, 1085, 543, 276, -30, -15, 60, 31);
  ctx.scale(44, 24);
  const shade = ctx.createRadialGradient(0, -0.14, 0.05, 0, -0.14, 1.08);
  shade.addColorStop(0, '#b45d69');
  shade.addColorStop(0.52, '#cc7d86a8');
  shade.addColorStop(1, '#e2a39e00');
  ctx.fillStyle = shade;
  ctx.globalAlpha = Math.min(0.62, t * rig.shade * 0.44);
  ctx.fillRect(-1.2, -1.3, 2.4, 2.5);
  ctx.restore();
}

// Reserve an ink margin using the actual neck silhouette after projection.
// Both the uploaded patch and the soft shadow stay inside this contour.
export function traceNeck(tile) {
  const { data, width } = tile.pixels;
  const sides = [[], []];
  for (let y = 0; y < tile.h; y++) {
    const row = y * width;
    for (let side = 0; side < 2; side++) {
      const step = side ? -1 : 1;
      let x = side ? tile.w - 1 : 0;
      while (x >= 0 && x < tile.w && data[4 * (row + x) + 3] < 50) x += step;
      if (x < 0 || x >= tile.w) continue;
      sides[side].push([tile.left + x + 0.5 + 2.2 * step, tile.top + y + 0.5]);
      const fade = 1 - smooth((y - 38) / 26);
      if (!fade) continue;
      for (let j = 0; j < 3 && x >= 0 && x < tile.w; j++, x += step) {
        const i = 4 * (row + x);
        const ink = fade * [0.94, 0.84, 0.24][j];
        for (let k = 0; k < 3; k++)
          data[i + k] += ink * Math.min(0, [85, 24, 38][k] - data[i + k]);
      }
    }
  }
  return sides[0].concat(sides[1].reverse());
}

// Neutral → lift → left → right → open mouth → neutral.
export function liftPose(seconds) {
  const ease = (start, length) => smooth((seconds - start) / length);
  const yaw = 30 * (-ease(2, 1.3) + 2 * ease(3.5, 2) - ease(5.7, 1.3));
  return {
    pitch: 30 * (ease(0, 1.6) - ease(8.15, 1.75)),
    yaw,
    open: 0.8 * (ease(7, 0.5) - ease(7.55, 0.5)),
  };
}

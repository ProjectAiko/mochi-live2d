// All angles are in degrees. The underside fades in after the initial lift.
const smooth = (x) => {
  const t = Math.min(1, Math.max(0, x));
  return t * t * (3 - 2 * t);
};

export function jawLift(p) {
  return smooth(p.pitch / 30) * (p.jawLift ?? 1);
}

export function reveal(p) {
  return smooth((p.pitch - 3) / 24);
}

// Artwork coordinates before the face mesh is posed.
const CHIN_X = 874;
// Skin just above the chin, used when the face has no opaque pixels there.
const FALLBACK_SKIN = [253, 232, 220];
// Shades relative to the lit skin, so they follow each character's skin tone.
const THROAT_CORE = [0.71, 0.4, 0.48];
const THROAT_MID = [0.81, 0.54, 0.61];
const THROAT_EDGE = [0.89, 0.7, 0.72];
const shadeOf = (skin, ratio) => skin.map((v, i) => Math.round(v * ratio[i]));
const rgba = (color, alpha = 1) => `rgba(${color.join(', ')}, ${alpha})`;

export function sampleSkin(face, texture, makeCanvas, fromHead = (place) => place) {
  const w = 40, h = 12, [x, y] = fromHead([CHIN_X, 494]);
  const ctx = makeCanvas(w, h).getContext('2d');
  ctx.drawImage(texture, face.x - (x - w / 2), face.y - y);
  const { data } = ctx.getImageData(0, 0, w, h);
  const sum = [0, 0, 0];
  let count = 0;
  for (let i = 0; i < data.length; i += 4) {
    if (data[i + 3] < 250) continue;
    for (let k = 0; k < 3; k++) sum[k] += data[i + k];
    count++;
  }
  return count ? sum.map((v) => v / count) : FALLBACK_SKIN;
}

// Shadow the lifted jaw casts on the throat. The renderer clips it to the
// skinned neck. It follows only a fraction of the jaw's lateral travel.
export function shadeThroat(ctx, head, chin, p, rig, skin) {
  const t = reveal(p) * rig.jawShadow;
  if (!t) return;
  const yaw = p.yaw / 30;
  ctx.save();
  ctx.transform(...head);
  ctx.translate(chin[0] - yaw * 14, chin[1] + 2);
  ctx.rotate(0.18 * yaw);
  ctx.scale(44, 24);
  const shade = ctx.createRadialGradient(0, -0.14, 0.05, 0, -0.14, 1.08);
  shade.addColorStop(0, rgba(shadeOf(skin, THROAT_CORE)));
  shade.addColorStop(0.52, rgba(shadeOf(skin, THROAT_MID), 0.66));
  shade.addColorStop(1, rgba(shadeOf(skin, THROAT_EDGE), 0));
  ctx.fillStyle = shade;
  ctx.globalAlpha = Math.min(0.62, t * rig.shade * 0.44);
  ctx.fillRect(-1.2, -1.3, 2.4, 2.5);
  ctx.restore();
}

// Reserve an ink margin using the actual neck silhouette after projection.
// The soft shadow stays inside this contour.
export function traceNeck(tile, hasInk = true) {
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
      const fade = hasInk ? 1 - smooth((y - 38) / 26) : 0;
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

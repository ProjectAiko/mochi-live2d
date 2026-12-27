// Add soft colour to the existing skin in bind space, before the face mesh
// and the hair shadow. The edge is clipped by the original painted alpha.
// The colours were chosen for this skin. On any other one they are as much darker, and a face that is not covered by as much
// hair needs less of them.
const PAINTED_FOR = [253, 232, 220];
const LESS = 0.4;
function onSkin(color, skin) {
  const shades = [1, 3, 5].map((at, n) => {
    const shade = parseInt(color.slice(at, at + 2), 16);
    return Math.min(255, Math.round((shade * skin[n]) / PAINTED_FOR[n]));
  });
  return '#' + shades.map((shade) => shade.toString(16).padStart(2, '0')).join('');
}

/** `skin` is the colour of a face with other proportions than the one of the template, and `unit` is how large it is. */
export function shadeFace(ctx, p, rig, nose, skin = null, unit = 1) {
  const yaw = p.yaw / 30,
    pitch = p.pitch / 30;
  const strength = rig.shade * rig.depth * (skin ? LESS : 1);
  if (!strength || (!yaw && !pitch)) return;
  ctx.save();
  ctx.globalCompositeOperation = 'source-atop';
  function wash(x, y, w, h, color, amount) {
    if (amount <= 0) return;
    ctx.save();
    ctx.translate(x, y);
    ctx.scale(w, h);
    const g = ctx.createRadialGradient(0, 0, 0, 0, 0, 1);
    const shade = skin ? onSkin(color, skin) : color;
    g.addColorStop(0, shade);
    g.addColorStop(1, shade + '00');
    ctx.fillStyle = g;
    ctx.globalAlpha = Math.min(1, amount * strength);
    ctx.fillRect(-1, -1, 2, 2);
    ctx.restore();
  }
  const a = Math.abs(yaw);
  const d = Math.sign(yaw);
  const down = Math.max(0, -pitch);
  // Side plane at the near temple rolls out of the light, leaving a soft
  // strip of reflected light on the cheek below the eye.
  wash(874 - d * 112, 416, 90, 152, '#bb5969', 0.38 * a);
  wash(874 + d * 105, 423, 64, 112, '#af4658', 0.26 * a);
  wash(874 - d * 33, 452, 46, 31, '#fff8e5', 0.42 * a);
  // The lower plane catches less light when looking down.
  wash(874 - yaw * 32, 534, 125, 62, '#cf6572', 0.2 * a + 0.18 * down);
  wash(874, 359, 119, 83, '#be646e', 0.2 * down);
  // The nose layer supplies the ink and glint. Only add the soft cast shadow.
  if (nose?.visible !== false)
    wash(
      871 + 6 * yaw + (nose?.x || 0) / unit,
      448 + (nose?.y || 0) / unit,
      9,
      9,
      '#ce6264',
      0.15 * a + 0.09 * down,
    );
  ctx.restore();
}

// A single soft cast shadow clipped to the skinned neck. The underside
// takes over at high pitch. Do not paint an extra horizontal chin outline.
export function shadeJaw(ctx, head, [x, y], yaw, pitch, strength, amount = 0) {
  const a = strength * (1 - amount);
  if (!a) return;
  ctx.save();
  ctx.transform(...head);
  ctx.translate(x - 7 * yaw, y - 4);
  ctx.rotate(0.15 * yaw);
  ctx.scale(64, 33 + 6 * pitch);
  const shadow = ctx.createRadialGradient(0, 0, 0.06, 0, 0, 1);
  shadow.addColorStop(0, '#772431');
  shadow.addColorStop(0.52, '#99344392');
  shadow.addColorStop(1, '#b3485500');
  ctx.fillStyle = shadow;
  ctx.globalAlpha = Math.min(0.65, 0.48 * a);
  ctx.fillRect(-1, -1, 2, 2);
  ctx.restore();
}

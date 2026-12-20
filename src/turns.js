import { jawLift } from './chin.js';
import { skullRotation } from './skull.js';
import keys from '../assets/mochi/head-turns.json' with { type: 'json' };
export const turns = keys;
const clamp = (t) => Math.min(1, Math.max(-1, t));
const mix = (a, b, t) => a + (b - a) * t;
const basis = (t) => [(t * (t - 1)) / 2, 1 - t * t, (t * (t + 1)) / 2];
// Tensor product of the quadratics through -30, 0, +30 on each axis.
// The same weights drive both mesh vertices and the rigid attachments.
export function turnWeights(yaw, pitch) {
  const x = basis(clamp(yaw / 30)),
    y = basis(clamp(-pitch / 30));
  return y.flatMap((v) => x.map((u) => u * v));
}
const fields = ['crown', 'eye', 'nose', 'mouth', 'chin', 'edge', 'fringe'];
const scalars = ['slant', 'earTilt', 'spread', 'shoulder'];
export function blendTurn(yaw, pitch) {
  const w = turnWeights(yaw, pitch);
  const result = {};
  for (const k of fields) {
    let x = 0,
      y = 0;
    for (let i = 0; i < 9; i++) {
      x += w[i] * keys[i][k][0];
      y += w[i] * keys[i][k][1];
    }
    result[k] = [x, y];
  }
  for (const k of scalars)
    result[k] = keys.reduce((sum, q, i) => sum + w[i] * q[k], 0);
  return result;
}
// The model has a common topology across the nine poses. Each landmark
// describes the centre of its row. At the eye row use separate depth
// samples for the bridge, iris anchors and outer contour.
function displacement(k, x, y) {
  const dx = x - 874;
  const upper = clamp((y - 225) / 190);
  const lower = Math.max(0, clamp((y - 444) / 36));
  const jaw = Math.max(0, clamp((y - 480) / 42));
  const nose = Math.max(0, Math.min(1, (y - 415) / 29));
  const h = Math.max(0, upper);
  const eyeDistance = Math.min(1, Math.abs(dx) / 61);
  const outer = Math.max(0, Math.min(1, (Math.abs(dx) - 61) / 49));
  const centerX = mix(mix(k.nose[0], k.mouth[0], lower), k.chin[0], jaw);
  const midX = mix(k.eye[0], k.chin[0] * 0.76, jaw);
  const frontX = mix(mix(centerX, midX, eyeDistance), k.edge[0], outer);
  const centerY = mix(
    mix(mix(k.eye[1], k.nose[1], nose), k.mouth[1], lower),
    k.chin[1],
    jaw,
  );
  const edgeY = mix(k.edge[1], k.chin[1], jaw);
  const frontY =
    mix(centerY, edgeY, outer) + k.slant * clamp(dx / 61) * (1 - 0.8 * jaw);
  return [mix(k.crown[0], frontX, h), mix(k.crown[1], frontY, h)];
}
export function faceKeyforms(uv) {
  return keys.map((k) => uv.map(([x, y]) => displacement(k, x, y)));
}
// Lower edge (bind y) where the cheek widening fades on each side.
const NEAR_JAW_BOTTOM = 522;
const FAR_JAW_BOTTOM = 492;
function smooth(t) {
  const u = Math.max(0, Math.min(1, t));
  return u * u * (3 - 2 * u);
}
export function projectDelta(
  x,
  y,
  [u, v],
  p,
  depth,
  rotate = skullRotation(p),
) {
  const yaw = clamp(p.yaw / 30);
  const jaw = Math.max(0, clamp((y - 489) / 34));
  // Only the far half foreshortens. Squeezing the near half as well
  // pulled the near cheek inwards and turned the jaw into a diagonal.
  const farHalf = (x - 874) * yaw > 0 ? 1 : 0;
  const squeeze =
    0.098 * yaw * yaw * farHalf * Math.max(0, clamp((y - 220) / 155));
  // The near cheek widens across the zygoma and stays full down the
  // jaw line, so the near contour curves into the chin instead of being
  // cut diagonally. The far cheek still tucks in above the jaw. The term
  // vanishes at side 0 and yaw 0, so switching sides is continuous.
  const side = clamp((x - 874) / 82);
  const farSide = Math.max(0, side * yaw);
  const nearSide = Math.max(0, -side * yaw);
  const nearCheek =
    smooth((y - 380) / 76) * (1 - smooth((y - NEAR_JAW_BOTTOM) / 36));
  const mandible = smooth((y - 440) / 82);
  // The chin follows the lips; on the near side the jaw angle stays back,
  // while the near cheek rounds outward and the far jaw tapers cleanly.
  const nearJaw = Math.max(0, -side * Math.sign(yaw));
  const volume =
    yaw * 7.2 * mandible * (1 - nearJaw) * (1 - 0.35 * farSide) -
    yaw * 13.8 * nearCheek * nearSide;
  // Surface depth decays towards the temples and chin. Blend the rotated
  // surface with the nine drawn poses so their contours and expression
  // corrections remain usable on a single front-facing texture.
  const dx = x - 874,
    dy = y - 393;
  const z =
    78 *
    Math.cos((clamp(dx / 132) * Math.PI) / 2) *
    Math.cos((clamp(dy / 182) * Math.PI) / 2);
  const [du, dv] = rotate(dx, dy, z);
  const outerFade = 1 - 0.6 * smooth((Math.abs(dx) - 82) / 44);
  const round = 0.42 * outerFade;
  // Match the 9-axis reference silhouette: softly rounded chin when looking up,
  // crisper V-taper when looking down, and clean far-cheek narrowing on yaw.
  const pitch = clamp(p.pitch / 30);
  const absPitch = Math.abs(pitch);
  // Looking up rounds the V of the chin into the jaw. Ease it on a turn, where
  // a full curve would square off the near jaw.
  const t = jawLift(p);
  const curve = t * (1 - 0.5 * yaw * yaw);
  const jawCurve = smooth((y - 468) / 46) * (1 - smooth((y - 538) / 28));
  const chinSide = smooth(Math.abs(dx) / 68);
  const pitchRoundX =
    Math.sign(dx) * (pitch > 0 ? mix(1.8, 6.5, curve) : -0.6) * absPitch * jawCurve * chinSide;
  const chinTip =
    smooth((y - 492) / 30) * (1 - smooth((Math.abs(dx) - 10) / 46));
  const pitchRoundY = (pitch > 0 ? mix(-1.4, -5, curve) : 0.8) * absPitch * chinTip;
  const lateral = mix(u - dx * squeeze, du + 10 * yaw, round) + pitchRoundX;
  // Dampen the pitch-yaw cross slant outside the eye columns so diagonal
  // corners do not shear the temples and cheeks past the painted contour.
  const vRound = round * 0.72 * (1 - 0.35 * smooth((Math.abs(dx) - 66) / 44));
  // Lift the facial plane and round the tip into the jaw angles.
  const plane = smooth((y - 295) / 106) * (1 - smooth((Math.abs(dx) - 60) / 68));
  const tip = smooth((y - 482) / 42) * Math.exp(-(dx * dx) / 630);
  const jawSides = smooth((y - 466) / 43) * smooth(Math.abs(dx) / 34)
    * (1 - smooth((Math.abs(dx) - 52) / 44));
  const vertical = mix(v, dv, vRound) + pitchRoundY - t * 3.6 * plane
    - curve * (2.4 * plane + 2.6 * tip - 4.6 * jawSides);
  return [
    x + (lateral + volume) * depth,
    y + vertical - 10 * t * smooth((y - 480) / 42) * Math.exp(-dx * dx / 3000) + 3 * p.open * jaw * jaw * (3 - 2 * jaw),
  ];
}
export function localFace(x, y, p, depth) {
  return projectDelta(
    x,
    y,
    displacement(blendTurn(p.yaw, p.pitch), x, y),
    p,
    depth,
  );
}
export function blendVertices(uv, forms, p, depth) {
  const w = turnWeights(p.yaw, p.pitch);
  const rotate = skullRotation(p);
  return uv.map(([x, y], i) => {
    let u = 0,
      v = 0;
    for (let j = 0; j < 9; j++) {
      u += w[j] * forms[j][i][0];
      v += w[j] * forms[j][i][1];
    }
    return projectDelta(x, y, [u, v], p, depth, rotate);
  });
}
// One second per edge with a short hold at each key, returning to neutral.
export const tour = [4, 3, 0, 1, 2, 5, 8, 7, 6, 3, 4];
export const tourDuration = tour.length - 1;
export function tourAngles(time) {
  const t = Math.max(0, Math.min(time, tourDuration));
  const i = Math.min(Math.floor(t), tourDuration - 1);
  const a = keys[tour[i]],
    b = keys[tour[i + 1]];
  const f = Math.min(1, (t - i) / 0.82),
    v = f * f * (3 - 2 * f);
  return { yaw: mix(a.yaw, b.yaw, v), pitch: mix(a.pitch, b.pitch, v) };
}
// Yaw-only inspection loop. Each end pose is held briefly to check the silhouette.
export const sweepDuration = 6;
export function sweepYaw(seconds) {
  const t = seconds % sweepDuration;
  const amount = t < 3 ? t : t - 3;
  const progress = Math.min(1, Math.min(amount, 3 - amount) / 1.22);
  return (t < 3 ? -30 : 30) * progress * progress * (3 - 2 * progress);
}

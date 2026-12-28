import { scalpProjection, crownReveal } from './skull.js';
import { featureFrame, point } from './skeleton.js';
import { localFace } from './turns.js';
import { clamp } from './motion.js';
import { holdTemples } from './temples.js';

export const smooth = (v) => {
  const t = clamp(v, 0, 1);
  return t * t * (3 - 2 * t);
};
export function bend(curve, t) {
  const v = clamp(t, 0, 1),
    u = 1 - v;
  return (
    3 * u * u * v * curve[1] + 3 * u * v * v * curve[2] + v * v * v * curve[3]
  );
}

// Vertical swing of a hair group; older motion snapshots have none.
const REST = [0, 0, 0, 0];
export const liftOf = (motion, key) => motion.lift?.[key] ?? REST;

// All locations are in bind coordinates. The head bone applies roll once,
// after the changes in silhouette and depth have been resolved. `temples`
// tells how far the hair covers a face that is not the one of the template.
export function hairSurface(p, rig, turn, motion, temples = null) {
  const yaw = clamp(p.yaw / 30, -1, 1),
    q = yaw * rig.depth;
  const crownX = turn.crown[0] * rig.depth,
    crownY = turn.crown[1];
  const scalp = scalpProjection(p, rig);
  const part = turn.fringe[0] * rig.depth * 1.18;
  const top = turn.fringe[1] * 0.72;
  // Project the part and temples around a common cap. The part is in
  // front of the ear roots, and the tips clear the face at different depths.
  const cover = smooth(p.pitch / 24) * (rig.crownCover ?? 1);
  function slide(x, y) {
    const dx = x - 867;
    const length = smooth((y - 212) / 204);
    const lateral = clamp(dx / 165, -1, 1);
    const arc = 1 - 0.28 * lateral * lateral;
    const blend = 1 - smooth((y - 220) / 165);
    const [du, dv] = scalp(x, y);
    const along = (part + q * 6.8 * length) * arc;
    // Asymmetric 3D spherical perspective: far side foreshortens around the
    // brow while the near side stays softly open.
    const farSide = Math.max(0, lateral * Math.sign(yaw));
    const nearSide = Math.max(0, -lateral * Math.sign(yaw));
    const perspective =
      (0.036 + 0.012 * length + 0.145 * farSide - 0.032 * nearSide) *
      yaw *
      q *
      dx;
    // Gently clear the near eye without creasing the mid-fringe.
    const reveal = smooth((-dx * Math.sign(yaw) - 27) / 90);
    const opening = q * Math.abs(yaw) * length * reveal * 2.8;
    // Keep the top parting sealed while moving mid-to-tip bangs together
    // so pitch preserves natural fringe length instead of squashing/stretching.
    const partSeal = smooth((y - 198) / 46);
    const tipParallax = partSeal * (0.42 + 0.58 * smooth((y - 225) / 165));
    const fringeY = top * tipParallax;
    // Symmetric temple coverage during diagonal pitch-yaw turns.
    const overlap =
      0.85 *
      cover *
      smooth(Math.abs(yaw)) *
      rig.depth *
      smooth((-Math.sign(yaw) * dx - 18) / 80) *
      (1 - smooth((y - 275) / 120));
    return [
      x +
        crownX +
        du * blend +
        (along - perspective) * (1 - blend) -
        opening -
        Math.sign(yaw) * 3.5 * overlap,
      y +
        crownY +
        dv * blend -
        2.2 * overlap +
        fringeY +
        turn.slant * lateral * (0.22 + 0.50 * length) * (1 - blend) +
        q * yaw * (1.0 - 2.0 * lateral * lateral) * (1 - blend) -
        crownReveal(p, y),
    ];
  }
  // Match 9-axis reference: near side-lock opens cleanly along the cheek
  // while the far side-lock tucks snugly and foreshortens around the face edge.
  function tuck(side, y) {
    const d = side === 'R' ? -1 : 1;
    const near = Math.max(0, -d * yaw),
      far = Math.max(0, d * yaw);
    return smooth((y - 249) / 225) * (-d * (near * 5.2 - far * 4.0) - d * yaw * q * 2.2) * rig.depth;
  }
  const hold = temples && holdTemples(temples, p, rig, (side, x, y) => slide(x, y)[0] + tuck(side, y));
  function cap(x, y) {
    const [u, v] = slide(x, y);
    return hold ? [u + hold(x, y), v] : [u, v];
  }
  // Bind bangs to the moving cap while keeping the forehead shadow seated
  // closer to the face surface for natural depth parallax during turns.
  function fringe(x, y) {
    const [u, v] = cap(x, y);
    const t = clamp((y - 255) / 209, 0, 1);
    const tip = smooth((y - 303) / 121) * Math.exp(-(((x - 897) / 45) ** 2));
    const sweep = Math.max(0, yaw) ** 2 * rig.depth;
    return [
      u + bend(motion.bangs, t) - tip * 2.2 * sweep,
      v + bend(liftOf(motion, 'bangs'), t) - tip * 1.1 * sweep,
    ];
  }
  function fringeShadow(x, y) {
    const [fu, fv] = cap(x, y);
    const [lu, lv] = localFace(x, y, p, rig.depth);
    const t = clamp((y - 255) / 209, 0, 1);
    return [
      lu * 0.58 + fu * 0.42 + bend(motion.bangs, t) * 0.65,
      lv * 0.58 + fv * 0.42 + bend(liftOf(motion, 'bangs'), t) * 0.65,
    ];
  }
  function temple(side, x, y) {
    const [u, v] = cap(x, y);
    const d = side === 'R' ? -1 : 1;
    const strength = smooth((y - 249) / 225);
    const near = Math.max(0, -d * yaw),
      far = Math.max(0, d * yaw);
    const pitchShiftY = -clamp(p.pitch / 30, -1, 1) * 4.5 * strength;
    const along = (y - 275) / 545;
    const strand = bend(motion['side' + side], along);
    const bob = bend(liftOf(motion, 'side' + side), along);
    return [
      u + tuck(side, y) + strand,
      v + strength * (far * 2.2 - near * 2.0) + pitchShiftY + bob,
    ];
  }
  // The raised blossom cluster has a single mounting point. Preserve
  // petal thickness during both yaw and pitch while flat petals hug the cap.
  const [pinX, pinY] = cap(993, 310);
  const pitch = clamp(p.pitch / 30, -1, 1);
  const angle = 0.15 * Math.tanh((motion.flower?.[3] ?? 0) / 9);
  const cos = Math.cos(angle), sin = Math.sin(angle);
  function ornament(x, y) {
    const [u, v] = cap(x, y);
    if (x < 900) return [u, v];
    const far = Math.max(0, yaw);
    const weight = Math.min(1, 0.64 * yaw * yaw + 0.85 * pitch * pitch);
    const width = 1 - 0.16 * far * far * rig.depth;
    const height = 1 - 0.06 * pitch * pitch;
    const a = u + weight * (pinX + (x - 993) * width - u);
    const b = v + weight * (pinY + (y - 310) * height - v);
    if (!angle) return [a, b];
    const dx = a - pinX, dy = b - pinY;
    return [pinX + cos * dx - sin * dy, pinY + sin * dx + cos * dy];
  }
  return {
    scalp,
    bangs: fringe,
    shadow: fringeShadow,
    sideL: (x, y) => temple('L', x, y),
    sideR: (x, y) => temple('R', x, y),
    flower: ornament,
  };
}

// Perspective corrections in the feature's own tangent plane. Compositing
// before this step preserves the iris and mouth clipping boundaries.
// Mouth asymmetry at 30 degrees, in bind pixels.
const MOUTH_FAR_SHORTEN = 3.2;
const MOUTH_ARC_SHIFT = 1.8;
export function featureSurface(id, anchor, p, rig) {
  const eye = id === 'eyeL' || id === 'eyeR';
  const frame = featureFrame(anchor, p, rig, eye);
  const [cx, cy] = anchor;
  const yaw = clamp(p.yaw / 30, -1, 1);
  const q = yaw * rig.depth,
    amount = q * yaw;
  const pitch = clamp(p.pitch / 30, -1, 1);
  const d = id === 'eyeR' ? -1 : 1;
  const far = Math.max(0, d * yaw) ** 2 * rig.depth;
  const near = amount - far;
  // Match the tilted eye-line plane in diagonal turns and foreshorten
  // vertically with pitch so features stay seated on the face mesh.
  const diagSlope = pitch * q * 0.055;
  const pitchScale = 1 - 0.042 * pitch * pitch;
  return (x, y) => {
    const [u, vBase] = point(frame, x, y);
    const v = frame[5] + cy + (vBase - (frame[5] + cy)) * pitchScale;
    if (eye) {
      const corner = clamp((d * (x - cx)) / 43, -1.2, 1.2);
      const high = smooth((cy - y - 18) / 34);
      const lid = clamp((y - cy) / 23, -1, 1);
      // Compress the outer canthus more than the iris. Leave the inner
      // corner full, so that the pupil does not look pinched.
      const edge = smooth((corner + 0.05) / 1.1);
      const wrap =
        far * (3.8 + 5.2 * edge - 2.0 * high) + near * (4.6 - 1.6 * edge);
      const tilt =
        (far * (0.5 + 1.6 * edge) - near * (0.4 + 0.9 * edge)) *
        (1 - 0.35 * high);
      const curve = far * (-0.85 * lid - 1.3 * edge * lid) + near * (0.5 * lid);
      // Subtle eyelid arc shift when looking up or down.
      const lidArch =
        (1 - corner * corner * 0.45) *
        (1 - high) *
        (pitch < 0 ? -pitch * 0.555 * (1 - lid) : -pitch * 0.55 * (1 + lid));
      return [
        u - d * wrap,
        v +
          tilt +
          curve +
          high * (far * 1.6 - near * 1.6) +
          diagSlope * (x - cx) +
          lidArch,
      ];
    }
    if (id === 'nose') {
      const tip = Math.exp(-(((y - cy - 1) / 6) ** 2));
      const bridge = clamp((y - cy) / 13, -1, 1);
      return [u + q * (0.7 + 2.8 * tip + 2.6 * bridge), v + 0.8 * amount * tip];
    }
    const t = clamp((x - cx) / 24, -1, 1);
    const edge = t * t;
    const lip = clamp((y - cy) / 14, -1, 1);
    const openDamp = 1 - 0.45 * clamp(p.open ?? 0, 0, 1);
    const farT = Math.max(0, t * Math.sign(yaw));
    const nearT = Math.max(0, -t * Math.sign(yaw));
    // Keep the mouth centered on the facial midline while foreshortening
    // the far corner naturally and avoiding vertical shear when speaking.
    return [
      u -
        q * 1.6 * edge -
        Math.sign(yaw) * amount * (2.6 * farT - 0.55 * nearT),
      v +
        q * t * (0.95 - 0.25 * lip) * openDamp +
        amount * (0.45 * edge - 0.25 * lip) -
        0.65 * pitch * edge +
        diagSlope * 0.65 * (x - cx),
    ];
  };
}

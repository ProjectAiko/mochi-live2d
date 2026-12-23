import { clamp } from './motion.js';

// The picture is looked at in this size.
const W = 80;
const H = 60;
// A smaller patch of skin is no face.
const LEAST_SKIN = 35;
// So many pictures show the normal face.
const PICTURES = 12;

const brightness = (data, i) => 0.299 * data[i] + 0.587 * data[i + 1] + 0.114 * data[i + 2];

function isSkin(data, i) {
  const [r, g, b] = [data[i], data[i + 1], data[i + 2]];
  const cb = 128 - 0.168736 * r - 0.331264 * g + 0.5 * b;
  const cr = 128 + 0.5 * r - 0.418688 * g - 0.081312 * b;
  return brightness(data, i) > 52 && cb >= 76 && cb <= 128 && cr >= 132 && cr <= 176;
}

function skinOf(data) {
  const skin = new Uint8Array(W * H);
  for (let y = 4; y < H - 4; y++)
    for (let x = 6; x < W - 6; x++) if (isSkin(data, (y * W + x) * 4)) skin[y * W + x] = 1;
  return skin;
}

// Everything that hangs together with a place on the skin.
function patchAt(start, skin, seen, queue) {
  let head = 0,
    tail = 0,
    sx = 0,
    sy = 0,
    minX = W, maxX = 0, minY = H, maxY = 0;
  queue[tail++] = start;
  seen[start] = 1;
  while (head < tail) {
    const at = queue[head++],
      x = at % W,
      y = (at / W) | 0;
    sx += x;
    sy += y;
    minX = Math.min(minX, x);
    maxX = Math.max(maxX, x);
    minY = Math.min(minY, y);
    maxY = Math.max(maxY, y);
    for (const step of [-1, 1, -W, W]) {
      const next = at + step;
      if (next < 0 || next >= W * H || !skin[next] || seen[next]) continue;
      seen[next] = 1;
      queue[tail++] = next;
    }
  }
  return { count: tail, cx: sx / tail, cy: sy / tail, minX, maxX, minY, maxY };
}

// The largest patch near the middle. Hands and the background are elsewhere.
function findPatch(skin) {
  const seen = new Uint8Array(W * H),
    queue = new Int32Array(W * H);
  let best = null,
    most = 0;
  for (let y = 6; y < H - 6; y++) {
    for (let x = 8; x < W - 8; x++) {
      const start = y * W + x;
      if (!skin[start] || seen[start]) continue;
      const patch = patchAt(start, skin, seen, queue);
      if (patch.count < LEAST_SKIN) continue;
      const central = Math.exp(-(((patch.cx - W / 2) / 26) ** 2 + ((patch.cy - H / 2) / 22) ** 2)),
        score = patch.count * (0.4 + 0.6 * central);
      if (score <= most) continue;
      most = score;
      best = patch;
    }
  }
  return best;
}

function skinBrightness(data, skin, { minX, maxX, minY, maxY }) {
  let sum = 0,
    count = 0;
  for (let y = minY; y <= maxY; y++) {
    for (let x = minX; x <= maxX; x++) {
      if (!skin[y * W + x]) continue;
      sum += brightness(data, (y * W + x) * 4);
      count++;
    }
  }
  return count ? sum / count : 145;
}

// What is darker than the skin in a part of the face, and where it is.
function findDark(data, light, [x0, x1, y0, y1], share) {
  let weight = 0, sx = 0, sy = 0, dark = 0, total = 0,
    minX = W, maxX = 0, minY = H, maxY = 0;
  for (let y = Math.max(2, Math.floor(y0)); y <= Math.min(H - 2, Math.ceil(y1)); y++) {
    for (let x = Math.max(2, Math.floor(x0)); x <= Math.min(W - 2, Math.ceil(x1)); x++) {
      const value = brightness(data, (y * W + x) * 4),
        darker = light - value;
      total++;
      if (value < light * share) {
        dark++;
        minX = Math.min(minX, x);
        maxX = Math.max(maxX, x);
        minY = Math.min(minY, y);
        maxY = Math.max(maxY, y);
      }
      if (darker <= 12) continue;
      weight += darker;
      sx += x * darker;
      sy += y * darker;
    }
  }
  return {
    x: weight ? sx / weight : (x0 + x1) * 0.5,
    y: weight ? sy / weight : (y0 + y1) * 0.5,
    dark: total ? dark / total : 0.15,
    contrast: total ? weight / (total * Math.max(40, light)) : 0,
    aspect: maxX > minX ? (maxY - minY + 1) / (maxX - minX + 1) : 0.3,
  };
}

// Where an eye is from where it should be, by the size of the face.
function offsets([left, right], { cx, cy, bw, bh }) {
  const across = (eye, side) => (eye.x - (cx + side * bw * 0.21)) / Math.max(3, bw * 0.15),
    down = (eye) => (eye.y - (cy - bh * 0.12)) / Math.max(3, bh * 0.14);
  return {
    pupilX: (across(left, -1) + across(right, 1)) * 0.5,
    pupilY: (down(left) + down(right)) * 0.5,
  };
}

function faceIn(data) {
  const skin = skinOf(data),
    patch = findPatch(skin);
  if (!patch) return null;
  const { cx, cy } = patch,
    bw = clamp(patch.maxX - patch.minX, 14, 52),
    bh = clamp(patch.maxY - patch.minY, 16, 48),
    light = skinBrightness(data, skin, patch);
  const find = (x0, x1, y0, y1, share) =>
    findDark(data, light, [cx + bw * x0, cx + bw * x1, cy + bh * y0, cy + bh * y1], share);
  const eyeL = find(-0.36, -0.06, -0.26, 0.02, 0.78),
    eyeR = find(0.06, 0.36, -0.26, 0.02, 0.78),
    frown = find(-0.15, 0.15, -0.32, -0.1, 0.8),
    mouth = find(-0.22, 0.22, 0.14, 0.42, 0.74);
  const tilt = Math.atan2(eyeR.y - eyeL.y, Math.max(4, eyeR.x - eyeL.x)) * (180 / Math.PI);
  return {
    cx, cy, bw, bh, eyeL, eyeR, mouth,
    roll: clamp(tilt * 0.75, -12, 12),
    eyeLDark: eyeL.contrast,
    eyeRDark: eyeR.contrast,
    ...offsets([eyeL, eyeR], { cx, cy, bw, bh }),
    frownDark: frown.dark + frown.contrast * 0.7,
    mouthDark: mouth.dark + mouth.contrast * 0.6,
    mouthAspect: mouth.aspect,
  };
}

const COMPARED = ['cx', 'cy', 'eyeLDark', 'eyeRDark', 'pupilX', 'pupilY', 'frownDark', 'mouthDark'];

/**
 * Follows a face by its color and by what is dark in it. This knows much less
 * than the model, but it works while that loads and without a network.
 *
 * @param {(width: number, height: number) => HTMLCanvasElement} makeCanvas
 */
export function createOfflineTracker(makeCanvas) {
  const ctx = makeCanvas(W, H).getContext('2d', { willReadFrequently: true });
  let normal = null,
    pictures = 0,
    isOpen = false;

  function learn(seen) {
    pictures++;
    const before = normal ?? {};
    normal = Object.fromEntries(
      COMPARED.map((key) => [key, (before[key] ?? 0) + (seen[key] - (before[key] ?? 0)) / pictures]),
    );
  }

  // An open eye has a dark pupil, so an eye that gets lighter closes.
  function lidsOf(seen, { blinkSens, wink }) {
    const [left, right] = ['eyeLDark', 'eyeRDark'].map((key) => {
      const drop = (normal[key] - seen[key]) / Math.max(0.05, normal[key]);
      return clamp((drop - 0.14 / blinkSens) * 3.2 * blinkSens, 0, 1);
    });
    const blink = wink ? Math.min(left, right) : (left + right) / 2;
    return { blink, wink: wink ? left - blink : 0, winkL: wink ? right - blink : 0 };
  }

  // The inside of a mouth is dark.
  function mouthOf(seen, { mouthSens }) {
    const open = clamp((seen.mouthDark - normal.mouthDark - 0.075 / mouthSens) * 4.8 * mouthSens, 0, 1);
    isOpen = open >= (isOpen ? 0.08 : 0.16);
    return isOpen ? { open, round: open > 0.32 && seen.mouthAspect > 0.78 ? 1 : 0 } : { open: 0, round: 0 };
  }

  return {
    get isReady() {
      return pictures >= PICTURES;
    },
    restart() {
      normal = null;
      pictures = 0;
      isOpen = false;
    },
    /** What a picture of the camera shows, as in a mirror, or null without a face. */
    look(video) {
      ctx.save();
      ctx.translate(W, 0);
      ctx.scale(-1, 1);
      ctx.drawImage(video, 0, 0, W, H);
      ctx.restore();
      return faceIn(ctx.getImageData(0, 0, W, H).data);
    },
    /** The pose that belongs to it, or null while the normal face is missing. */
    step(seen, options) {
      if (pictures < PICTURES) {
        learn(seen);
        return null;
      }
      return {
        yaw: clamp(((seen.cx - normal.cx) / 13) * 28, -30, 30),
        pitch: clamp(((normal.cy - seen.cy) / 10) * 26, -30, 30),
        roll: seen.roll,
        gaze: clamp((seen.pupilX - normal.pupilX) * 2.2, -1, 1),
        gazeY: clamp((normal.pupilY - seen.pupilY) * 2.2, -1, 1),
        ...lidsOf(seen, options),
        happyEye: 0,
        ...mouthOf(seen, options),
        // Frowning makes it darker between the brows.
        brow: -clamp((seen.frownDark - normal.frownDark - 0.04) * 4.5, 0, 1),
      };
    },
  };
}

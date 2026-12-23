import { createCanvas } from '@napi-rs/canvas';

// The sides of a face the way MediaPipe has them, checked against the real
// model with a 3D head and with photos of people who wink. "Left" is the left
// of the person, in the names of the scores as well as in the landmarks. The
// camera picture is not mirrored, so there it is on the right.
const SIDES = {
  Left: {
    x: 0.1, toNose: -0.04, inner: 362, outer: 263, iris: 473,
    lids: [[386, 374], [385, 380], [387, 373]], brow: [336, 296, 334],
  },
  Right: {
    x: -0.1, toNose: 0.04, inner: 133, outer: 33, iris: 468,
    lids: [[159, 145], [158, 153], [160, 144]], brow: [107, 66, 105],
  },
};
// The camera picture is this much lower than wide.
const ASPECT = 0.75;
// Between the outer corners of the eyes, and across one eye.
const EYES = 0.28,
  EYE = 0.08;
// How far the lids are apart by the width of the eye, and how high the brows are
// by the distance of the eyes. Real people have about these.
export const OPEN = 0.28,
  SHUT = 0.045,
  BROW = 0.27;

// The landmarks that the editor looks at, in space: to the right of the camera
// picture, up, and towards the camera. The mouth and the look of the eyes are
// given like the numbers that the editor takes from them.
function faceOf({ lids = {}, brows = {}, mouth = {}, look = {}, nose = 0.5 }) {
  const points = new Map(),
    put = (id, x, y, z = 0) => points.set(id, [x, y, z]);
  put(1, nose - 0.5, 0, nose === 0.5 ? 0.1 : 0);
  put(10, 0, 0.22);
  put(152, 0, -0.22);
  put(234, -0.2, 0, -0.1);
  put(454, 0.2, 0, -0.1);
  const { gap = 0, width = 1, x = 0 } = mouth,
    low = -0.12;
  put(13, 0, low + (gap * EYES) / 2, 0.05);
  put(14, 0, low - (gap * EYES) / 2, 0.05);
  put(0, 0, low + 0.02 + (gap * EYES) / 2, 0.05);
  put(17, 0, low - 0.02 - (gap * EYES) / 2, 0.05);
  put(61, x - 0.08 * width, low, 0.02);
  put(291, x + 0.08 * width, low, 0.02);
  for (const [side, eye] of Object.entries(SIDES)) {
    const y = 0.06,
      opening = (lids[side] ?? OPEN) * EYE;
    put(eye.inner, eye.x + eye.toNose, y);
    put(eye.outer, eye.x - eye.toNose, y);
    eye.lids.forEach(([upper, lower], i) => {
      put(upper, eye.x + (i - 1) * 0.012, y + opening / 2);
      put(lower, eye.x + (i - 1) * 0.012, y - opening / 2);
    });
    put(eye.iris, eye.x + (look.x ?? 0) * EYE, y + (look.y ?? 0) * EYE);
    eye.brow.forEach((id, i) => put(id, eye.x + (i - 1) * 0.02, y + (brows[side] ?? BROW) * EYES, 0.02));
  }
  return points;
}

// Where the head points: a positive turn is to the left of the person, which is
// the right of the camera picture. `side` moves it to the left of the person.
// The numbers run down the columns.
function matrixOf({ turn = 0, side = 0 }) {
  const c = Math.cos((turn * Math.PI) / 180),
    s = Math.sin((turn * Math.PI) / 180);
  return [c, 0, -s, 0, 0, 1, 0, 0, s, 0, c, 0, side, 0, -40, 1];
}

// What the model sees of a face: turned with the head, from the top left corner
// of the picture, and with a depth that grows away from the camera.
export function seenOf(face = {}) {
  const matrix = matrixOf(face),
    points = Array.from({ length: 478 }, () => ({ x: 0.5, y: 0.5, z: 0 }));
  for (const [id, at] of faceOf(face)) {
    const [x, y, z] = [0, 1, 2].map((row) => at.reduce((sum, v, column) => sum + v * matrix[column * 4 + row], 0));
    points[id] = { x: 0.5 + x, y: 0.5 - y / ASPECT, z: -z };
  }
  return { points, scores: face.scores ?? {}, matrix: face.noMatrix ? undefined : matrix };
}

const SKIN = '#e0ac8c',
  DARK = '#2a1a14';

// A face for the camera, painted. The picture of a camera is not mirrored, so
// the left eye of the person is on the right.
export function paintFace({ x = 0, y = 0, shut = {}, mouth = 0, frown = false } = {}) {
  const canvas = createCanvas(320, 240),
    ctx = canvas.getContext('2d');
  ctx.fillStyle = '#5577aa';
  ctx.fillRect(0, 0, 320, 240);
  ctx.translate(160 + x, 120 + y);
  const oval = (color, cx, cy, rx, ry) => {
    ctx.fillStyle = color;
    ctx.beginPath();
    ctx.ellipse(cx, cy, rx, ry, 0, 0, Math.PI * 2);
    ctx.fill();
  };
  oval(SKIN, 0, 0, 72, 92);
  for (const [side, at] of [['Left', 30], ['Right', -30]]) oval(DARK, at, -22, 11, shut[side] ? 1.5 : 7);
  oval(DARK, 0, 50, 20, 2 + mouth);
  if (frown) oval(DARK, 0, -38, 12, 5);
  return canvas;
}

// What the editor needs from the browser for a camera that shows `seen.face`.
// Every camera that was opened ends up in `cameras`.
export function createCamera(seen, cameras = []) {
  const landmarker = {
    detectForVideo: (picture) => {
      seen.picture = picture;
      if (!seen.face) return { faceLandmarks: [], faceBlendshapes: [], facialTransformationMatrixes: [] };
      const { points, scores, matrix } = seenOf(seen.face);
      return {
        faceLandmarks: [points],
        faceBlendshapes: [
          { categories: Object.entries(scores).map(([categoryName, score]) => ({ categoryName, score })) },
        ],
        facialTransformationMatrixes: matrix ? [{ data: matrix }] : [],
      };
    },
  };
  async function getUserMedia({ video }) {
    const camera = {
      stopped: false,
      stop: () => (camera.stopped = true),
      asked: [video],
      applyConstraints: async (next) => void camera.asked.push(next),
    };
    cameras.push(camera);
    return { getTracks: () => [camera], getVideoTracks: () => [camera] };
  }
  return {
    performance,
    navigator: { mediaDevices: { getUserMedia } },
    importVision: async () => ({
      FilesetResolver: { forVisionTasks: async () => ({}) },
      FaceLandmarker: { createFromOptions: async () => landmarker },
    }),
  };
}

export function attachVideo(elements) {
  Object.assign(elements.camVideo, { readyState: 4, play: async () => {} });
  elements.camOverlay = createCanvas(320, 240);
}

// Lets the promises of an opening camera settle.
export const settle = () => new Promise((resolve) => setImmediate(resolve));

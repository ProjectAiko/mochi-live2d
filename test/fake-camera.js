import { createCanvas } from '@napi-rs/canvas';

// The sides of a face the way MediaPipe has them, checked against the real
// model with a 3D head and with photos of people who wink. "Left" is the left
// of the person, in the names of the scores as well as in the landmarks. The
// camera picture is not mirrored, so there it is on the right.
const SIDES = {
  Left: { x: 0.6, toNose: -0.04, inner: 362, outer: 263, lids: [386, 374], iris: 473, brow: 336 },
  Right: { x: 0.4, toNose: 0.04, inner: 133, outer: 33, lids: [159, 145], iris: 468, brow: 107 },
};
export const OPEN = 0.03,
  SHUT = 0.005,
  BROW = 0.06;

// The landmarks that the editor looks at, for a face from the front.
function landmarksOf({ lids = {}, brows = {}, nose = 0.5 }) {
  const points = Array.from({ length: 478 }, () => ({ x: 0.5, y: 0.5, z: 0 }));
  const put = (id, x, y) => (points[id] = { x, y, z: 0 });
  put(1, nose, 0.5);
  put(10, 0.5, 0.2);
  put(152, 0.5, 0.8);
  put(234, 0.3, 0.5);
  put(454, 0.7, 0.5);
  put(61, 0.42, 0.66);
  put(291, 0.58, 0.66);
  for (const [side, eye] of Object.entries(SIDES)) {
    const y = 0.42,
      opening = lids[side] ?? OPEN;
    put(eye.inner, eye.x + eye.toNose, y);
    put(eye.outer, eye.x - eye.toNose, y);
    put(eye.lids[0], eye.x, y - opening / 2);
    put(eye.lids[1], eye.x, y + opening / 2);
    put(eye.iris, eye.x, y);
    put(eye.brow, eye.x + eye.toNose, y - (brows[side] ?? BROW));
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

// What the editor needs from the browser for a camera that shows `seen.face`.
// Every camera that was opened ends up in `cameras`.
export function createCamera(seen, cameras = []) {
  const landmarker = {
    detectForVideo: () => ({
      faceLandmarks: seen.face ? [landmarksOf(seen.face)] : [],
      faceBlendshapes: [
        {
          categories: Object.entries(seen.face?.scores ?? {}).map(([categoryName, score]) => ({ categoryName, score })),
        },
      ],
      facialTransformationMatrixes: !seen.face || seen.face.noMatrix ? [] : [{ data: matrixOf(seen.face) }],
    }),
  };
  async function getUserMedia() {
    const camera = { stopped: false, stop: () => (camera.stopped = true) };
    cameras.push(camera);
    return { getTracks: () => [camera] };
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

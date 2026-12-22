import { clamp } from './motion.js';

// How far the camera pose moves the figure, in model pixels, and how much
// leaning towards the viewer enlarges it.
const SIDE = 140;
const RISE = 75;
const LEAN = 0.16;
const unit = (value) => clamp(value ?? 0, -1, 1);

// Full figure, bust, face and crown on the stage of the editor: width, height
// and first row of the model.
const STAGE = [
  [1260, 2336],
  [1260, 1370],
  [620, 665],
  [252, 200, 117],
];
const CENTRED = [0, 3];

export function stageCamera(view, w, h, pose, top) {
  const [width, height, originY = 0] = STAGE[view];
  const base = Math.min(w / width, (h - top) / height);
  const scale = base * (1 + unit(pose.bodyZ) * LEAN);
  const rest = CENTRED.includes(view) ? (h - top - scale * height) / 2 : 0;
  return {
    scale,
    tx: w / 2 + unit(pose.bodyX) * SIDE * base,
    ty: top + rest - unit(pose.bodyY) * RISE * base,
    originY,
  };
}

// The output lies over other pictures, so its edges show. A bust hangs from the
// top with room for the ears to rise, and is cut only by the lower edge. A full
// figure stands on the lower edge with room above for leaning in.
const FIGURE = 2336;
const HEADROOM = 40;
const OUTPUT = {
  full: { width: 1260, height: FIGURE * (1 + LEAN), stands: true },
  bust: { width: 1260, height: 1370 + HEADROOM },
  face: { width: 620, height: 665 + HEADROOM },
};

// The model row y appears at `camera.y + camera.scale * y`, and its middle
// column at `camera.x`.
export function outputCamera(view, w, h, pose) {
  const { width, height, stands } = OUTPUT[view];
  const base = Math.min(w / width, h / height);
  const scale = base * (1 + unit(pose.bodyZ) * LEAN);
  return {
    scale,
    x: w / 2 + unit(pose.bodyX) * SIDE * base,
    y: (stands ? h - scale * FIGURE : scale * HEADROOM) - unit(pose.bodyY) * RISE * base,
  };
}

export function mixCamera(from, to, amount) {
  const mix = (key) => from[key] * (1 - amount) + to[key] * amount;
  return { scale: mix('scale'), x: mix('x'), y: mix('y') };
}

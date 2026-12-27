import { clamp } from './motion.js';

// How far the camera pose moves the figure, in model pixels, and how much
// leaning towards the viewer enlarges it.
const SIDE = 140;
const RISE = 75;
const LEAN = 0.16;
const unit = (value) => clamp(value ?? 0, -1, 1);

// The output lies over other pictures, so its edges show. A bust hangs from the
// top with room for the ears to rise, and is cut only by the lower edge. A full
// figure stands on the lower edge with room above for leaning in.
const FIGURE = 2336;
const HEADROOM = 40;
const MIDDLE = 875;

// Full figure, bust, face and crown: the width, the height, the first row and
// the middle column of the model that are seen.
const SHOTS = {
  stage: [
    { width: 1260, height: FIGURE, top: 0, middle: MIDDLE },
    { width: 1260, height: 1370, top: 0, middle: MIDDLE },
    { width: 620, height: 665, top: 0, middle: MIDDLE },
    { width: 252, height: 200, top: 117, middle: MIDDLE },
  ],
  headroom: HEADROOM,
  thumbnail: { width: 920, height: 1100, top: 20, middle: MIDDLE },
};
// No shot is lower than so many pixels.
const LOWEST = 40;
const CENTRED = [0, 3];
const VIEWS = ['full', 'bust', 'face'];

/**
 * What the camera looks at. A character with other proportions than the template has its head and shoulders somewhere else.
 * @param {object} model see `fitDoc`
 */
export function shotsOf({ frame, joints, parts }) {
  if (!frame) return SHOTS;
  const { head, body } = frame, [full, bust, face, crown] = SHOTS.stage, middle = joints.middle;
  const rowOf = (part, row) => clamp(part.from(0, row)[1], 0, FIGURE);
  const around = (shot, top, end) => {
    const height = Math.max(LOWEST, end - top);
    return { width: (height * shot.width) / shot.height, height, top, middle };
  };
  // What is above the highest part is empty.
  const highest = Math.min(...parts.filter(({ missing }) => !missing).map(({ y }) => y)),
    first = Math.max(rowOf(head, 0), highest - HEADROOM * head.scale);
  return {
    stage: [
      full, around(bust, first, Math.max(rowOf(body, bust.height), rowOf(head, face.height))),
      around(face, first, rowOf(head, face.height)),
      around(crown, rowOf(head, crown.top), rowOf(head, crown.top + crown.height)),
    ],
    headroom: HEADROOM * head.scale,
    thumbnail: around(SHOTS.thumbnail, first, Math.max(rowOf(body, 1100), rowOf(head, face.height))),
  };
}

export function stageCamera(view, w, h, pose, top, shots = SHOTS) {
  const { width, height, top: originY, middle: originX } = shots.stage[view];
  const base = Math.min(w / width, (h - top) / height);
  const scale = base * (1 + unit(pose.bodyZ) * LEAN);
  const rest = CENTRED.includes(view) ? (h - top - scale * height) / 2 : 0;
  return {
    scale,
    tx: w / 2 + unit(pose.bodyX) * SIDE * base,
    ty: top + rest - unit(pose.bodyY) * RISE * base,
    originX,
    originY,
  };
}

/** The camera of the stage, but closer, with a place in the middle unless something beyond the edges would come into view. */
export function closeUp(camera, [x, y], zoom, w, h) {
  const put = (place, origin, start, size) => {
    const middle = clamp(start + (place - origin) * camera.scale, size / zoom / 2, size - size / zoom / 2);
    return size / 2 + (start - middle) * zoom;
  };
  return {
    ...camera, scale: camera.scale * zoom, tx: put(x, camera.originX, camera.tx, w), ty: put(y, camera.originY, camera.ty, h),
  };
}

// The model row y appears at `camera.y + camera.scale * y`, and its middle
// column at `camera.x`.
export function outputCamera(view, w, h, pose, shots = SHOTS) {
  const stands = view === 'full', { width, height, top, middle } = shots.stage[VIEWS.indexOf(view)];
  const base = Math.min(w / width, h / (stands ? height * (1 + LEAN) : height + shots.headroom));
  const scale = base * (1 + unit(pose.bodyZ) * LEAN);
  return {
    scale,
    x: w / 2 - scale * (middle - MIDDLE) + unit(pose.bodyX) * SIDE * base,
    y: (stands ? h - scale * FIGURE : scale * (shots.headroom - top)) - unit(pose.bodyY) * RISE * base,
  };
}

export function mixCamera(from, to, amount) {
  const mix = (key) => from[key] * (1 - amount) + to[key] * amount;
  return { scale: mix('scale'), x: mix('x'), y: mix('y') };
}

import { clamp } from './motion.js';
import { vowelOf } from './vowels.js';

// Outlines among the landmarks of the model. Left and right are those of the
// person, and the picture is shown as in a mirror.
const OVAL = [
  10, 338, 297, 332, 284, 251, 389, 356, 454, 323, 361, 288, 397, 365, 379, 378, 400, 377, 152, 148, 176, 149, 150,
  136, 172, 58, 132, 93, 234, 127, 162, 21, 54, 103, 67, 109,
];
const LIPS = [61, 146, 91, 181, 84, 17, 314, 405, 321, 375, 291, 409, 270, 269, 267, 0, 37, 39, 40, 185];
const INNER_LIPS = [78, 191, 80, 81, 82, 13, 312, 311, 310, 415, 308, 324, 318, 402, 317, 14, 87, 178, 88, 95];
const BROWS = [[70, 63, 105, 66, 107], [336, 296, 334, 293, 300]];
const IRISES = [468, 473];
const EYES = {
  Left: { outline: [362, 385, 387, 263, 373, 380], tagAt: -24, color: '#f4b860', tag: 'cam.tagEyeL', meter: 'cam.meterEyeL' },
  Right: { outline: [33, 160, 158, 133, 153, 144], tagAt: 2, color: '#fbbf24', tag: 'cam.tagEyeR', meter: 'cam.meterEyeR' },
};
// Shoulder, elbow and wrist of both arms among the landmarks of the body. Those
// that are less certain than this are not there.
const SHOULDERS = [11, 12];
const ARMS = [[11, 13, 15], [12, 14, 16]];
const LEAST = 0.5;
// The thumb and the fingers of a hand, and the palm between them.
const FINGERS = [[0, 1, 2, 3, 4], [5, 6, 7, 8], [9, 10, 11, 12], [13, 14, 15, 16], [17, 18, 19, 20], [0, 5, 9, 13, 17, 0]];
// A face that is narrower than this on the canvas would hide behind the names of
// its eyes. The meters have them as well.
const ROOMY = 70;
const FACE = '#2dd4bf',
  BODY = '#60a5fa',
  MOUTH = '#ff6b9d',
  TEETH = 'rgba(255, 230, 240, 0.85)',
  BROW = '#a78bfa',
  ANGRY = '#f97316',
  PUPIL = '#f4b860',
  GAZE = '#38bdf8',
  SHADE = 'rgba(15, 11, 22, 0.78)',
  EMPTY = 'rgba(255, 255, 255, 0.18)';
// The size of the picture that the offline tracker looks at.
const OFFLINE = { width: 80, height: 60 };

const lidsOf = ({ blink, wink, winkL }) => ({ Left: blink + wink, Right: blink + winkL });
const angerOf = ({ brow }) => Math.max(0, -brow);

// The part of the canvas that the picture covers. One of another shape leaves bars.
function frameOf({ width, height }, aspect) {
  const across = Math.min(width, height / aspect),
    down = across * aspect;
  return { left: (width - across) / 2, top: (height - down) / 2, across, down };
}

// From a place in the picture to the one in its mirror on the canvas.
function mirrorOn(canvas, aspect) {
  const { left, top, across, down } = frameOf(canvas, aspect);
  return ({ x, y }) => [left + (1 - x) * across, top + y * down];
}

function drawTag(ctx, text, x, y, color) {
  ctx.font = 'bold 10px -apple-system, sans-serif';
  const width = ctx.measureText(text).width + 6,
    left = clamp(x, 2, ctx.canvas.width - width - 2),
    bottom = clamp(y, 12, ctx.canvas.height - 2);
  ctx.fillStyle = SHADE;
  ctx.fillRect(left, bottom - 11, width, 13);
  ctx.fillStyle = color;
  ctx.fillText(text, left + 3, bottom - 1);
}

function drawLine(ctx, points, color, width, isClosed = true) {
  ctx.beginPath();
  for (const [x, y] of points) ctx.lineTo(x, y);
  if (isClosed) ctx.closePath();
  ctx.strokeStyle = color;
  ctx.lineWidth = width;
  ctx.stroke();
}

function drawBox(ctx, [x, y, width, height], color, line) {
  ctx.strokeStyle = color;
  ctx.lineWidth = line;
  ctx.strokeRect(x, y, width, height);
}

function drawDot(ctx, x, y, radius, color) {
  ctx.fillStyle = color;
  ctx.beginPath();
  ctx.arc(x, y, radius, 0, Math.PI * 2);
  ctx.fill();
}

function drawMeters(ctx, pose, tr) {
  const lids = lidsOf(pose),
    bottom = ctx.canvas.height;
  const meters = [
    ...Object.entries(EYES).map(([side, { meter, color }]) => [meter, lids[side], color]),
    ['cam.meterMouth', pose.open, MOUTH],
    ['cam.meterAngry', angerOf(pose), ANGRY],
  ];
  for (const [i, [key, value, color]] of meters.entries()) {
    const x = 4 + i * 78;
    ctx.fillStyle = SHADE;
    ctx.fillRect(x, bottom - 18, 74, 14);
    ctx.fillStyle = color;
    ctx.font = 'bold 9px -apple-system, sans-serif';
    ctx.fillText(tr(key), x + 3, bottom - 8);
    ctx.fillStyle = EMPTY;
    ctx.fillRect(x + 25, bottom - 13, 45, 5);
    ctx.fillStyle = color;
    ctx.fillRect(x + 25, bottom - 13, 45 * clamp(value, 0, 1), 5);
  }
}

// The name of what the face does.
function faceTag({ cheekPuff, eyeWide }) {
  if (cheekPuff > 0.35) return 'cam.tagPuff';
  return eyeWide > 0.4 ? 'cam.tagWide' : 'cam.tagFace';
}

// And of what the mouth does: a vowel while it is open.
function mouthTag(pose) {
  const vowel = vowelOf(pose);
  if (vowel) return 'cam.tagMouth' + vowel.toUpperCase();
  if (pose.cheekPuff > 0.35) return 'cam.tagMouthPuff';
  if (pose.mouthForm > 0.3) return 'cam.tagMouthSmile';
  if (pose.mouthForm < -0.3) return 'cam.tagMouthFrown';
  return pose.mouthW < -0.3 ? 'cam.tagMouthPout' : 'cam.tagMouthClosed';
}

/**
 * Marks what the model found in the picture, and what comes of it.
 *
 * @param {CanvasRenderingContext2D} ctx lies over the picture of the camera
 * @param {{ x: number, y: number }[]} landmarks
 * @param {Record<string, number>} pose
 * @param {(key: string) => string} tr
 * @param {number} aspect the height of the picture by its width
 */
export function drawFace(ctx, landmarks, pose, tr, aspect) {
  const place = mirrorOn(ctx.canvas, aspect),
    at = (id) => place(landmarks[id]);
  const oval = OVAL.map(at),
    [xs, ys] = [0, 1].map((axis) => oval.map((point) => point[axis])),
    [left, top] = [Math.min(...xs), Math.min(...ys)],
    [width, height] = [Math.max(...xs) - left, Math.max(...ys) - top];
  drawBox(ctx, [left, top, width, height], 'rgba(45, 212, 191, 0.55)', 1.2);
  drawLine(ctx, oval, FACE, 1.4);
  drawTag(ctx, tr(faceTag(pose)), left, top - 2, FACE);

  for (const brow of BROWS) drawLine(ctx, brow.map(at), pose.brow < -0.35 ? ANGRY : BROW, 1.8, false);
  for (const { outline, color } of Object.values(EYES)) drawLine(ctx, outline.map(at), color, 1.8);
  for (const id of IRISES) {
    if (!landmarks[id]) continue;
    const [x, y] = at(id);
    drawLine(ctx, [[x, y], [x + pose.gaze * 11, y - pose.gazeY * 8]], GAZE, 1.6, false);
    drawDot(ctx, x, y, 2.6, PUPIL);
  }
  for (const { outline, tagAt, color, tag } of width < ROOMY ? [] : Object.values(EYES))
    drawTag(ctx, tr(tag), at(outline[0])[0] + tagAt, at(outline[1])[1] - 5, color);

  const lips = LIPS.map(at);
  drawLine(ctx, lips, MOUTH, 1.8);
  drawLine(ctx, INNER_LIPS.map(at), TEETH, 1.2);
  drawTag(ctx, tr(mouthTag(pose)), Math.max(...lips.map(([x]) => x)) + 3, lips[0][1] + 4, MOUTH);
  drawMeters(ctx, pose, tr);
}

/**
 * The same for what the offline tracker found.
 *
 * @param {CanvasRenderingContext2D} ctx
 * @param {ReturnType<ReturnType<typeof import('./tracking-offline.js').createOfflineTracker>['look']>} seen
 * @param {Record<string, number>} pose
 * @param {(key: string) => string} tr
 * @param {number} aspect the height of the picture by its width
 */
export function drawOffline(ctx, seen, pose, tr, aspect) {
  const frame = frameOf(ctx.canvas, aspect),
    across = frame.across / OFFLINE.width,
    down = frame.down / OFFLINE.height,
    width = seen.bw * across,
    height = seen.bh * down,
    left = frame.left + (seen.cx - seen.bw * 0.5) * across,
    top = frame.top + (seen.cy - seen.bh * 0.5) * down;
  // A box around a place in the face, with its middle.
  const around = (place, w, h) => {
    const [x, y] = [frame.left + place.x * across, frame.top + place.y * down];
    return { x, y, box: [x - w / 2, y - h / 2, w, h] };
  };
  drawBox(ctx, [left, top, width, height], FACE, 1.8);
  drawTag(ctx, tr('cam.tagFace'), left, top - 2, FACE);

  const lids = lidsOf(pose);
  for (const [side, eye] of [['Left', seen.eyeL], ['Right', seen.eyeR]]) {
    const { color, tag } = EYES[side],
      open = Math.max(5, height * 0.14 * (1 - lids[side] * 0.78)),
      { x, y, box } = around(eye, Math.max(18, width * 0.24), open);
    drawBox(ctx, box, color, 1.6);
    drawDot(ctx, x, y, 2.5, color);
    drawTag(ctx, tr(tag), box[0], box[1] - 2, color);
  }
  const mouth = around(seen.mouth, Math.max(24, width * 0.34), Math.max(10, height * (0.12 + pose.open * 0.2)));
  drawBox(ctx, mouth.box, MOUTH, 1.8);
  drawTag(ctx, tr('cam.tagMouth'), mouth.box[0] + mouth.box[2] + 3, mouth.y + 4, MOUTH);
  drawMeters(ctx, pose, tr);
}

/**
 * The shoulders and the arms, as far as they can be seen.
 *
 * @param {CanvasRenderingContext2D} ctx
 * @param {{ x: number, y: number, visibility: number }[]} points
 * @param {number} aspect the height of the picture by its width
 * @param {boolean} hasArms whether the character follows the arms as well
 */
export function drawBody(ctx, points, aspect, hasArms = true) {
  const place = mirrorOn(ctx.canvas, aspect);
  for (const joints of [SHOULDERS, ...(hasArms ? ARMS : [])]) {
    const hidden = joints.findIndex((id) => points[id].visibility < LEAST),
      seen = (hidden < 0 ? joints : joints.slice(0, hidden)).map((id) => place(points[id]));
    drawLine(ctx, seen, BODY, 2.4, false);
    for (const [x, y] of seen) drawDot(ctx, x, y, 3, BODY);
  }
}

/**
 * The hands, finger by finger.
 *
 * @param {CanvasRenderingContext2D} ctx
 * @param {{ x: number, y: number }[][]} hands the landmarks of each one
 * @param {number} aspect the height of the picture by its width
 */
export function drawHands(ctx, hands, aspect) {
  const place = mirrorOn(ctx.canvas, aspect);
  for (const points of hands)
    for (const joints of FINGERS) drawLine(ctx, joints.map((id) => place(points[id])), BODY, 1.4, false);
}

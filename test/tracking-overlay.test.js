import test from 'node:test';
import assert from 'node:assert/strict';
import { createCanvas } from '@napi-rs/canvas';
import { drawBody, drawFace, drawHands, drawOffline } from '../src/tracking-overlay.js';
import { bodySeen } from './fake-body.js';
import { seenOf } from './fake-camera.js';
import { handSeen } from './fake-hand.js';

const REST = {
  gaze: 0, gazeY: 0, blink: 0, wink: 0, winkL: 0, eyeWide: 0, open: 0, round: 0,
  mouthForm: 0, mouthW: 0, cheekPuff: 0, brow: 0,
};

// What is written over the picture of a camera, and where the marks are. The
// words themselves are short, so that none of them covers a mark.
function mark(draw, seen, pose = {}, aspect = 0.75) {
  const canvas = createCanvas(320, 240),
    texts = [];
  draw(canvas.getContext('2d'), seen, { ...REST, ...pose }, (key) => (texts.push(key.replace('cam.', '')), '-'), aspect);
  const { data } = canvas.getContext('2d').getImageData(0, 0, 320, 240);
  const has = (x0, x1, y0, y1, [r, g, b]) => {
    for (let y = y0; y < y1; y++)
      for (let x = x0; x < x1; x++) {
        const i = (y * 320 + x) * 4;
        if (Math.hypot(data[i] - r, data[i + 1] - g, data[i + 2] - b) < 40 && data[i + 3] > 200) return true;
      }
    return false;
  };
  return { texts, has };
}
const face = (pose) => mark(drawFace, seenOf().points, pose);

test('The tag at the mouth names the vowel, or what a closed mouth does', () => {
  for (const [tag, pose] of [
    ['tagMouthA', { open: 0.9 }],
    ['tagMouthI', { open: 0.3, mouthW: 0.8 }],
    ['tagMouthU', { open: 0.2, round: 1, mouthW: -1 }],
    ['tagMouthE', { open: 0.5 }],
    ['tagMouthO', { open: 0.8, round: 1 }],
    ['tagMouthPuff', { cheekPuff: 0.6 }],
    ['tagMouthSmile', { mouthForm: 0.6 }],
    ['tagMouthFrown', { mouthForm: -0.6 }],
    ['tagMouthPout', { mouthW: -0.6 }],
    ['tagMouthClosed', {}],
  ])
    assert.deepEqual(face(pose).texts.filter((text) => text.startsWith('tagMouth')), [tag]);
});

test('The tag at the face tells about full cheeks and surprise', () => {
  assert.equal(face().texts[0], 'tagFace');
  assert.equal(face({ cheekPuff: 0.6 }).texts[0], 'tagPuff');
  assert.equal(face({ eyeWide: 0.6 }).texts[0], 'tagWide');
});

const AMBER = [244, 184, 96],
  VIOLET = [167, 139, 250],
  ORANGE = [249, 115, 22];

test('The left eye of the person is on the left, with a meter of its own', () => {
  // The bars start behind their names at the lower edge.
  assert.equal(face({ wink: 1 }).has(60, 74, 227, 231, AMBER), true);
  assert.equal(face({ winkL: 1 }).has(60, 74, 227, 231, AMBER), false);
  const { texts } = face();
  assert.deepEqual(texts.filter((text) => /Eye[LR]$/.test(text)), ['tagEyeL', 'tagEyeR', 'meterEyeL', 'meterEyeR']);
});

test('Angry brows change their color', () => {
  assert.equal(face().has(0, 320, 40, 110, VIOLET), true);
  assert.equal(face({ brow: -1 }).has(0, 320, 40, 110, VIOLET), false);
  assert.equal(face({ brow: -1 }).has(0, 320, 40, 110, ORANGE), true);
});

test('A face far away has no room for the names of its eyes, which the meters tell as well', () => {
  const { points } = seenOf(),
    away = (scale) => points.map((point) => ({ ...point, x: 0.5 + (point.x - 0.5) * scale, y: 0.5 + (point.y - 0.5) * scale }));
  const names = (scale) => mark(drawFace, away(scale)).texts.filter((text) => /^tag/.test(text));
  assert.deepEqual(names(1), ['tagFace', 'tagEyeL', 'tagEyeR', 'tagMouthClosed']);
  assert.deepEqual(names(0.3), ['tagFace', 'tagMouthClosed']);
  assert.deepEqual(mark(drawFace, away(0.3)).texts.slice(-4), ['meterEyeL', 'meterEyeR', 'meterMouth', 'meterAngry']);
});

test('Without irises and without the model the rest is still marked', () => {
  const points = seenOf().points.slice(0, 468);
  assert.ok(mark(drawFace, points).texts.includes('tagEyeL'));
  const seen = { cx: 40, cy: 30, bw: 36, bh: 46, eyeL: { x: 32, y: 25 }, eyeR: { x: 48, y: 25 }, mouth: { x: 40, y: 42 } };
  const { texts, has } = mark(drawOffline, seen, { open: 0.5, wink: 1 });
  assert.deepEqual(texts, ['tagFace', 'tagEyeL', 'tagEyeR', 'tagMouth', 'meterEyeL', 'meterEyeR', 'meterMouth', 'meterAngry']);
  assert.equal(has(126, 130, 98, 102, AMBER), true);
});

// A picture that is wider or higher than the canvas is shown as a whole.
test('The marks stay on a picture that leaves bars at its sides', () => {
  const TEAL = [45, 212, 191];
  const [xs, ys] = [0, 1].map((axis) => {
    const at = { x: 0.5, y: 0.5 };
    return Array.from({ length: 478 }, (_, id) => ({ ...at, [axis ? 'y' : 'x']: id === 10 ? 0 : id === 152 ? 1 : 0.5 }));
  });
  // From one edge of the picture to the other: all of the canvas, or up to a bar.
  for (const [points, aspect, box] of [
    [xs, 9 / 16, [0, 4, 115, 125]], [ys, 9 / 16, [150, 170, 26, 34]],
    [xs, 4 / 3, [66, 74, 115, 125]], [ys, 4 / 3, [150, 170, 0, 4]],
  ]) {
    const { has } = mark(drawFace, points, {}, aspect);
    assert.equal(has(...box, TEAL), true, `${aspect}: ${box}`);
  }
  // The name of the mark is right above it.
  assert.equal(mark(drawFace, ys, {}, 9 / 16).has(150, 170, 0, 14, TEAL), false);
  const seen = { cx: 40, cy: 30, bw: 40, bh: 60, eyeL: { x: 32, y: 25 }, eyeR: { x: 48, y: 25 }, mouth: { x: 40, y: 42 } };
  const { has } = mark(drawOffline, seen, {}, 9 / 16);
  assert.equal(has(100, 220, 28, 32, TEAL), true);
  assert.equal(has(100, 220, 0, 4, TEAL), false);
});

const BLUE = [96, 165, 250];

test('The arms of the body are marked where they are in the mirror, as far as they can be seen', () => {
  const show = (body, hasArms) => {
    const canvas = createCanvas(320, 240);
    drawBody(canvas.getContext('2d'), bodySeen({ size: 0.2, y: 0.9, ...body }), 0.75, hasArms);
    const { data } = canvas.getContext('2d').getImageData(0, 0, 320, 240);
    // How many dots of the line there are from one side to the other.
    return (x0, x1) => {
      let count = 0;
      for (let y = 0; y < 240; y++)
        for (let x = x0; x < x1; x++) {
          const i = (y * 320 + x) * 4;
          if (Math.hypot(data[i] - BLUE[0], data[i + 1] - BLUE[1], data[i + 2] - BLUE[2]) < 40 && data[i + 3] > 200) count++;
        }
      return count;
    };
  };
  const raised = show({ arms: { Left: { upper: 90 } } });
  assert.ok(raised(40, 100) > 50, 'the left arm is on the left');
  assert.equal(raised(220, 280), 0);
  assert.ok(raised(130, 190) > 50, 'the line of the shoulders');
  const hidden = show({ arms: { Left: { upper: 90 } }, unseen: ['Left wrist'] });
  assert.equal(hidden(40, 75), 0, 'a hand that nobody sees');
  assert.ok(hidden(85, 110) > 20);
  assert.equal(show({ arms: { Left: { upper: 90 } }, unseen: ['Left elbow', 'Left wrist'] })(40, 110), 0);
  const without = show({ arms: { Left: { upper: 90 } } }, false);
  assert.equal(without(40, 110), 0, 'an arm that nobody asked for');
  assert.ok(without(130, 190) > 50, 'the shoulders without it');
});

test('A hand is marked finger by finger where it is in the mirror', () => {
  const canvas = createCanvas(320, 240),
    ctx = canvas.getContext('2d');
  drawHands(ctx, [handSeen({ at: { x: 0.8, y: 0.8 } }).points], 0.75);
  const lines = (x, y, width, height) => {
    const { data } = ctx.getImageData(x, y, width, height);
    return Array.from({ length: width * height }, (_, i) => data[i * 4 + 3]).filter((alpha) => alpha > 100).length;
  };
  assert.ok(lines(20, 90, 90, 110) > 100);
  assert.equal(lines(160, 0, 160, 240), 0);
  drawHands(ctx, [], 0.75);
});

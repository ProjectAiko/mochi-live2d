import test from 'node:test';
import assert from 'node:assert/strict';
import { createCanvas } from '@napi-rs/canvas';
import { drawFace, drawOffline } from '../src/tracking-overlay.js';
import { seenOf } from './fake-camera.js';

const REST = {
  gaze: 0, gazeY: 0, blink: 0, wink: 0, winkL: 0, eyeWide: 0, open: 0, round: 0,
  mouthForm: 0, mouthW: 0, cheekPuff: 0, brow: 0,
};

// What is written over the picture of a camera, and where the marks are. The
// words themselves are short, so that none of them covers a mark.
function mark(draw, seen, pose = {}) {
  const canvas = createCanvas(320, 240),
    texts = [];
  draw(canvas.getContext('2d'), seen, { ...REST, ...pose }, (key) => (texts.push(key.replace('cam.', '')), '-'));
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

test('Without irises and without the model the rest is still marked', () => {
  const points = seenOf().points.slice(0, 468);
  assert.ok(mark(drawFace, points).texts.includes('tagEyeL'));
  const seen = { cx: 40, cy: 30, bw: 36, bh: 46, eyeL: { x: 32, y: 25 }, eyeR: { x: 48, y: 25 }, mouth: { x: 40, y: 42 } };
  const { texts, has } = mark(drawOffline, seen, { open: 0.5, wink: 1 });
  assert.deepEqual(texts, ['tagFace', 'tagEyeL', 'tagEyeR', 'tagMouth', 'meterEyeL', 'meterEyeR', 'meterMouth', 'meterAngry']);
  assert.equal(has(126, 130, 98, 102, AMBER), true);
});

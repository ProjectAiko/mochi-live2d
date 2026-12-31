import test from 'node:test';
import assert from 'node:assert/strict';
import { createCanvas } from '@napi-rs/canvas';
import { readPicture } from '../src/arm-picture.js';
import { findWrist } from '../src/wrist.js';
import { apart, partOf, textures } from './arm-stage.js';

// A picture that is painted at its place on a stage of 400 by 600 pixels.
function painted(paint, [x, y, width, height] = [0, 0, 400, 600]) {
  const sheet = createCanvas(width, height),
    g = sheet.getContext('2d');
  g.translate(-x, -y);
  Object.assign(g, { strokeStyle: '#c66', fillStyle: '#c66', lineCap: 'round' });
  paint(g);
  return readPicture({ x, y, width, height }, sheet, createCanvas);
}
const line = (g, from, to, thickness) => {
  g.lineWidth = thickness;
  g.beginPath();
  g.moveTo(...from);
  g.lineTo(...to);
  g.stroke();
};
// A forearm that gets narrow towards the wrist at 200, 300, and a round palm with four fingers below it.
const hand = (g) => {
  g.beginPath();
  for (const place of [[160, 180], [240, 180], [222, 300], [178, 300]]) g.lineTo(...place);
  g.fill();
  g.beginPath();
  g.arc(200, 345, 48, 0, 7);
  g.fill();
  for (const x of [165, 188, 212, 235]) line(g, [x, 360], [x + (x - 200) * 0.6, 470], 16);
};

test('The wrist of Aiko is where her forearm meets her palm, on both sides', () => {
  // Her hands hang with their backs outwards. Their wrists are where those of the hands with a sign were painted.
  const wanted = { handR: [[661, 888], [489.7, 1133.2]], handL: [[1081, 887], [1255.3, 1134.3]] };
  for (const [id, [elbow, wrist]] of Object.entries(wanted)) {
    const { at, half, tip } = findWrist(readPicture(partOf(id), textures[id], createCanvas), elbow);
    assert.ok(apart(at, wrist) < 7, `${id} ${at}`);
    assert.ok(half > 27 && half < 36, `${id} ${half}`);
    // The fingers go on in the direction of the forearm.
    const turn = Math.atan2(tip[1] - at[1], tip[0] - at[0]) - Math.atan2(at[1] - elbow[1], at[0] - elbow[0]);
    assert.ok(apart(at, tip) > 120 && Math.abs(turn) < 0.35, `${id} ${tip}`);
  }
});

test('A wrist is found between a forearm that gets narrow and the palm', () => {
  const { at, half, tip } = findWrist(painted(hand), [200, 20]);
  assert.ok(apart(at, [200, 300]) < 10, `${at}`);
  assert.ok(Math.abs(half - 22) < 5, `${half}`);
  assert.ok(apart(tip, [200, 477]) < 8, `the fingers end at ${tip}`);
  // Whatever is next to the hand, for example a thumb that points up, does not count.
  for (const x of [138, 262]) {
    const withThumb = findWrist(painted((g) => {
      hand(g);
      line(g, [x, 330], [x, 280], 14);
    }), [200, 20]);
    assert.ok(apart(withThumb.at, [200, 300]) < 12, `a thumb at ${x}: ${withThumb.at}`);
  }
  // It may also hold something that is much wider than its palm.
  const withBall = findWrist(painted((g) => {
    hand(g);
    g.beginPath();
    g.arc(200, 560, 90, 0, 7);
    g.fill();
  }), [200, 20]);
  assert.ok(apart(withBall.at, [200, 300]) < 10, `${withBall.at}`);
});

test('A hand that was cut off at a slant begins behind the cut', () => {
  const slanted = painted((g) => {
    hand(g);
    // Only a corner of the forearm is left for the first lines.
    g.globalCompositeOperation = 'destination-out';
    g.beginPath();
    for (const place of [[100, 100], [300, 100], [300, 292], [100, 236]]) g.lineTo(...place);
    g.fill();
  });
  const { at } = findWrist(slanted, [200, 20]);
  assert.ok(apart(at, [200, 300]) < 10, `${at}`);
});

test('A hand without a forearm turns about its beginning', () => {
  const { at, half } = findWrist(painted((g) => {
    g.arc(200, 300, 50, 0, 7);
    g.fill();
  }), [200, 20]);
  assert.ok(Math.abs(at[0] - 200) < 3 && at[1] > 245 && at[1] < 275, `${at}`);
  assert.ok(half > 15 && half < 40, `${half}`);
});

test('A wrist that somebody has chosen stays there, and an empty picture has none', () => {
  assert.deepEqual(findWrist(painted(hand), [200, 20], [180, 310]).at, [180, 310]);
  assert.deepEqual(findWrist(painted(() => {}), [200, 20]), { at: [200, 20], half: 0, tip: [200, 20] });
  assert.deepEqual(findWrist(painted(() => {}), [200, 20], [180, 310]), { at: [180, 310], half: 0, tip: [180, 310] });
  // A few pixels are no reason to give up.
  const dot = findWrist(painted((g) => g.fillRect(200, 300, 7, 7)), [200, 20]);
  assert.ok(apart(dot.at, [203, 303]) < 9, `${dot.at}`);
});

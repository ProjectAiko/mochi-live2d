import test from 'node:test';
import assert from 'node:assert/strict';
import { measureFace, middleOf } from '../src/tracking-measure.js';
import { BROW, OPEN, SHUT, seenOf } from './fake-camera.js';

const measured = (face) => measureFace(seenOf(face));
const near = (a, b, note, least = 1e-6) => assert.ok(Math.abs(a - b) <= least, `${note}: ${a} instead of ${b}`);

test('The numbers of a face are those that it was made of', () => {
  const face = measured({
    lids: { Left: SHUT },
    brows: { Right: BROW * 1.2 },
    mouth: { gap: 0.15, width: 1.1 },
    look: { x: 0.1, y: -0.05 },
    scores: { eyeBlinkLeft: 0.6, browDownRight: 0.3, mouthPucker: 0.2 },
  });
  near(face.lidLeft, SHUT, 'left lid');
  near(face.lidRight, OPEN, 'right lid');
  near(face.browLeft, BROW, 'left brow');
  near(face.browRight, BROW * 1.2, 'right brow');
  near(face.gap, 0.15, 'gap');
  near(face.irisXLeft, 0.1, 'left iris');
  near(face.irisYRight, -0.05, 'right iris');
  assert.deepEqual([face.blinkLeft, face.blinkRight, face.frownRight, face.pucker], [0.6, 0, 0.3, 0.2]);
});

// Seen from the side an eye is narrower and a mouth is as well, which used to
// close the one and round the other.
test('Turning the head leaves the numbers of a face as they are', () => {
  const doing = { lids: { Left: 0.2, Right: 0.12 }, brows: { Left: 0.3 }, mouth: { gap: 0.12, width: 0.9 } };
  const front = measured(doing);
  for (const turn of [-35, -15, 15, 35]) {
    const turned = measured({ ...doing, turn });
    near(turned.yaw, turn, 'yaw');
    for (const key of ['lidLeft', 'lidRight', 'browLeft', 'browRight', 'gap', 'width', 'curve'])
      near(turned[key], front[key], `${key}, turned by ${turn}`);
  }
});

test('The shape of the camera picture makes no difference', () => {
  const { points, matrix, scores } = seenOf({ mouth: { gap: 0.1 }, turn: 20 });
  // The same face in a picture that is higher than wide, as phones have it.
  const upright = points.map(({ x, y, z }) => ({ x, y: 0.5 + ((y - 0.5) * 0.75) / (4 / 3), z }));
  const face = measureFace({ points: upright, matrix, scores }, 4 / 3);
  near(face.gap, 0.1, 'gap');
  near(face.lidLeft, OPEN, 'lid');
});

test('A face without a matrix, scores or irises still has numbers', () => {
  const { points } = seenOf({ nose: 0.6 });
  const face = measureFace({ points: points.slice(0, 468) });
  for (const [key, value] of Object.entries(face)) assert.ok(Number.isFinite(value), `${key}: ${value}`);
  assert.ok(face.yaw > 10);
  assert.deepEqual([face.blinkLeft, face.irisXLeft, face.irisYRight], [0, 0, 0]);
});

test('The middle of several faces leaves out what only a few of them do', () => {
  const calm = measured({}),
    blink = measured({ lids: { Left: SHUT, Right: SHUT } });
  assert.deepEqual(middleOf([blink, calm, calm, blink, calm]), calm);
  assert.deepEqual(middleOf([calm]), calm);
});

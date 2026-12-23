import test from 'node:test';
import assert from 'node:assert/strict';
import { createCalibration } from '../src/tracking-calibration.js';
import { measureFace } from '../src/tracking-measure.js';
import { SHUT, seenOf } from './fake-camera.js';

const PICTURE = 1 / 30;
const CALM = measureFace(seenOf()),
  BLINK = measureFace(seenOf({ lids: { Left: SHUT, Right: SHUT }, scores: { eyeBlinkLeft: 0.7, eyeBlinkRight: 0.7 } }));
const looking = (face) => measureFace(seenOf(face));
// Shows a face for a while and returns the first thing that happened.
function show(calibration, face, seconds) {
  let news = null;
  for (let t = 0; t < seconds; t += PICTURE) news ??= calibration.see(face, PICTURE);
  return news;
}

test('The first pictures of a camera are the normal face, without a blink among them', () => {
  const calibration = createCalibration();
  assert.equal(calibration.normal, null);
  assert.equal(show(calibration, BLINK, 0.3), null);
  assert.equal(calibration.normal, null);
  assert.equal(show(calibration, CALM, 0.4), null);
  assert.equal(calibration.normal.lidLeft, CALM.lidLeft);
  // Afterwards nothing changes it.
  assert.equal(show(calibration, BLINK, 1), null);
  assert.equal(calibration.normal.lidLeft, CALM.lidLeft);
});

test('Eyes that never seem to open do not keep the camera waiting', () => {
  const calibration = createCalibration();
  show(calibration, BLINK, 1.5);
  assert.ok(calibration.normal);
});

test('A saved face is the normal one from the start, wherever the head is', () => {
  const profile = { ...looking({ lids: { Left: 0.2, Right: 0.2 } }), yaw: 4 };
  const calibration = createCalibration(profile);
  // Somebody who talks and blinks while the camera starts.
  const talking = looking({ turn: 9, side: 5, mouth: { gap: 0.15 }, lids: { Left: SHUT, Right: SHUT } });
  show(calibration, talking, 0.5);
  assert.equal(calibration.normal.lidLeft, profile.lidLeft);
  assert.equal(calibration.normal.gap, profile.gap);
  assert.equal(calibration.normal.x, talking.x);
  assert.equal(calibration.normal.yaw, 4, 'the front is where it was');
});

test('A camera that stands somewhere else gives a new front to a saved face', () => {
  const calibration = createCalibration(CALM);
  const aside = looking({ turn: 25 });
  show(calibration, aside, 0.5);
  assert.equal(calibration.normal.yaw, aside.yaw);
  assert.equal(calibration.normal.lidLeft, CALM.lidLeft);
});

test('A calibration on request takes the face after a moment and keeps the old one until then', () => {
  const calibration = createCalibration();
  show(calibration, CALM, 0.4);
  const old = calibration.normal,
    relaxed = looking({ lids: { Left: 0.22, Right: 0.24 }, turn: 3 });
  calibration.ask();
  assert.equal(calibration.isAsking, true);
  // The eyes are still on the button.
  assert.equal(show(calibration, looking({ look: { x: 0.3 } }), 0.5), null);
  assert.equal(calibration.normal, old);
  const shown = calibration.progress;
  assert.ok(shown > 0 && shown < 1, `progress: ${shown}`);
  assert.equal(show(calibration, relaxed, 1.5), 'taken');
  assert.equal(calibration.isAsking, false);
  assert.deepEqual(calibration.normal, relaxed);
});

test('A face with closed eyes, an open mouth or nobody at all is not taken', () => {
  const calibration = createCalibration();
  show(calibration, CALM, 0.4);
  const old = calibration.normal;
  for (const [name, face] of [
    ['closed eyes', BLINK],
    ['an open mouth', looking({ mouth: { gap: 0.2 } })],
  ]) {
    calibration.ask();
    assert.equal(show(calibration, face, 2), 'missed', name);
    assert.equal(calibration.normal, old, name);
  }
  calibration.ask();
  let news = null;
  for (let t = 0; t < 6; t += PICTURE) news ??= calibration.miss(PICTURE);
  assert.equal(news, 'missed');
  assert.equal(calibration.isAsking, false);
  assert.equal(calibration.normal, old);
  assert.equal(calibration.miss(PICTURE), null);
});

test('One blink does not spoil a calibration', () => {
  const calibration = createCalibration();
  calibration.ask();
  show(calibration, CALM, 1);
  show(calibration, BLINK, 0.15);
  assert.equal(show(calibration, CALM, 1), 'taken');
  assert.equal(calibration.normal.lidLeft, CALM.lidLeft);
});

test('In a picture of another size the same face is somewhere else', () => {
  for (const profile of [null, looking({ lids: { Left: 0.2, Right: 0.2 } })]) {
    const calibration = createCalibration(profile);
    show(calibration, CALM, 0.4);
    const old = calibration.normal,
      // Somebody leans over to a button below the picture, and talks.
      button = { turn: 20, mouth: { gap: 0.2 }, lids: { Left: SHUT, Right: SHUT } };
    show(calibration, looking({ ...button, side: 3 }), 0.1);
    calibration.resize();
    assert.equal(calibration.normal, null, 'nobody knows yet where the head is');
    // Another change of the size comes before that is known.
    show(calibration, looking({ ...button, side: 30 }), 0.1);
    calibration.resize();
    show(calibration, looking({ ...button, side: 9 }), 0.5);
    assert.deepEqual(calibration.normal, { ...old, x: 6 });
  }
});

test('A picture of another size takes nothing away from a calibration on request', () => {
  const calibration = createCalibration();
  show(calibration, CALM, 0.4);
  calibration.ask();
  show(calibration, CALM, 1.2);
  assert.ok(calibration.progress > 0.5);
  calibration.resize();
  assert.deepEqual([calibration.isAsking, calibration.progress], [true, 0]);
  const relaxed = looking({ lids: { Left: 0.22, Right: 0.24 }, side: 4 });
  assert.equal(show(calibration, relaxed, 2), 'taken');
  assert.deepEqual(calibration.normal, relaxed);
});

test('A camera that has just started finds its normal face, whatever size the picture gets', () => {
  const calibration = createCalibration();
  calibration.resize();
  show(calibration, looking({ side: 5 }), 0.1);
  calibration.resize();
  show(calibration, looking({ side: 2 }), 0.4);
  assert.deepEqual(calibration.normal, looking({ side: 2 }));
});

test('Starting over looks for a normal face again', () => {
  const calibration = createCalibration();
  show(calibration, CALM, 0.4);
  calibration.restart();
  assert.equal(calibration.normal, null);
  assert.equal(calibration.isAsking, false);
  show(calibration, CALM, 0.4);
});

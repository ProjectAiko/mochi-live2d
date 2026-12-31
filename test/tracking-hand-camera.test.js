import test from 'node:test';
import assert from 'node:assert/strict';
import { createHandCamera } from '../src/tracking-hand-camera.js';
import { bodySeen } from './fake-body.js';
import { handSeen } from './fake-hand.js';
import { createPoseLibrary, createWorkers } from './fake-watcher.js';

const ASPECT = 360 / 640;
const video = { videoWidth: 640, videoHeight: 360 };
const UP = { armR: 25, elbowR: 120, armL: 25, elbowL: 120 };
const PAINTED = { armR: 35, armL: 35 };
const [FIST, PEACE] = [2, 4];

// Somebody who holds the left hand up. `run` shows so many pictures, a tenth of a second apart.
function openHands(more = {}) {
  const body = bodySeen({ aspect: ASPECT, arms: { Left: { upper: 35, fore: 170 } } }),
    hold = (sign) => [handSeen({ at: body[15], aspect: ASPECT, sign })],
    seen = { hands: hold('fist'), ...more },
    browser = createWorkers(createPoseLibrary(seen)),
    hands = createHandCamera(browser.globals);
  let now = 0;
  async function run(pictures, gap = 100) {
    for (let i = 0; i < pictures; i++) {
      hands.watch(video, (now += gap), body);
      await browser.settle();
    }
    return hands.follow(UP, PAINTED)?.signR ?? null;
  }
  return { hands, seen, hold, run, ...browser };
}

test('A sign in front of the camera is that of the character', async () => {
  const { hands, seen, hold, run, settle } = openHands();
  assert.deepEqual([hands.state, hands.follow(UP, PAINTED)], ['off', null]);
  hands.start();
  assert.equal(hands.state, 'loading');
  await settle();
  assert.equal(hands.follow(UP, PAINTED), null, 'nothing has been seen yet');
  assert.equal(await run(2), FIST);
  assert.deepEqual([hands.state, hands.points.length, hands.points[0].length], ['ready', 1, 21]);
  seen.hands = hold('peace');
  assert.equal(await run(5), PEACE);
  assert.equal(hands.follow(null, PAINTED), null, 'nobody is there');
  assert.equal(hands.follow({ lean: 3 }, PAINTED), null, 'the arms do not follow');
});

test('The hands leave most of the pictures of a quick camera to the others', async () => {
  const { hands, seen, run, settle } = openHands();
  hands.start();
  await settle();
  await run(30, 1000 / 60);
  assert.ok(seen.handLooks.length >= 7 && seen.handLooks.length <= 9, `${seen.handLooks.length} in half a second`);
});

test('Without its model nothing else is lost, and another try is possible', async () => {
  const { hands, seen, run, settle } = openHands({ handsOffline: true });
  hands.start();
  await settle();
  assert.deepEqual([hands.state, hands.reason, await run(2)], ['failed', 'no hands', null]);
  seen.handsOffline = false;
  hands.start();
  await settle();
  assert.equal(await run(2), FIST);
  hands.stop();
  assert.deepEqual([hands.state, hands.follow(UP, PAINTED), hands.points.length], ['off', null, 0]);
});

test('A model that never comes counts as failed after two minutes', async () => {
  const { hands, run } = openHands({ loading: new Promise(() => {}) });
  hands.start();
  await run(3, 1000);
  assert.equal(hands.state, 'loading');
  await run(45, 3000);
  assert.deepEqual([hands.state, hands.reason], ['failed', 'timeout']);
});

test('A slow computer still shows what it sees, however long the answers take', async () => {
  for (const slow of [1600, 2400, 3600]) {
    const { hands, settle, seen, workers } = openHands(),
      body = bodySeen({ aspect: ASPECT, arms: { Left: { upper: 35, fore: 170 } } });
    hands.start();
    await settle();
    assert.equal(workers.length, 1);
    let shown = 0;
    // A picture every 40 milliseconds. The answers wait until they are due.
    const pictures = 15000 / 40;
    for (let i = 1; i <= pictures; i++) {
      hands.watch(video, i * 40, body);
      if ((i * 40) % slow === 0) await settle();
      if (i > pictures / 2) shown += hands.follow(UP, PAINTED)?.signR === FIST;
    }
    assert.equal(shown, Math.ceil(pictures / 2), `${slow}`);
    assert.ok(seen.handLooks.length > 2);
  }
});

test('A restart forgets the hands, and so does a long wait for an answer', async () => {
  const { hands, seen, run, settle } = openHands();
  hands.start();
  await settle();
  await run(3);
  seen.hands = [];
  hands.restart();
  assert.equal(hands.follow(UP, PAINTED), null);
  assert.equal(await run(1), 0);
  seen.hands = openHands().seen.hands;
  await run(3);
  seen.hands = [];
  // The first picture after a pause asks, and nobody knows until its answer.
  assert.equal(await run(1, 9000), 0);
});

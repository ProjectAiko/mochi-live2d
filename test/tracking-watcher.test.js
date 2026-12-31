import test from 'node:test';
import assert from 'node:assert/strict';
import { createWatcher } from '../src/tracking-watcher.js';
import { handSeen } from './fake-hand.js';
import { createPoseLibrary, createWorkers } from './fake-watcher.js';

const video = { name: 'video' };

function openWatcher(seen = {}, task) {
  const browser = createWorkers(createPoseLibrary(seen)),
    results = [],
    states = [];
  const watcher = createWatcher(
    { onSeen: (points, now) => results.push([points, now]), onChange: () => states.push(watcher.state) },
    browser.globals,
    task,
  );
  return { ...browser, watcher, results, states, seen };
}

test('The model is loaded in a worker, and only once it is wanted', async () => {
  const { watcher, workers, states, seen, settle } = openWatcher();
  assert.deepEqual([watcher.state, workers.length], ['off', 0]);
  watcher.start();
  watcher.start();
  assert.deepEqual([watcher.state, workers.length], ['loading', 1]);
  await settle();
  assert.deepEqual(states, ['loading', 'ready']);
  assert.match(workers[0].imported, /^https:\/\/cdn\.jsdelivr\.net\/npm\/@mediapipe\/tasks-vision@0\.10\.14\/vision_bundle\.mjs$/);
  assert.match(seen.options.files.path, /tasks-vision@0\.10\.14\/wasm$/);
  assert.match(seen.options.baseOptions.modelAssetPath, /^https:\/\/storage\.googleapis\.com\/.*pose_landmarker_full\.task$/);
  assert.equal(seen.options.runningMode, 'VIDEO');
});

test('A picture goes to the worker, and what it shows comes back', async () => {
  const { watcher, workers, pictures, results, seen, settle } = openWatcher({ body: [{ x: 0.5, y: 0.4 }] });
  watcher.watch(video, 10);
  await settle();
  assert.equal(pictures.length, 0, 'there is no worker yet');
  watcher.start();
  watcher.watch(video, 20);
  await settle();
  assert.equal(pictures.length, 0, 'it is still loading');
  watcher.watch(video, 30);
  await settle();
  assert.deepEqual(results, [[[{ x: 0.5, y: 0.4 }], 30]]);
  assert.equal(pictures[0].of, video);
  assert.deepEqual(workers[0].moved, [pictures[0]], 'the picture moves over instead of being copied');
  assert.equal(pictures[0].isClosed, true, 'nobody else would free its memory');
  seen.body = null;
  watcher.watch(video, 40);
  await settle();
  assert.deepEqual(results[1], [null, 40]);
});

test('Pictures wait for a worker that is busy instead of forming a queue', async () => {
  const { watcher, pictures, results, seen, settle } = openWatcher();
  watcher.start();
  await settle();
  for (const now of [1, 2, 3]) watcher.watch(video, now);
  await settle();
  assert.deepEqual([pictures.length, seen.looks], [1, [1]]);
  watcher.watch(video, 4);
  await settle();
  assert.deepEqual(results.map(([, now]) => now), [1, 4]);
});

test('A video without a picture is asked again later', async () => {
  const { watcher, results, settle } = openWatcher();
  watcher.start();
  await settle();
  watcher.watch({ isBroken: true }, 1);
  await settle();
  assert.equal(watcher.state, 'ready');
  watcher.watch(video, 2);
  await settle();
  assert.equal(results.length, 1);
});

test('Turning it off ends the worker, and nothing arrives any more', async () => {
  const { watcher, workers, pictures, results, settle } = openWatcher();
  watcher.start();
  await settle();
  watcher.watch(video, 1);
  watcher.stop();
  assert.deepEqual([watcher.state, workers[0].isStopped], ['off', true]);
  await settle();
  assert.equal(results.length, 0);
  assert.equal(pictures[0].isClosed, true);
  // It can be turned on again.
  watcher.start();
  await settle();
  watcher.watch(video, 2);
  await settle();
  assert.deepEqual([watcher.state, workers.length, results.length], ['ready', 2, 1]);
});

test('What an ended worker still had to say does not count', async () => {
  const { watcher, workers, results, seen, settle } = openWatcher({ body: [{ x: 0.5, y: 0.4 }] });
  for (const error of [null, 'context lost']) {
    watcher.start();
    await settle();
    seen.error = error;
    watcher.watch(video, 1);
    await new Promise((resolve) => setImmediate(resolve));
    assert.equal(workers.at(-1).queue.length, 1, 'nobody has heard it yet');
    watcher.stop();
    seen.error = null;
    watcher.start();
    await settle();
    assert.deepEqual([watcher.state, results.length], ['ready', 0]);
    watcher.stop();
  }
});

test('Whatever goes wrong is told, and the next try starts anew', async () => {
  const seen = { isOffline: true };
  const { watcher, workers, settle } = openWatcher(seen);
  watcher.start();
  await settle();
  assert.deepEqual([watcher.state, watcher.reason, workers[0].isStopped], ['failed', 'offline', true]);
  seen.isOffline = false;
  watcher.start();
  await settle();
  assert.deepEqual([watcher.state, watcher.reason], ['ready', '']);
  seen.error = 'context lost';
  watcher.watch(video, 1);
  await settle();
  assert.deepEqual([watcher.state, watcher.reason], ['failed', 'context lost']);
  watcher.watch(video, 2);
  await settle();
  assert.equal(watcher.state, 'failed');
  // The script itself does not run.
  watcher.start();
  workers.at(-1).onerror({ message: 'blocked' });
  assert.deepEqual([watcher.state, watcher.reason], ['failed', 'blocked']);
  // Somebody else has waited long enough.
  watcher.start();
  watcher.fail('timeout');
  assert.deepEqual([watcher.state, watcher.reason, workers.at(-1).isStopped], ['failed', 'timeout', true]);
});

test('Every try uses the same script, because the browser never lets go of one', async () => {
  const browser = createWorkers(createPoseLibrary({})),
    { createObjectURL } = browser.globals.URL;
  let count = 0;
  browser.globals.URL = { createObjectURL: (blob) => (count++, createObjectURL(blob)) };
  const watcher = createWatcher({ onSeen() {}, onChange() {} }, browser.globals);
  for (let i = 0; i < 3; i++) {
    watcher.start();
    await browser.settle();
    assert.equal(watcher.state, 'ready');
    watcher.stop();
  }
  assert.deepEqual([browser.workers.length, count], [3, 1]);
});

test('A browser without workers says so instead of failing', () => {
  const states = [];
  for (const globals of [{}, { ...createWorkers({}).globals, Worker: class { constructor() { throw new Error('refused'); } } }]) {
    const watcher = createWatcher({ onSeen() {}, onChange: () => states.push(watcher.state) }, globals);
    watcher.start();
    assert.equal(watcher.state, 'failed');
    assert.ok(watcher.reason);
    watcher.stop();
  }
  assert.deepEqual(states, ['failed', 'off', 'failed', 'off']);
});

test('The hands have a model of their own, and come with what it calls their signs', async () => {
  const hand = handSeen({ sign: 'fist', name: 'Closed_Fist', score: 0.8 }),
    { watcher, results, seen, settle } = openWatcher({ hands: [hand] }, 'hands');
  watcher.start();
  await settle();
  assert.match(seen.handOptions.baseOptions.modelAssetPath, /^https:\/\/storage\.googleapis\.com\/.*gesture_recognizer\.task$/);
  assert.deepEqual([seen.handOptions.numHands, seen.options], [2, undefined]);
  watcher.watch(video, 10);
  await settle();
  // They come from another place, so they only look the same.
  assert.deepEqual(JSON.parse(JSON.stringify(results)), JSON.parse(JSON.stringify([[[hand], 10]])));
  seen.hands = [];
  watcher.watch(video, 20);
  await settle();
  assert.equal(results[1][0].length, 0);
});

test('The face comes with what the model says about it', async () => {
  const { watcher, results, seen, settle } = openWatcher({ face: { scores: { jawOpen: 0.4 } } }, 'face');
  watcher.start();
  await settle();
  assert.match(seen.faceOptions.baseOptions.modelAssetPath, /^https:\/\/storage\.googleapis\.com\/.*face_landmarker\.task$/);
  const { runningMode, numFaces, outputFaceBlendshapes, outputFacialTransformationMatrixes } = seen.faceOptions;
  assert.deepEqual([runningMode, numFaces, outputFaceBlendshapes, outputFacialTransformationMatrixes], ['VIDEO', 1, true, true]);
  watcher.watch(video, 10);
  await settle();
  const [[face, now]] = results;
  assert.deepEqual([face.points.length, { ...face.scores }, face.matrix.length, now], [478, { jawOpen: 0.4 }, 16, 10]);
  seen.face = null;
  watcher.watch(video, 20);
  await settle();
  assert.deepEqual(results[1], [null, 20]);
});

test('A library that never comes counts as failed', async () => {
  const browser = createWorkers(new Promise(() => {})),
    watcher = createWatcher({ onSeen() {}, onChange() {} }, browser.globals, 'face');
  watcher.start();
  await browser.settle();
  assert.equal(watcher.state, 'loading');
  browser.workers[0].timers[0].act();
  await browser.settle();
  assert.deepEqual([watcher.state, watcher.reason], ['failed', 'timeout']);
});

test('The models stay off the graphics card, which the character needs', async () => {
  for (const [task, options] of [['face', 'faceOptions'], ['body', 'options'], ['hands', 'handOptions']]) {
    const { watcher, seen, settle } = openWatcher({}, task);
    watcher.start();
    await settle();
    assert.equal(seen[options].baseOptions.delegate, 'CPU', task);
  }
});

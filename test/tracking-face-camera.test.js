import test from 'node:test';
import assert from 'node:assert/strict';
import { createFaceCamera } from '../src/tracking-face-camera.js';
import { createPoseLibrary, createWorkers } from './fake-watcher.js';

const video = { name: 'video' };
const GAP = 40;

// A camera that shows `seen.face`. `run` shows so many pictures, and the model answers each of them unless it is slow.
function openFace(more = {}, enlarge = () => null) {
  const seen = { face: { scores: { jawOpen: 0.4 } }, ...more },
    browser = createWorkers(createPoseLibrary(seen)),
    states = [],
    results = [];
  let now = 0;
  const face = createFaceCamera({ onSeen: (what, at) => results.push([what, at]), onChange: (state) => states.push(state) }, browser.globals);
  async function run(pictures, { gap = GAP, isSlow = false } = {}) {
    for (let i = 0; i < pictures; i++) {
      face.watch(video, (now += gap), enlarge);
      if (!isSlow) await browser.settle();
    }
  }
  return { face, seen, states, results, run, clock: () => now, ...browser };
}

test('A face comes with every picture once the model has answered for the first time', async () => {
  const { face, states, results, run, settle } = openFace();
  await run(1);
  assert.deepEqual([face.state, results.length], ['off', 0]);
  face.start();
  await settle();
  // It is there, but the first picture takes it much longer than the others.
  assert.deepEqual([face.state, states], ['loading', ['loading']]);
  await run(1);
  assert.deepEqual([face.state, states, results.length], ['ready', ['loading', 'ready'], 0]);
  await run(2);
  assert.deepEqual(results.map(([what, at]) => [what.scores.jawOpen, at]), [[0.4, 3 * GAP], [0.4, 4 * GAP]]);
});

test('The next picture is looked at right after an answer, if somebody has asked for it', async () => {
  const { seen, face, results, run, settle } = openFace();
  face.start();
  await settle();
  await run(2);
  const before = seen.faceLooks;
  await run(3, { isSlow: true });
  await settle();
  assert.equal(seen.faceLooks - before, 2, 'the first one, and the last one that was asked for');
  assert.deepEqual(results.slice(-2).map(([, at]) => at), [3 * GAP, 5 * GAP]);
  await settle();
  assert.equal(seen.faceLooks - before, 2, 'nobody has asked again');
});

test('A picture without a face says so', async () => {
  const { face, results, run, settle } = openFace({ face: null });
  face.start();
  await settle();
  await run(3);
  assert.deepEqual(results, [[null, 2 * GAP], [null, 3 * GAP]]);
});

test('What was on its way during a restart is forgotten', async () => {
  const { face, results, run, settle } = openFace();
  face.start();
  await settle();
  await run(2);
  assert.equal(results.length, 1);
  await run(1, { isSlow: true });
  face.restart();
  await settle();
  assert.equal(results.length, 1);
  await run(1);
  assert.equal(results.length, 2);
});

test('After a restart the next picture counts, also if one was asked for before', async () => {
  const { face, seen, results, run, settle } = openFace();
  face.start();
  await settle();
  await run(2);
  const before = seen.faceLooks;
  await run(3, { isSlow: true });
  face.restart();
  await settle();
  assert.equal(seen.faceLooks - before, 1, 'nobody looks at a picture that would be forgotten');
  await run(1);
  assert.deepEqual([seen.faceLooks - before, results.length, results[1][1]], [2, 2, 6 * GAP]);
});

test('A model that stops answering means that nobody knows where the face is', async () => {
  const { face, results, run, settle } = openFace();
  face.start();
  await settle();
  await run(2);
  // Each picture is one that it does not answer.
  await run(90, { isSlow: true });
  assert.equal(results.at(-1)[0].points.length, 478, 'a slow answer is no reason yet');
  await run(20, { isSlow: true });
  assert.equal(results.at(-1)[0], null);
  assert.equal(results.filter(([what]) => !what).length, 1, 'once is enough');
  await settle();
  await run(1);
  assert.equal(results.at(-1)[0].points.length, 478);
});

test('A tab that was hidden did not miss an answer', async () => {
  const { face, results, run, settle } = openFace();
  face.start();
  await settle();
  await run(2);
  await run(1, { gap: 60000 });
  assert.ok(results.every(([what]) => what));
});

test('A small face has a picture of its own, and is where it was in the whole one', async () => {
  const closeUp = { picture: { name: 'close-up' }, toWhole: (seen) => ({ ...seen, isWhole: true }) },
    { face, seen, results, run, settle } = openFace({}, () => closeUp);
  face.start();
  await settle();
  await run(2);
  assert.equal(seen.picture, closeUp.picture);
  assert.equal(results[0][0].isWhole, true);
  seen.face = null;
  await run(1);
  assert.equal(results[1][0], null);
});

test('A model that breaks says so, and another try is possible', async () => {
  const { face, seen, states, results, run, settle } = openFace();
  face.start();
  await settle();
  await run(2);
  seen.faceError = 'lost';
  await run(1);
  assert.deepEqual([face.state, states.at(-1), results.length], ['failed', 'failed', 1]);
  seen.faceError = null;
  face.start();
  await settle();
  await run(2);
  assert.deepEqual([face.state, results.length], ['ready', 2]);
});

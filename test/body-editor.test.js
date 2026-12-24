import test from 'node:test';
import assert from 'node:assert/strict';
import { createCanvas } from '@napi-rs/canvas';
import { DICT } from '../src/i18n.js';
import { sampleTracks } from '../src/keyframes.js';
import { neutral } from '../src/motion.js';
import { render } from './arm-stage.js';
import { bodySeen } from './fake-body.js';
import { attachVideo, createCamera, settle } from './fake-camera.js';
import { createPoseLibrary, createWorkers } from './fake-watcher.js';
import { createWindow, openEditor, sliderValues } from './open-editor.js';

const OPTIONS = 'mochi-cam-opts-v1';
const near = (value, wanted, slack, text = '') =>
  assert.ok(Math.abs(value - wanted) <= slack, `${text} ${value} is not near ${wanted}`);
const LEVEL = { arms: { Left: { upper: 90 } } };
// The same arm with its hand up.
const HAND_UP = { arms: { Left: { upper: 90, fore: 180 } } };
const AT_A_DESK = { size: 0.3, aspect: 9 / 16 };

// The editor with a camera that shows somebody down to the hips. `look` shows a
// pose for some seconds and returns the one of the character.
async function openEditorWithBody({ options, model = {}, saved = {} } = {}) {
  if (options) saved[OPTIONS] = JSON.stringify(options);
  const seen = { face: {}, body: null, ...model },
    browser = createWorkers(createPoseLibrary(seen)),
    cameras = [];
  const { elements: e, tick, downloads } = await openEditor({
    ...createCamera(seen, cameras), ...browser.globals, localStorage: createWindow({}, saved).localStorage,
  });
  attachVideo(e);
  e.camVideo = Object.assign(createCanvas(640, 360), {
    videoWidth: 640, videoHeight: 360, readyState: 4, play: async () => {},
    onresize: e.camVideo.onresize,
  });
  // A stage without a size takes no time to draw.
  Object.defineProperty(e.screen, 'clientHeight', { value: 0 });
  let now = 0;
  async function look(body = {}, { face = {}, seconds = 2 } = {}) {
    seen.face = face;
    seen.body = body && bodySeen({ ...AT_A_DESK, ...body });
    for (let i = 0; i < seconds * 10; i++) {
      tick((now += 100));
      await browser.settle();
    }
    return sliderValues(e);
  }
  async function openCamera() {
    await e.modeCamera.onclick();
    await settle();
    await browser.settle();
  }
  async function choose(isOn) {
    e.camOptBody.checked = isOn;
    e.camOptBody.onchange();
    await browser.settle();
  }
  function keyframes() {
    e.save.onclick();
    return JSON.parse(downloads.pop().join('')).keyframes ?? {};
  }
  const says = (key) => assert.equal(e.camBodyNote.textContent, DICT.ja[key]);
  return { e, seen, saved, cameras, look, openCamera, choose, keyframes, says, ...browser };
}
const sizeOf = ({ width, height }) => [width.ideal, height.ideal];

test('The arms follow once somebody asks for it, and the next visit still knows', async () => {
  const first = await openEditorWithBody();
  await first.openCamera();
  first.says('cam.body.off');
  near((await first.look(LEVEL)).armR, 0, 0.01);
  assert.equal(first.workers.length, 0, 'nothing is loaded that nobody needs');
  assert.equal(first.e.camLegendBody.hidden, true);
  await first.choose(true);
  assert.equal(first.workers.length, 1);
  assert.equal(first.e.camLegendBody.hidden, false);
  await first.look();
  first.says('cam.body.ready');
  const pose = await first.look(LEVEL);
  near(pose.armR, 71, 1);
  near(pose.armL, 0, 1);
  near(pose.elbowR, 0, 1);
  const bent = await first.look(HAND_UP);
  near(bent.armR, 71, 1);
  // The forearm of Aiko is painted 35 degrees off the body, and points straight up now.
  near(bent.elbowR, 180 - 35 - 71, 1);
  near(bent.elbowL, 0, 1);
  assert.equal(JSON.parse(first.saved[OPTIONS]).body, true);

  const next = await openEditorWithBody({ saved: first.saved });
  assert.equal(next.e.camOptBody.checked, true);
  assert.equal(next.workers.length, 0, 'there is no camera yet');
  await next.openCamera();
  await next.look();
  near((await next.look(HAND_UP)).elbowR, 74, 1);
  // Without it the arms hang down again.
  await next.choose(false);
  const without = await next.look(HAND_UP);
  near(without.armR, 0, 0.5);
  near(without.elbowR, 0, 0.5);
  assert.equal(next.workers[0].isStopped, true);
  assert.equal(JSON.parse(next.saved[OPTIONS]).body, false);
});

test('A raised forearm points where that of the person does, also if somebody has moved the hand of the character', async () => {
  const { e, look, openCamera } = await openEditorWithBody({ options: { body: true } });
  e.part.value = 'handR';
  e.part.onchange();
  const [{ children: [, x] }] = e.offsets.children;
  x.value = -60;
  x.oninput();
  await openCamera();
  await look();
  const { armR, elbowR } = await look(HAND_UP),
    { painted } = render.jointsOf('armR', { handR: { x: -60, y: 0 } });
  assert.ok(painted > 41, `${painted}`);
  near(painted + armR + elbowR, 180, 1);
});

test('Raised arms get a wide picture, and a camera that cannot give one is still used', async () => {
  const { e, cameras, choose, look, openCamera } = await openEditorWithBody();
  await openCamera();
  const [camera] = cameras;
  assert.deepEqual(camera.asked.map(sizeOf), [[320, 240]]);
  await choose(true);
  await choose(false);
  assert.deepEqual(camera.asked.map(sizeOf), [[320, 240], [1280, 720], [320, 240]]);
  assert.ok(camera.asked.every(({ facingMode }) => facingMode === 'user'));
  camera.applyConstraints = async () => {
    throw new Error('cannot');
  };
  await choose(true);
  await look();
  near((await look(LEVEL)).armR, 71, 1);
  // The next camera starts with it.
  e.camClose.onclick();
  await openCamera();
  assert.deepEqual(sizeOf(cameras[1].asked[0]), [1280, 720]);
});

test('A larger picture does not take the face of somebody who looks at the box for the usual one', async () => {
  const { e, look, openCamera, choose } = await openEditorWithBody();
  e.camVideo.onresize?.();
  await openCamera();
  await look();
  const ticking = { turn: 20, lids: { Left: 0.1, Right: 0.1 } },
    { yaw, blink } = await look({}, { face: ticking });
  assert.ok(yaw < -15 && blink > 0.3, `${yaw}, ${blink}`);
  await choose(true);
  // The same head is on another side of this picture.
  e.camVideo.onresize();
  const next = await look({}, { face: { ...ticking, side: 8 } });
  near(next.yaw, yaw, 0.1);
  near(next.blink, blink, 0.01);
  const calm = await look({}, { face: { side: 8 } });
  near(calm.yaw, 0, 0.1);
  near(calm.blink, 0, 0.01);
  near(calm.armR, 0, 0.1);
});

test('A calibration goes on when the picture gets another size', async () => {
  const { e, look, openCamera } = await openEditorWithBody();
  await openCamera();
  await look();
  e.camCalib.onclick();
  await look({}, { face: { turn: 9 }, seconds: 1 });
  e.camVideo.onresize();
  assert.equal(e.camHint.textContent, DICT.ja['cam.calibAsk']);
  await look({}, { face: { turn: 9 } });
  assert.notEqual(e.camHint.textContent, DICT.ja['cam.calibAsk']);
  near((await look({}, { face: { turn: 9 } })).yaw, 0, 0.1);
});

test('The settings tell what is going on with the body', async () => {
  const model = { isOffline: true };
  const { e, seen, look, openCamera, choose, says } = await openEditorWithBody({ options: { body: true }, model });
  await openCamera();
  await look();
  assert.match(e.camBodyNote.textContent, new RegExp(`^${DICT.ja['cam.body.failed']}\n.*offline`));
  assert.equal(e.camHint.textContent, DICT.ja['cam.body.failed']);
  near((await look({}, { face: { turn: 20 } })).yaw, -23, 3, 'the face goes on');
  // Once more.
  seen.isOffline = false;
  await choose(false);
  await choose(true);
  says('cam.body.loading');
  await look(null, { seconds: 1 });
  says('cam.body.hidden');
  await look(null, { seconds: 4 });
  assert.equal(e.camHint.textContent, DICT.ja['cam.body.hidden']);
  await look();
  says('cam.body.ready');
});

test('The body goes on while the face cannot be seen', async () => {
  const { look, openCamera } = await openEditorWithBody({ options: { body: true } });
  await openCamera();
  await look();
  const { lean, armR } = await look({ lean: 5, ...LEVEL }, { face: null, seconds: 4 });
  near(lean, 5, 0.2);
  near(armR, 66, 1);
});

test('A calibration on request also takes how somebody sits', async () => {
  const { e, look, openCamera } = await openEditorWithBody({ options: { body: true } });
  await openCamera();
  await look();
  near((await look({ lean: 6 })).lean, 6, 0.2);
  e.camCalib.onclick();
  near((await look({ lean: 6 }, { seconds: 4 })).lean, 0, 0.2);
  near((await look()).lean, -6, 0.2);
});

test('A face far away is looked at more closely', async () => {
  const { e, seen, look, openCamera } = await openEditorWithBody({ options: { body: true } });
  await openCamera();
  await look();
  assert.equal(seen.picture, e.camVideo);
  await look({ size: 0.1 });
  assert.deepEqual([seen.picture === e.camVideo, seen.picture.width], [false, 320]);
});

test('A take waits for the body, and then has the arms and a lean instead of a step', async () => {
  let finish;
  const model = { loading: new Promise((resolve) => (finish = resolve)) };
  const { e, look, openCamera, keyframes } = await openEditorWithBody({ options: { body: true }, model });
  await openCamera();
  e.recordStart.onclick();
  await look({}, { seconds: 4 });
  assert.equal(e.recordNumber.textContent, '', 'half a take would have no arms');
  finish();
  await look({}, { seconds: 1 });
  assert.equal(e.recordNumber.textContent, '3');
  await look({}, { seconds: 3 });
  // A lean takes the head to the side as well.
  await look({ lean: 5, ...HAND_UP }, { face: { side: -70 * Math.sin((5 * Math.PI) / 180) }, seconds: 3 });
  e.recordStart.onclick();
  const { armR, elbowR, lean, bodyX } = sampleTracks(keyframes(), 3, neutral);
  near(armR, 66, 2);
  near(elbowR, 74, 2);
  near(lean, 5, 0.3);
  near(bodyX, 0, 0.05);
});

// Puts keys for the right arm on the timeline, as [ticks, degrees], or for something else.
function setArm(e, keys, track = 'armR') {
  e.tabs.children.find(({ dataset }) => dataset.tab === 'animation').onclick();
  for (const [time, value] of keys) {
    e.keySeek.oninput({ target: { value: time } });
    e.keyTrack.value = track;
    e.keyTrack.onchange();
    e.keyValue.value = value;
    e.keyValue.oninput();
    e.keySet.onclick();
  }
}

test('A body that nobody sees leaves the arms of a take to the timeline', async () => {
  for (const isOffline of [true, false]) {
    const { e, look, openCamera, keyframes } = await openEditorWithBody({ options: { body: true }, model: { isOffline } });
    setArm(e, [[0, 0], [200, 80]]);
    const { armR } = keyframes();
    assert.equal(armR.length, 2);
    await openCamera();
    // Up to here the shoulders are in the picture, and then only the face is.
    await look();
    e.recordStart.onclick();
    await look(null, { seconds: 4 });
    const began = +e.seek.value;
    near((await look(null, { seconds: 0.5 })).armR, 40 * (began + 0.5), 5, 'the arm plays along');
    e.recordStart.onclick();
    assert.deepEqual(keyframes().armR, armR);
  }
});

test('A take of the body has the sign that was chosen, and none that the timeline began with', async () => {
  const { e, look, openCamera, keyframes } = await openEditorWithBody({ options: { body: true } });
  setArm(e, [[0, 2], [300, 0]], 'signR');
  const record = async () => {
    e.recordStart.onclick();
    await settle();
    await look({}, { seconds: 6 });
    assert.equal(e.stage.classList.contains('is-recording'), true);
    e.recordStart.onclick();
    return keyframes().signR;
  };
  assert.equal(await record(), undefined);
  await openCamera();
  await look();
  e.signs.children[0].children[1].children[4].onclick();
  assert.deepEqual(await record(), [[0, 4]]);
});

test('Arms that come into the picture during a take glide there from the timeline', async () => {
  const { e, look, openCamera, keyframes } = await openEditorWithBody({ options: { body: true } });
  setArm(e, [[0, 60]]);
  await openCamera();
  await look(null);
  e.recordStart.onclick();
  await look(null, { seconds: 5 });
  await look({}, { seconds: 3 });
  e.recordStart.onclick();
  const take = keyframes(),
    arms = Array.from({ length: 450 }, (_, i) => sampleTracks(take, i / 100, neutral).armR);
  near(arms[100], 60, 0.5);
  near(arms.at(-1), 0, 1.5);
  // One picture of this test takes a tenth of a second.
  const between = arms.filter((arm) => arm > 3 && arm < 57).length / 100;
  assert.ok(between > 0.18 && between < 1, `${between} seconds`);
});

test('Arms that the camera finds where the timeline has them stay there', async () => {
  const { e, look, openCamera, keyframes } = await openEditorWithBody({ options: { body: true } });
  setArm(e, [[0, 71]]);
  await openCamera();
  await look(null);
  e.recordStart.onclick();
  await look(null, { seconds: 5 });
  await look(LEVEL, { seconds: 3 });
  e.recordStart.onclick();
  const take = keyframes(),
    arms = Array.from({ length: 450 }, (_, i) => sampleTracks(take, i / 100, neutral).armR);
  for (const arm of arms) near(arm, 71, 1);
});

test('A model that breaks during a take leaves in there what it saw', async () => {
  const { e, seen, look, openCamera, keyframes } = await openEditorWithBody({ options: { body: true } });
  setArm(e, [[0, 10], [900, 30]]);
  await openCamera();
  await look();
  e.recordStart.onclick();
  await look({}, { seconds: 3.5 });
  await look(LEVEL, { seconds: 1.5 });
  const raised = +e.seek.value;
  seen.error = 'context lost';
  await look(LEVEL, { seconds: 1.5 });
  const lowered = +e.seek.value;
  e.recordStart.onclick();
  const armAt = (seconds) => sampleTracks(keyframes(), seconds, neutral).armR;
  near(armAt(0.1), 0, 1);
  near(armAt(raised), 71, 2);
  near(armAt(lowered), 0, 2, 'an arm that nobody watches hangs down');
});

test('The mouse finds the arms down and the body upright after the camera had them', async () => {
  const { e, look, openCamera } = await openEditorWithBody({ options: { body: true } });
  await openCamera();
  await look();
  const shown = await look({ lean: 5, ...HAND_UP }, { face: { mouth: { gap: 0.2 } } });
  assert.ok(shown.armR > 60 && shown.elbowR > 65 && shown.lean > 4 && shown.open > 0.5, JSON.stringify(shown));
  e.modeMouse.onclick();
  const { armR, armL, elbowR, lean, open } = await look({}, { seconds: 0.2 });
  assert.deepEqual([armR, armL, elbowR, lean, open], [0, 0, 0, 0, 0]);
});

test('How calm the character moves is a matter of degree, and an older choice still counts', async () => {
  const turned = async (options) => {
    const { e, look, openCamera } = await openEditorWithBody({ options });
    await openCamera();
    await look();
    return { shown: +e.camSmooth.value, yaw: Math.abs((await look({}, { face: { turn: 20 }, seconds: 0.2 })).yaw) };
  };
  const [quick, usual, calm] = [await turned({ smooth: 0 }), await turned(), await turned({ smooth: 2 })];
  assert.ok(quick.yaw > usual.yaw && usual.yaw > calm.yaw + 2, JSON.stringify([quick, usual, calm]));
  assert.equal(calm.shown, 2);
  // It was a checkbox before.
  assert.equal((await turned({ smooth: false })).shown, 0);
  assert.equal((await turned({ smooth: true })).shown, 1);
});

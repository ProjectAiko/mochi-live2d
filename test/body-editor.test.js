import test from 'node:test';
import assert from 'node:assert/strict';
import { createCanvas } from '@napi-rs/canvas';
import { DICT } from '../src/i18n.js';
import { sampleTracks } from '../src/keyframes.js';
import { neutral } from '../src/motion.js';
import { render } from './arm-stage.js';
import { bodySeen } from './fake-body.js';
import { handSeen } from './fake-hand.js';
import { attachVideo, settle } from './fake-camera.js';
import { createTracking } from './fake-watcher.js';
import { createWindow, openEditor, sliderValues, timelineAt } from './open-editor.js';

const OPTIONS = 'mochi-cam-opts-v1';
const WITH_ARMS = { body: true, arms: true };
const near = (value, wanted, slack, text = '') =>
  assert.ok(Math.abs(value - wanted) <= slack, `${text} ${value} is not near ${wanted}`);
// A level arm would be at 71. The upper arm of the character stops here, and its elbow does the rest.
const HIGHEST = 45;
const LEVEL = { arms: { Left: { upper: 90 } } };
// The same arm with its hand up.
const HAND_UP = { arms: { Left: { upper: 90, fore: 180 } } };
const AT_A_DESK = { size: 0.3, aspect: 9 / 16 };

// The editor with a camera that shows somebody down to the hips. `look` shows a
// pose for some seconds and returns the one of the character. The model answers
// at once, or `late` pictures after it was asked.
async function openEditorWithBody({ options, model = {}, saved = {} } = {}) {
  if (options) saved[OPTIONS] = JSON.stringify(options);
  const seen = { face: {}, body: null, ...model },
    cameras = [],
    browser = createTracking(seen, cameras);
  const { elements: e, tick, downloads } = await openEditor({
    ...browser.globals, localStorage: createWindow({}, saved).localStorage,
  });
  attachVideo(e);
  e.camVideo = Object.assign(createCanvas(640, 360), {
    videoWidth: 640, videoHeight: 360, readyState: 4, play: async () => {},
    onresize: e.camVideo.onresize,
  });
  // A stage without a size takes no time to draw.
  Object.defineProperty(e.screen, 'clientHeight', { value: 0 });
  let now = 0;
  async function look(body = {}, { face = {}, seconds = 2, late = 0, hand = null } = {}) {
    seen.face = face;
    seen.body = body && bodySeen({ ...AT_A_DESK, ...body });
    seen.hands = hand && seen.body ? [handSeen({ at: seen.body[15], aspect: AT_A_DESK.aspect, ...hand })] : [];
    for (let i = 0; i < seconds * 10; i++) {
      tick((now += 100));
      if (i % (late + 1) === late) await browser.settle();
    }
    return sliderValues(e);
  }
  async function openCamera() {
    await e.modeCamera.onclick();
    await settle();
    await browser.settle();
  }
  async function choose({ body, arms, hands }) {
    for (const [box, isOn] of [[e.camOptBody, body], [e.camOptArms, arms], [e.camOptHands, hands]]) {
      if (isOn === undefined) continue;
      assert.ok(!box.disabled);
      box.checked = isOn;
      box.onchange();
    }
    await browser.settle();
  }
  function keyframes() {
    e.save.onclick();
    return JSON.parse(downloads.pop().parts.join('')).keyframes ?? {};
  }
  const says = (key) => assert.equal(e.camBodyNote.textContent, DICT.ja[key]);
  // The face always has a worker.
  const workersFor = (task) => browser.workers.filter((worker) => worker.task === task);
  return { e, seen, saved, downloads, cameras, look, openCamera, choose, keyframes, says, workersFor, ...browser };
}
const sizeOf = ({ width, height }) => [width.ideal, height.ideal];

// How far to the left the lines of the body go over the picture of the camera.
function leftEnd({ camOverlay: { width, height }, camOverlay }) {
  const { data } = camOverlay.getContext('2d').getImageData(0, 0, width, height),
    isLine = (i) => Math.hypot(data[i] - 96, data[i + 1] - 165, data[i + 2] - 250) < 40 && data[i + 3] > 200;
  return Array.from({ length: width * height }, (_, i) => (isLine(i * 4) ? i % width : width))
    .reduce((least, x) => Math.min(least, x)) / width;
}

test('The body follows once somebody asks for it, and the next visit still knows', async () => {
  const first = await openEditorWithBody();
  await first.openCamera();
  first.says('cam.body.off');
  near((await first.look({ lean: 5 })).lean, 0, 0.01);
  assert.equal(first.workersFor('body').length, 0, 'nothing is loaded that nobody needs');
  assert.equal(first.e.camLegendBody.hidden, true);
  await first.choose({ body: true });
  assert.equal(first.workersFor('body').length, 1);
  assert.equal(first.e.camLegendBody.hidden, false);
  await first.look();
  first.says('cam.body.ready');
  near((await first.look({ lean: 5 })).lean, 5, 0.2);
  assert.equal(JSON.parse(first.saved[OPTIONS]).body, true);

  const next = await openEditorWithBody({ saved: first.saved });
  assert.equal(next.e.camOptBody.checked, true);
  assert.equal(next.workers.length, 0, 'there is no camera yet');
  await next.openCamera();
  await next.look();
  near((await next.look({ lean: 5 })).lean, 5, 0.2);
  await next.choose({ body: false });
  near((await next.look({ lean: 5 })).lean, 0, 0.1);
  assert.equal(next.workersFor('body')[0].isStopped, true);
  assert.equal(JSON.parse(next.saved[OPTIONS]).body, false);
});

test('The arms only follow if somebody asks for them as well, and the next visit still knows', async () => {
  const first = await openEditorWithBody();
  assert.deepEqual([first.e.camOptArms.checked, first.e.camOptArms.disabled], [false, true]);
  await first.openCamera();
  await first.choose({ body: true });
  await first.look();
  const without = await first.look({ lean: 5, ...HAND_UP });
  near(without.lean, 5, 0.2);
  assert.deepEqual([without.armR, without.armL, without.elbowR, without.elbowL], [0, 0, 0, 0]);
  await first.look(LEVEL);
  near(leftEnd(first.e), 0.35, 0.02, 'the line ends at the shoulder');
  await first.choose({ arms: true });
  assert.equal(first.workersFor('body').length, 1, 'the same model sees them');
  const pose = await first.look(LEVEL);
  near(leftEnd(first.e), 0, 0.01, 'the line goes along the arm');
  near(pose.armR, HIGHEST, 1);
  near(pose.armL, 0, 1);
  near(pose.elbowR, 71 - HIGHEST, 1);
  const bent = await first.look(HAND_UP);
  near(bent.armR, HIGHEST, 1);
  // The forearm of Aiko is painted 35 degrees off the body, and points straight up now.
  near(bent.elbowR, 180 - 35 - HIGHEST, 1);
  near(bent.elbowL, 0, 1);

  const next = await openEditorWithBody({ saved: first.saved });
  assert.deepEqual([next.e.camOptArms.checked, next.e.camOptArms.disabled], [true, false]);
  await next.openCamera();
  await next.look();
  near((await next.look(HAND_UP)).elbowR, 180 - 35 - HIGHEST, 1);
  // Without them they hang down again.
  await next.choose({ arms: false });
  const [armR, elbowR] = [(await next.look(HAND_UP)).armR, (await next.look(HAND_UP)).elbowR];
  near(armR, 0, 0.5);
  near(elbowR, 0, 0.5);
  assert.deepEqual(['body', 'arms'].map((key) => JSON.parse(next.saved[OPTIONS])[key]), [true, false]);
});

test('Trying the body once more keeps the choice for the arms', async () => {
  const { e, saved, look, openCamera, choose } = await openEditorWithBody({ options: WITH_ARMS });
  await openCamera();
  await look();
  await choose({ body: false });
  assert.deepEqual([e.camOptArms.checked, e.camOptArms.disabled], [true, true]);
  near((await look(LEVEL)).armR, 0, 0.5);
  assert.equal(JSON.parse(saved[OPTIONS]).arms, true);
  await choose({ body: true });
  await look();
  near((await look(LEVEL)).armR, HIGHEST, 1);
});

test('A raised forearm points where that of the person does, also if somebody has moved the hand of the character', async () => {
  const { e, look, openCamera } = await openEditorWithBody({ options: WITH_ARMS });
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
  const { e, cameras, choose, look, openCamera } = await openEditorWithBody({ options: { arms: true } });
  await openCamera();
  const [camera] = cameras;
  assert.deepEqual(camera.asked.map(sizeOf), [[320, 240]]);
  await choose({ body: true });
  await choose({ body: false });
  assert.deepEqual(camera.asked.map(sizeOf), [[320, 240], [1280, 720], [320, 240]]);
  assert.ok(camera.asked.every(({ facingMode }) => facingMode === 'user'));
  camera.applyConstraints = async () => {
    throw new Error('cannot');
  };
  await choose({ body: true });
  await look();
  near((await look(LEVEL)).armR, HIGHEST, 1);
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
  await choose({ body: true });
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
  await choose({ body: false });
  await choose({ body: true });
  says('cam.body.loading');
  await look(null, { seconds: 1 });
  says('cam.body.hidden');
  await look(null, { seconds: 4 });
  assert.equal(e.camHint.textContent, DICT.ja['cam.body.hidden']);
  await look();
  says('cam.body.ready');
});

test('The body goes on while the face cannot be seen', async () => {
  const { look, openCamera } = await openEditorWithBody({ options: WITH_ARMS });
  await openCamera();
  await look();
  const { lean, armR } = await look({ lean: 5, ...LEVEL }, { face: null, seconds: 4 });
  near(lean, 5, 0.2);
  near(armR, HIGHEST, 1);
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
  const { e, look, openCamera, keyframes } = await openEditorWithBody({ options: WITH_ARMS, model });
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
  near(armR, HIGHEST, 2);
  near(elbowR, 74 + 66 - HIGHEST, 2);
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

test('A body that nobody sees is left to the timeline during a take', async () => {
  for (const isOffline of [true, false]) {
    const { e, look, openCamera, keyframes } = await openEditorWithBody({ options: WITH_ARMS, model: { isOffline } });
    setArm(e, [[0, 0], [200, 80]]);
    setArm(e, [[0, 6]], 'lean');
    const { armR, lean } = keyframes();
    assert.deepEqual([armR.length, lean.length], [2, 1]);
    await openCamera();
    // Up to here the shoulders are in the picture, and then only the face is.
    await look();
    e.recordStart.onclick();
    await look(null, { seconds: 4 });
    const began = timelineAt(e);
    near((await look(null, { seconds: 0.5 })).armR, 40 * (began + 0.5), 5, 'the arm plays along');
    e.recordStart.onclick();
    const take = keyframes();
    assert.deepEqual([take.armR, take.lean], [armR, lean]);
  }
});

test('A take of the body without its arms has the lean, and leaves the arms to the timeline', async () => {
  const { e, look, openCamera, keyframes } = await openEditorWithBody({ options: { body: true } });
  setArm(e, [[0, 0], [200, 80]]);
  setArm(e, [[0, 20]], 'elbowR');
  setArm(e, [[0, 3]], 'signR');
  const { armR, elbowR, signR } = keyframes();
  await openCamera();
  await look();
  e.recordStart.onclick();
  await look({}, { seconds: 4 });
  const began = timelineAt(e);
  near((await look({ lean: 5, ...HAND_UP }, { seconds: 0.5 })).armR, 40 * (began + 0.5), 5, 'the arm plays along');
  await look({ lean: 5, ...HAND_UP }, { seconds: 1 });
  e.recordStart.onclick();
  const take = keyframes();
  assert.deepEqual([take.armR, take.elbowR, take.signR], [armR, elbowR, signR]);
  near(sampleTracks(take, began + 1.4, neutral).lean, 5, 0.3);
});

test('Arms that somebody asks for during a take glide there from the timeline', async () => {
  // They wait for the model, which may take its time.
  for (const late of [0, 7]) {
    const { e, look, openCamera, choose, keyframes } = await openEditorWithBody({ options: { body: true } });
    setArm(e, [[0, 30]]);
    await openCamera();
    await look();
    e.recordStart.onclick();
    await look(LEVEL, { seconds: 5 });
    await choose({ arms: true });
    await look(LEVEL, { seconds: 3, late });
    e.recordStart.onclick();
    const take = keyframes(),
      arms = Array.from({ length: 450 }, (_, i) => sampleTracks(take, i / 100, neutral).armR);
    near(arms[100], 30, 0.5);
    near(arms.at(-1), HIGHEST, 1.5);
    assert.ok(Math.min(...arms) > 29, `the arm drops to ${Math.min(...arms)} on its way`);
    // One picture of this test takes a tenth of a second.
    const between = arms.filter((arm) => arm > 31 && arm < HIGHEST - 1).length / 100;
    assert.ok(between > 0.18 && between < 1, `${between} seconds`);
  }
});

test('Arms that nobody asks for any more hang down in this take, and play along with the next one', async () => {
  const { e, look, openCamera, choose, keyframes } = await openEditorWithBody({ options: WITH_ARMS });
  await openCamera();
  await look();
  e.recordStart.onclick();
  await look(LEVEL, { seconds: 5 });
  await choose({ arms: false });
  await look(LEVEL, { seconds: 1 });
  e.recordStart.onclick();
  const { armR } = keyframes();
  near(sampleTracks({ armR }, 1, neutral).armR, HIGHEST, 1.5);
  near(sampleTracks({ armR }, 2.7, neutral).armR, 0, 1);

  e.recordStart.onclick();
  near((await look(LEVEL, { seconds: 1 })).armR, HIGHEST, 1.5, 'the timeline begins with it');
  await look(LEVEL, { seconds: 3 });
  e.recordStart.onclick();
  assert.deepEqual(keyframes().armR, armR);

  // The model may still have them when the take begins.
  await choose({ arms: true });
  await look(LEVEL);
  e.recordStart.onclick();
  await look(LEVEL, { seconds: 2.8 });
  assert.equal(e.recordNumber.textContent, '1');
  await choose({ arms: false });
  await look(LEVEL, { seconds: 2, late: 7 });
  e.recordStart.onclick();
  assert.deepEqual(keyframes().armR, armR);
});

test('A take of the body has the sign that was chosen, and none that the timeline began with', async () => {
  const { e, look, openCamera, keyframes } = await openEditorWithBody({ options: WITH_ARMS });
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

test('A body that comes into the picture during a take takes over from the timeline without a step', async () => {
  for (const { options, track, from } of [
    { options: WITH_ARMS, track: 'armR', from: 60 },
    { options: { body: true }, track: 'lean', from: 8 },
  ]) {
    const { e, look, openCamera, keyframes } = await openEditorWithBody({ options });
    setArm(e, [[0, from]], track);
    await openCamera();
    await look(null);
    e.recordStart.onclick();
    await look(null, { seconds: 5 });
    await look({}, { seconds: 3 });
    e.recordStart.onclick();
    const take = keyframes(),
      values = Array.from({ length: 450 }, (_, i) => sampleTracks(take, i / 100, neutral)[track]);
    near(values[100], from, from / 100, track);
    near(values.at(-1), 0, from / 40, track);
    // One picture of this test takes a tenth of a second.
    const between = values.filter((value) => value > from * 0.05 && value < from * 0.95).length / 100;
    assert.ok(between > 0.18 && between < 1, `${between} seconds for ${track}`);
  }
});

test('Arms that the camera finds where the timeline has them stay there', async () => {
  const { e, look, openCamera, keyframes } = await openEditorWithBody({ options: WITH_ARMS });
  setArm(e, [[0, HIGHEST]]);
  await openCamera();
  await look(null);
  e.recordStart.onclick();
  await look(null, { seconds: 5 });
  await look(LEVEL, { seconds: 3 });
  e.recordStart.onclick();
  const take = keyframes(),
    arms = Array.from({ length: 450 }, (_, i) => sampleTracks(take, i / 100, neutral).armR);
  for (const arm of arms) near(arm, HIGHEST, 1);
});

test('A model that breaks during a take leaves in there what it saw', async () => {
  for (const { options, track, keys, pose, value, slack } of [
    { options: WITH_ARMS, track: 'armR', keys: [[0, 10], [900, 30]], pose: LEVEL, value: HIGHEST, slack: 2 },
    { options: { body: true }, track: 'lean', keys: [[0, 2], [900, 8]], pose: { lean: 5 }, value: 5, slack: 0.5 },
  ]) {
    const { e, seen, look, openCamera, keyframes } = await openEditorWithBody({ options });
    setArm(e, keys, track);
    await openCamera();
    await look();
    e.recordStart.onclick();
    await look({}, { seconds: 3.5 });
    await look(pose, { seconds: 1.5 });
    const raised = timelineAt(e);
    seen.error = 'context lost';
    await look(pose, { seconds: 1.5 });
    const lowered = timelineAt(e);
    e.recordStart.onclick();
    const valueAt = (seconds) => sampleTracks(keyframes(), seconds, neutral)[track];
    near(valueAt(0.1), 0, slack / 2);
    near(valueAt(raised), value, slack);
    near(valueAt(lowered), 0, slack, 'an arm that nobody watches hangs down, and the body is upright');
  }
});

test('The mouse finds the arms down and the body upright after the camera had them', async () => {
  const { e, look, openCamera } = await openEditorWithBody({ options: WITH_ARMS });
  await openCamera();
  await look();
  const shown = await look({ lean: 5, ...HAND_UP }, { face: { mouth: { gap: 0.2 } } });
  assert.ok(shown.armR > 40 && shown.elbowR > 65 && shown.lean > 4 && shown.open > 0.5, JSON.stringify(shown));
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

const WITH_HANDS = { ...WITH_ARMS, hands: true };
const RIGHT_SIGNS = (e) => e.signs.children[0].children[1].children;
const signOn = (e) => RIGHT_SIGNS(e).findIndex((button) => button.attributes['aria-pressed'] === 'true');
// What the right hand does after somebody has held a hand like this for a while.
const signAfter = async ({ e, look }, body, hand) => {
  await look(body, { hand });
  return signOn(e);
};
const [AUTO, FIST, POINT, PEACE] = [0, 2, 3, 4];

test('A raised hand makes the sign of a person once somebody asks for it', async () => {
  const editor = await openEditorWithBody({ options: { body: true } }),
    { e, workersFor, look, openCamera, choose, saved } = editor;
  await openCamera();
  assert.equal(e.camOptHands.disabled, true, 'the hands need the arms');
  await choose({ arms: true });
  assert.deepEqual([workersFor('body').length, workersFor('hands').length], [1, 0]);
  assert.equal(e.camHandsNote.textContent, DICT.ja['cam.hands.off']);
  await choose({ hands: true });
  assert.deepEqual([workersFor('body').length, workersFor('hands').length], [1, 1]);
  assert.equal(JSON.parse(saved[OPTIONS]).hands, true);
  await look();
  assert.equal(e.camHandsNote.textContent, DICT.ja['cam.hands.ready']);
  const { wristR } = await look(HAND_UP, { hand: { sign: 'peace', direction: 165 } });
  assert.equal(signOn(e), PEACE);
  assert.ok(wristR < -5, `the wrist is at ${wristR}`);
  assert.equal(await signAfter(editor, HAND_UP, { sign: 'fist', isBack: true }), FIST, 'both sides of a sign have one button');
  // The arm hangs down again.
  assert.equal(await signAfter(editor, {}, { sign: 'fist' }), AUTO);
  await look(HAND_UP, { hand: { sign: 'fist' } });
  await choose({ arms: false });
  assert.equal(workersFor('hands')[0].isStopped, true);
  assert.equal(await signAfter(editor, HAND_UP, { sign: 'fist' }), AUTO);
});

test('A sign that is chosen by hand stays, until somebody leaves it to the camera again', async () => {
  const editor = await openEditorWithBody({ options: WITH_HANDS }),
    { e, look, openCamera } = editor;
  await openCamera();
  await look();
  await look(HAND_UP, { hand: { sign: 'peace' } });
  RIGHT_SIGNS(e)[POINT].onclick();
  assert.equal(await signAfter(editor, HAND_UP, { sign: 'peace' }), POINT);
  RIGHT_SIGNS(e)[AUTO].onclick();
  assert.equal(await signAfter(editor, HAND_UP, { sign: 'peace' }), PEACE);
  // What the camera has seen was nobody's choice, so it does not stay after the camera.
  e.camClose.onclick();
  assert.equal(signOn(e), AUTO);
  await openCamera();
  await look();
  assert.equal(await signAfter(editor, HAND_UP, { sign: 'fist' }), FIST);
  RIGHT_SIGNS(e)[POINT].onclick();
  e.camClose.onclick();
  assert.equal(signOn(e), POINT);
  await openCamera();
  await look();
  e.rest.onclick();
  assert.equal(signOn(e), AUTO, 'everything starts anew');
});

test('A take has the signs of the camera, and the wrists', async () => {
  const { e, look, openCamera, keyframes } = await openEditorWithBody({ options: WITH_HANDS });
  await openCamera();
  await look(HAND_UP, { hand: { sign: 'fist' } });
  e.recordStart.onclick();
  await look(HAND_UP, { seconds: 4, hand: { sign: 'fist', direction: 160 } });
  await look(HAND_UP, { seconds: 1, hand: { sign: 'peace', direction: 160 } });
  e.recordStart.onclick();
  const { signR, wristR } = keyframes();
  // The timeline repeats, so a take ends as it began.
  assert.deepEqual(signR.map(([, sign]) => sign), [FIST, PEACE, FIST]);
  assert.ok(sampleTracks({ wristR }, 0.5, neutral).wristR < -5);
});

test('The face of somebody at the camera is saved without the sign that the camera sees', async () => {
  const { e, look, openCamera, downloads } = await openEditorWithBody({ options: WITH_HANDS });
  await openCamera();
  await look();
  await look(HAND_UP, { hand: { sign: 'peace' }, face: { mouth: { gap: 0.18 } } });
  assert.equal(signOn(e), PEACE);
  RIGHT_SIGNS(e)[AUTO].onclick();
  const facesNow = () => {
    e.faceNew.onclick();
    e.save.onclick();
    return JSON.parse(downloads.pop().parts.join('')).expressions.at(-1).values;
  };
  assert.deepEqual(['signR', 'wristR'].filter((key) => key in facesNow()), []);
  RIGHT_SIGNS(e)[POINT].onclick();
  assert.equal(facesNow().signR, POINT);
});

test('Arms go on without the model of the hands', async () => {
  const { e, look, openCamera, says } = await openEditorWithBody({ options: WITH_HANDS, model: { handsOffline: true } });
  await openCamera();
  await look();
  says('cam.body.ready');
  assert.equal(e.camHandsNote.textContent, DICT.ja['cam.hands.failed'].replace('{reason}', 'no hands'));
  const { armR } = await look(HAND_UP, { hand: { sign: 'fist' } });
  assert.ok(armR > 40);
  assert.equal(signOn(e), AUTO);
});

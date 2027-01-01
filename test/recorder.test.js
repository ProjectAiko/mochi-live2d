import test from 'node:test';
import assert from 'node:assert/strict';
import { attachVideo, settle } from './fake-camera.js';
import { createTracking } from './fake-watcher.js';
import { TextUrl, createWindow, openEditor, openTab, poseRows, timelineAt } from './open-editor.js';

const STEP = 0.05;
const BY_MOUSE = ['blink', 'breath', 'gaze', 'gazeY', 'pitch', 'roll', 'yaw'];

const choose = (e, name) => e.recordSources.children.find((b) => b.dataset.source === name).onclick();

// The editor with its timeline open. Nothing moves until a test lets time pass.
async function openTimeline(camera) {
  const page = {};
  const editor = await openEditor({ window: createWindow(page), URL: TextUrl, performance, ...camera?.globals });
  const { elements: e, downloads } = editor;
  if (camera) attachVideo(e);
  e.filesPage.hidden = e.settingsModal.hidden = true;
  // A stage without a size takes no time to draw.
  Object.defineProperty(e.screen, 'clientHeight', { value: 0 });
  e.stage.getBoundingClientRect = () => ({ left: 0, top: 0, width: 640, height: 640 });
  let now = 0;
  editor.tick(now);
  openTab(e, 'animation');
  return {
    ...editor, e, page,
    // Calls `each` with the time that has passed before every frame.
    run(seconds, each) {
      const frames = Math.round(seconds / STEP);
      for (let i = 1; i <= frames; i++) {
        each?.(i * STEP);
        editor.tick((now += STEP * 1000));
      }
    },
    // The same with a camera, which answers after every picture.
    async watch(seconds) {
      for (let i = 0; i < Math.round(seconds / STEP); i++) {
        editor.tick((now += STEP * 1000));
        await camera.settle();
      }
    },
    point: (x, y = 0) => page.pointermove({ clientX: 320 * (1 + x), clientY: 320 * (1 + y) }),
    press(key, target = { tagName: 'BODY' }) {
      let isHandled = false;
      page.keydown({ key, target, stopPropagation() {}, preventDefault: () => (isHandled = true) });
      return isHandled;
    },
    set(time, name, value) {
      e.keySeek.oninput({ target: { value: time } });
      e.keyTrack.value = name;
      e.keyTrack.onchange();
      e.keyValue.value = value;
      e.keyValue.oninput();
      e.keySet.onclick();
    },
    async keyframes() {
      e.save.onclick();
      return JSON.parse(await downloads.pop().text()).keyframes ?? {};
    },
  };
}

const [BLINK, BLUSH, BROW, ARM, WIND] = ['blink', 'blush', 'brow', 'armR', 'wind'];
const sliderOf = (e, key) => +poseRows(e)[key].children[1].value;
const yawOf = (e) => sliderOf(e, 'yaw');

test('The mouse can be recorded, and the take plays back as it was', async () => {
  const { e, run, point, keyframes } = await openTimeline();
  choose(e, 'mouse');
  assert.equal(e.recordCount.hidden, true);
  e.recordStart.onclick();
  point(0);
  run(STEP);
  assert.equal(e.recordCount.hidden, false);
  assert.equal(e.recordNumber.textContent, '3');
  assert.deepEqual([e.keyMoves.inert, e.keyScroll.inert, e.keyEditor.inert], [true, true, true]);
  // Whatever happens before the start is not part of the take.
  run(2.5, (s) => point(s < 1 ? -1 : 0));
  assert.equal(e.recordNumber.textContent, '1');
  assert.deepEqual(await keyframes(), {});
  run(0.5 + STEP);
  assert.equal(e.recordCount.hidden, true);
  assert.equal(e.stage.classList.contains('is-recording'), true);
  assert.match(e.status.textContent, /記録中/);

  const seen = [];
  run(9.9, (s) => {
    seen.push(yawOf(e));
    point(Math.sin(s), 0.5 * Math.cos(s));
  });
  assert.equal(e.stage.classList.contains('is-recording'), true);
  assert.ok(timelineAt(e) > 9.8);
  // It ends by itself at the end of the timeline.
  run(0.2);
  assert.equal(e.stage.classList.contains('is-recording'), false);
  assert.deepEqual([e.keyMoves.inert, e.keyScroll.inert, e.keyEditor.inert], [false, false, false]);
  assert.match(e.status.textContent, /記録しました/);
  assert.equal(timelineAt(e), 0);
  assert.deepEqual(Object.keys(await keyframes()).sort(), BY_MOUSE);

  let furthest = 0;
  for (let i = 0; i < 180; i++) {
    e.keySeek.oninput({ target: { value: i * STEP * 100 } });
    furthest = Math.max(furthest, Math.abs(yawOf(e) - seen[i]));
  }
  assert.ok(furthest < 1.2, `off by ${furthest} degrees`);

  // One step takes the whole take away again.
  e.editUndo.onclick();
  assert.deepEqual(await keyframes(), {});
  e.editRedo.onclick();
  assert.deepEqual(Object.keys(await keyframes()).sort(), BY_MOUSE);
});

test('A take ends with the button, the space bar or a click on the character', async () => {
  const { e, run, point, press, keyframes } = await openTimeline();
  choose(e, 'mouse');
  const lengthAfter = async (stop) => {
    e.recordStart.onclick();
    point(0.2);
    run(3 + STEP);
    run(2, (s) => point(0.2 + s / 4));
    stop();
    assert.equal(e.recordStart.classList.contains('on'), false);
    const { yaw } = await keyframes();
    e.editUndo.onclick();
    return yaw.at(-1)[0];
  };
  // Two seconds and the way back.
  const both = [200, 260 + 1];
  for (const stop of [
    () => e.recordStart.onclick(),
    () => assert.ok(press(' ')),
    () => e.screen.onpointerdown({ button: 0 }),
  ]) {
    const last = await lengthAfter(stop);
    assert.ok(last > both[0] && last <= both[1], `ended at ${last}`);
  }
  // The space bar already presses the button when it has the focus, and belongs
  // to the text in a field.
  e.recordStart.onclick();
  run(3.5);
  for (const target of [e.recordStart, { tagName: 'INPUT', type: 'text' }]) {
    assert.equal(press(' ', target), false);
    assert.equal(e.stage.classList.contains('is-recording'), true);
  }
  e.recordStart.onclick();
});

test('On a touch screen the finger steers the character without ending the take', async () => {
  const { e, run, point, keyframes } = await openTimeline();
  choose(e, 'mouse');
  e.recordStart.onclick();
  run(3 + STEP);
  e.screen.onpointerdown({ button: 0, pointerType: 'touch' });
  run(2, (s) => point(s / 2));
  assert.equal(e.stage.classList.contains('is-recording'), true);
  e.recordStart.onclick();
  assert.ok((await keyframes()).yaw.some(([, value]) => value > 15));
});

test('Escape drops a take, and stopping early starts none', async () => {
  const { e, run, point, press, set, keyframes } = await openTimeline();
  set(300, 'yaw', 12);
  const before = await keyframes();
  choose(e, 'mouse');
  for (const seconds of [1, 5]) {
    e.recordStart.onclick();
    run(seconds, () => point(1));
    assert.ok(press('Escape'));
    assert.equal(e.recordCount.hidden, true);
    assert.equal(e.stage.classList.contains('is-recording'), false);
    assert.deepEqual(await keyframes(), before, seconds + ' s');
  }
  e.recordStart.onclick();
  run(1);
  e.recordStart.onclick();
  run(5);
  assert.deepEqual(await keyframes(), before);
  // Without a take the keys have their usual meaning.
  assert.equal(press('Escape'), false);
  assert.equal(press(' '), false);
  // A click does not cut the countdown short. It may be the way to the character.
  e.recordStart.onclick();
  run(1);
  e.screen.onpointerdown({ button: 0 });
  run(2.5);
  assert.equal(e.stage.classList.contains('is-recording'), true);
});

test('The mouse leaves the other tracks alone, and they play along', async () => {
  const { e, run, point, set, keyframes } = await openTimeline();
  set(0, 'blink', 0);
  set(200, 'blink', 1);
  set(300, 'yaw', 30);
  set(900, 'blush', 0.8);
  const before = await keyframes();
  choose(e, 'mouse');
  e.recordStart.onclick();
  point(-0.5);
  run(3 + STEP);
  assert.equal(sliderOf(e, BLINK), 0);
  run(1);
  assert.ok(Math.abs(sliderOf(e, BLINK) - 0.5) < 0.03, 'the eyes are at ' + sliderOf(e, BLINK));
  assert.ok(Math.abs(yawOf(e) + 13) < 0.5, 'the head is at ' + yawOf(e));
  run(1);
  e.recordStart.onclick();
  const after = await keyframes();
  assert.deepEqual(after.blink, before.blink);
  assert.deepEqual(after.blush, before.blush);
  assert.ok(after.yaw.every(([, value]) => value < 0));
  assert.equal(sliderOf(e, BLUSH), 0.8);
});

test('Mouse mode goes on after a take with the face and the wind from before', async () => {
  const { e, run, point, press, set } = await openTimeline();
  set(0, 'blink', 1);
  openTab(e, 'pose');
  for (const [key, value] of [[BLINK, 0], [BLUSH, 0.6], [WIND, 1.5]]) {
    const slider = poseRows(e)[key].children[1];
    slider.value = value;
    slider.oninput();
  }
  e.modeMouse.onclick();
  openTab(e, 'animation');
  for (const stop of [() => e.recordStart.onclick(), () => press('Escape')]) {
    e.recordStart.onclick();
    run(5, () => point(0.5));
    assert.deepEqual([BLINK, WIND].map((key) => sliderOf(e, key)), [1, 1.5]);
    stop();
    run(1);
    assert.deepEqual([BLINK, BLUSH, WIND].map((key) => sliderOf(e, key)), [0, 0.6, 1.5]);
    assert.ok(yawOf(e) > 10, 'the mouse no longer moves the head');
  }
});

test('A face that is put on during a take is recorded with it', async () => {
  const { e, run, keyframes } = await openTimeline();
  choose(e, 'mouse');
  e.recordStart.onclick();
  run(4 + STEP);
  e.exprBar.children.find((b) => b.dataset.expr === 'angry').onclick();
  run(1);
  assert.equal(e.stage.classList.contains('is-recording'), true);
  e.recordStart.onclick();
  const { brow } = await keyframes();
  assert.ok(brow.some(([at, value]) => at > 100 && value === -1), JSON.stringify(brow));
  assert.equal(sliderOf(e, BROW), 0);
});

test('Changing the mode or the tab keeps the take, and another character does not get it', async () => {
  const { e, run, point, downloads, keyframes } = await openTimeline();
  choose(e, 'mouse');
  const start = () => {
    e.recordStart.onclick();
    run(5, () => point(0.8));
    assert.equal(e.stage.classList.contains('is-recording'), true);
  };
  const isKept = async () => {
    assert.equal(e.stage.classList.contains('is-recording'), false);
    const kept = Object.keys(await keyframes()).length > 0;
    e.editUndo.onclick();
    assert.deepEqual(await keyframes(), {});
    return kept;
  };
  start();
  e.modeIdle.onclick();
  assert.match(e.status.textContent, /待機中/);
  assert.ok(await isKept());
  start();
  e.keyPlay.onclick();
  assert.match(e.status.textContent, /キーフレーム/);
  assert.ok(await isKept());
  start();
  openTab(e, 'pose');
  assert.ok(await isKept());

  openTab(e, 'animation');
  e.save.onclick();
  const settings = downloads.pop();
  start();
  await e.file.onchange({ target: { files: [settings] } });
  assert.equal(e.stage.classList.contains('is-recording'), false);
  assert.deepEqual(await keyframes(), {});
});

test('Undo waits until the take is over', async () => {
  const { e, page, run, point, set, keyframes } = await openTimeline();
  set(100, 'yaw', 5);
  choose(e, 'mouse');
  e.recordStart.onclick();
  run(5, (s) => point(s < 4 ? 0 : -0.8));
  page.keydown({ key: 'z', metaKey: true, target: { tagName: 'BODY' }, preventDefault() {}, stopPropagation() {} });
  assert.equal(e.stage.classList.contains('is-recording'), true);
  e.recordStart.onclick();
  assert.ok((await keyframes()).yaw.length > 1);
  e.editUndo.onclick();
  assert.deepEqual((await keyframes()).yaw, [[100, 5]]);
});

test('A take with the camera waits for a calibrated face and records all of it', async () => {
  const seen = { face: null },
    cameras = [];
  const { e, watch, set, keyframes } = await openTimeline(createTracking(seen, cameras));
  set(700, 'cheekPuff', 1);
  assert.ok(e.recordSources.children[0].classList.contains('on'));
  e.recordStart.onclick();
  await settle();
  assert.equal(cameras.length, 1);
  // Nobody is there yet.
  await watch(4);
  assert.equal(e.recordCount.hidden, false);
  assert.equal(e.recordNumber.textContent, '');
  seen.face = {};
  await watch(1);
  assert.equal(e.recordNumber.textContent, '3');
  await watch(3);
  assert.equal(e.stage.classList.contains('is-recording'), true);
  seen.face = { turn: 15, side: -7, mouth: { gap: 0.18 } };
  await watch(2);
  const yaw = yawOf(e);
  assert.ok(Math.abs(yaw) > 14, 'turned to ' + yaw);
  e.recordStart.onclick();

  const after = await keyframes();
  assert.ok(Math.abs(after.yaw.find(([at]) => at > 100)[1] - yaw) < 1.5);
  assert.ok(after.open.some(([, value]) => value > 0.6));
  assert.ok(after.bodyX.some(([, value]) => value > 0.4), JSON.stringify(after.bodyX));
  // The camera moves every track. Nothing of an earlier take stays.
  assert.equal(after.cheekPuff, undefined);
  // It was only on for the take.
  assert.equal(cameras[0].stopped, true);
  assert.equal(timelineAt(e), 0);
});

test('A camera that only watches the face leaves the arms to the timeline', async () => {
  const seen = { face: {} };
  const { e, watch, set, keyframes } = await openTimeline(createTracking(seen));
  set(0, 'armR', 0);
  set(200, 'armR', 80);
  set(400, 'yaw', 20);
  const before = await keyframes();
  e.recordStart.onclick();
  await settle();
  await watch(4);
  assert.equal(e.stage.classList.contains('is-recording'), true);
  const began = timelineAt(e);
  await watch(1);
  assert.ok(Math.abs(sliderOf(e, ARM) - 40 * (began + 1)) < 2, 'the arm is at ' + sliderOf(e, ARM));
  e.recordStart.onclick();
  const after = await keyframes();
  assert.deepEqual(after.armR, before.armR);
  assert.equal(after.yaw, undefined);
});

test('A sign that is on goes into a take, unless the timeline has signs that play along', async () => {
  const [FIST, PEACE] = [2, 4];
  for (const source of ['camera', 'mouse']) {
    const { e, watch, set, keyframes } = await openTimeline(createTracking({ face: {} })),
      signs = (row) => e.signs.children[row].children[1].children,
      chosen = () => [0, 1].map((row) => signs(row).findIndex(({ attributes }) => attributes['aria-pressed'] === 'true'));
    set(0, 'signL', 0);
    set(100, 'signL', PEACE);
    const before = await keyframes();
    openTab(e, 'pose');
    await (source === 'camera' ? e.modeCamera : e.modeMouse).onclick();
    await settle();
    signs(0)[FIST].onclick();
    signs(1)[FIST].onclick();
    await watch(1);
    openTab(e, 'animation');
    e.recordStart.onclick();
    await watch(3 + 2 * STEP);
    assert.deepEqual(chosen(), [FIST, 0], source);
    await watch(2);
    assert.equal(e.stage.classList.contains('is-recording'), true);
    assert.deepEqual(chosen(), [FIST, PEACE], source);
    e.recordStart.onclick();
    const { signR, signL } = await keyframes();
    assert.deepEqual({ signR, signL }, { signR: [[0, FIST]], ...before }, source);
    // What only played along is gone again.
    await watch(1);
    assert.deepEqual(chosen(), [FIST, FIST], source);
  }
});

test('A sign stays on when something else than the current mode is recorded', async () => {
  const FIST = 2;
  for (const [mode, source] of [['modeMouse', 'camera'], ['modeCamera', 'mouse']]) {
    const { e, watch, keyframes } = await openTimeline(createTracking({ face: {} })),
      signs = e.signs.children[0].children[1].children,
      isOn = () => signs[FIST].attributes['aria-pressed'] === 'true';
    openTab(e, 'pose');
    await e[mode].onclick();
    await settle();
    signs[FIST].onclick();
    await watch(1);
    openTab(e, 'animation');
    choose(e, source);
    e.recordStart.onclick();
    await settle();
    await watch(5);
    assert.equal(e.stage.classList.contains('is-recording'), true, source);
    assert.ok(isOn(), source);
    e.recordStart.onclick();
    assert.deepEqual((await keyframes()).signR, [[0, FIST]], source);
  }
});

test('A camera that is on already stays on and keeps its calibration', async () => {
  const seen = { face: { turn: 10 } },
    cameras = [];
  const { e, watch, keyframes } = await openTimeline(createTracking(seen, cameras));
  openTab(e, 'pose');
  await e.modeCamera.onclick();
  await settle();
  await watch(1);
  openTab(e, 'animation');
  assert.equal(cameras[0].stopped, false);
  assert.equal(e.keyEditor.hidden, false);
  seen.face = { turn: 25 };
  e.recordStart.onclick();
  await watch(3 + 2 * STEP);
  assert.equal(e.stage.classList.contains('is-recording'), true);
  await watch(1);
  e.screen.onpointerdown({ button: 0, pointerType: 'touch' });
  assert.equal(cameras.length, 1);
  assert.equal(cameras[0].stopped, false);
  assert.match(e.status.textContent, /記録しました/);
  assert.equal(timelineAt(e), 0);
  const { yaw } = await keyframes();
  assert.ok(Math.abs(yaw[0][1]) > 10, 'starts at ' + yaw[0]);
  // The first thing that is done on the timeline ends the tracking, as before.
  e.keySeek.oninput({ target: { value: 100 } });
  assert.equal(cameras[0].stopped, true);
});

test('Without a camera nothing is recorded, and the reason stays on the screen', async () => {
  for (const navigator of [
    {},
    { mediaDevices: { getUserMedia: () => Promise.reject(new Error('refused')) } },
  ]) {
    const { e, run, keyframes } = await openTimeline({ globals: { ...createTracking({}).globals, navigator } });
    e.recordStart.onclick();
    await settle();
    run(5);
    assert.equal(e.recordCount.hidden, true);
    assert.deepEqual([e.keyMoves.inert, e.keyScroll.inert, e.keyEditor.inert], [false, false, false]);
    assert.equal(e.stage.classList.contains('is-recording'), false);
    assert.match(e.status.textContent, navigator.mediaDevices ? /refused/ : /カメラ非対応/);
    assert.deepEqual(await keyframes(), {});
  }
});

test('Giving up while the camera opens turns it off again', async () => {
  const cameras = [];
  const { e, watch, press } = await openTimeline(createTracking({ face: {} }, cameras));
  e.recordStart.onclick();
  assert.ok(press('Escape'));
  await settle();
  await watch(5);
  assert.equal(cameras[0].stopped, true);
  assert.equal(e.camBox.hidden, true);
  assert.equal(e.stage.classList.contains('is-recording'), false);
});

test('One track can be emptied on its own', async () => {
  const { e, set, keyframes } = await openTimeline();
  set(100, 'yaw', 5);
  set(300, 'yaw', 9);
  set(200, 'brow', 1);
  e.keyTrack.value = 'yaw';
  e.keyTrack.onchange();
  assert.equal(e.keyClear.disabled, false);
  e.keyClear.onclick();
  assert.deepEqual(await keyframes(), { brow: [[200, 1]] });
  assert.equal(e.keyClear.disabled, true);
  e.editUndo.onclick();
  assert.equal((await keyframes()).yaw.length, 2);
});

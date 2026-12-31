import test from 'node:test';
import assert from 'node:assert/strict';
import { MOST_FACES } from '../src/faces.js';
import { IDLE_STYLES } from '../src/idle.js';
import { ACTIONS, EXPRESSION_NAMES, VIEWS } from '../src/live-protocol.js';
import { attachVideo, settle } from './fake-camera.js';
import { createTracking } from './fake-watcher.js';
import { TextUrl, createWindow, openEditor, poseRows } from './open-editor.js';

const STEP = 0.05;
const [YAW, PITCH, BLINK, HAPPY_EYE, OPEN, BLUSH, BROW, BREATH] = [
  'yaw', 'pitch', 'blink', 'happyEye', 'open', 'blush', 'brow', 'breath',
];

// The editor with everything around the faces of a character. Nothing moves
// until a test lets time pass.
async function openFaces({ camera, saved = {} } = {}) {
  const page = {},
    window = createWindow(page, saved);
  let now = 0;
  const editor = await openEditor({
    window, localStorage: window.localStorage, URL: TextUrl, ...camera?.globals, performance: { now: () => now },
  });
  const { elements: e, downloads, document } = editor;
  if (camera) attachVideo(e);
  e.filesPage.hidden = e.settingsModal.hidden = true;
  // A stage without a size takes no time to draw.
  Object.defineProperty(e.screen, 'clientHeight', { value: 0 });
  e.stage.getBoundingClientRect = () => ({ left: 0, top: 0, width: 640, height: 640 });
  const run = (seconds, each) => {
    for (let i = 1; i <= Math.round(seconds / STEP); i++) {
      editor.tick((now += STEP * 1000));
      each?.(i * STEP);
    }
  };
  // The same with a camera, which answers after every picture.
  const watch = async (seconds) => {
    for (let i = 0; i < Math.round(seconds / STEP); i++) {
      run(STEP);
      await camera.settle();
    }
  };
  editor.tick(now);
  const read = async () => (e.save.onclick(), JSON.parse(await downloads.pop().text()));
  return {
    ...editor, e, page, saved, run, watch, read, document,
    slider: (key) => +poseRows(e)[key].children[1].value,
    slide(key, value) {
      const input = poseRows(e)[key].children[1];
      input.value = value;
      input.oninput();
    },
    async load(settings) {
      await e.file.onchange({ target: { files: [new Blob([JSON.stringify(settings)])] } });
    },
    // The faces as they are stored.
    faces: async () => (await read()).expressions ?? [],
    rename(name) {
      e.faceName.focus();
      e.faceName.value = name;
      e.faceName.onkeydown({ key: 'Enter' });
    },
    press(code, { key = code.at(-1).toLowerCase(), target = { tagName: 'BODY' }, ...more } = {}) {
      let isHandled = false;
      const stop = () => {};
      page.keydown({
        code, key, target, ...more,
        preventDefault: () => (isHandled = true), stopPropagation: stop, stopImmediatePropagation: stop,
      });
      return isHandled;
    },
  };
}

const names = (bar) => bar.children.map(({ textContent }) => textContent);
const lit = (bar, key) => bar.children.filter((b) => b.classList.contains('on')).map((b) => b.dataset[key]);
const pick = (bar, key, value) => bar.children.find((b) => b.dataset[key] === value);
const own = (e) => e.faceList.children;
const tabOf = (e) => e.tabs.children.find((b) => b.classList.contains('on'))?.dataset.tab;

test('What the sliders show becomes a face with buttons in every bar', async () => {
  const { e, slide, slider, faces, document } = await openFaces();
  assert.deepEqual([e.faceEmpty.hidden, e.faceList.hidden, e.faceEditor.hidden], [false, true, true]);
  e.modeManual.onclick();
  slide(BROW, -0.6);
  slide(YAW, 12);
  slide(BREATH, 0.5);
  e.tabs.children.find((b) => b.dataset.tab === 'physics').onclick();
  e.faceAdd.onclick();
  const [face] = await faces();
  assert.match(face.id, /^my-/);
  // Breath goes on under a face, so it is no part of it.
  assert.deepEqual({ ...face, id: 0 }, { id: 0, name: '新しい表情', values: { yaw: 12, brow: -0.6 } });
  for (const [bar, key] of [[e.exprBar, 'expr'], [e.liveExpressions, 'name']]) {
    assert.equal(bar.children.length, 13);
    assert.equal(bar.children.at(-1).textContent, '新しい表情');
    assert.equal(bar.children.at(-1).dataset[key], face.id);
  }
  assert.deepEqual(names(e.faceList), ['新しい表情']);
  assert.deepEqual([e.faceEmpty.hidden, e.faceList.hidden, e.faceEditor.hidden], [true, false, false]);
  // It is named next, wherever the user came from.
  assert.equal(tabOf(e), 'pose');
  assert.equal(document.activeElement, e.faceName);
  assert.equal(e.faceName.value, '新しい表情');
  assert.deepEqual([lit(e.exprBar, 'expr'), lit(e.faceList, 'face')], [[face.id], [face.id]]);
  assert.deepEqual([slider(YAW), slider(BROW), slider(BREATH)], [12, -0.6, 0.5]);
  assert.match(e.status.textContent, /保存しました/);
});

test('A new face is what the sliders say, even before the character has got there', async () => {
  const { e, run, slide, faces } = await openFaces();
  run(3);
  // Two frames after an idle motion ends, the head is still on its way back.
  slide(BLUSH, 0.9);
  run(2 * STEP);
  e.faceAdd.onclick();
  assert.deepEqual((await faces())[0].values, { blush: 0.9 });
});

test('A face that lies over the sliders moves onto them when it is saved', async () => {
  for (const start of ['modeManual', 'play', 'rest']) {
    const { e, run, slide, slider, faces } = await openFaces();
    e[start].onclick();
    if (start === 'modeManual') slide(BLUSH, 0.4);
    run(0.5);
    pick(e.liveExpressions, 'name', 'angry').onclick();
    run(1);
    e.faceNew.onclick();
    const [{ values }] = await faces();
    assert.deepEqual([values.brow, slider(BROW)], [-1, -1], start);
    if (start === 'modeManual') assert.deepEqual([values.blush, slider(BLUSH), slider(YAW)], [0.4, 0.4, 4]);
    // Otherwise this button would offer to replace it with what is on the sliders.
    assert.equal(e.faceApply.disabled, true, start);
    assert.deepEqual(lit(e.liveExpressions, 'name'), [], start);
  }
});

test('Without an expression there is nothing to save, and the sliders come up instead', async () => {
  const { e, page, slide, slider, run, faces } = await openFaces();
  run(3);
  for (const mode of [() => {}, () => e.modeMouse.onclick(), () => e.rest.onclick()]) {
    mode();
    e.faceNew.onclick();
    assert.deepEqual(await faces(), []);
    assert.equal(e.modeManual.classList.contains('on'), true);
    assert.equal(tabOf(e), 'pose');
    assert.match(e.status.textContent, /スライダー/);
    e.modeIdle.onclick();
    run(1);
  }
  // A face that is on over the idle motion is where the sliders start.
  pick(e.exprBar, 'expr', 'angry').onclick();
  e.faceNew.onclick();
  assert.deepEqual(await faces(), []);
  assert.deepEqual([slider(BROW), slider(YAW)], [-1, 4]);
  slide(BLUSH, 0.9);
  e.faceNew.onclick();
  assert.equal((await faces())[0].values.blush, 0.9);
  assert.equal((await faces())[0].values.brow, -1);
  // The way of the mouse to the button is no part of a face either.
  e.modeMouse.onclick();
  page.pointermove({ clientX: 620, clientY: 640 });
  run(1);
  assert.ok(slider(YAW) > 20 && slider(PITCH) < -20);
  pick(e.exprBar, 'expr', 'shy').onclick();
  e.faceNew.onclick();
  assert.equal((await faces()).length, 1);
  assert.deepEqual([slider(YAW), slider(PITCH), slider(BLUSH)], [-12, -8, 1]);
});

test('A face can be renamed, changed and deleted, and undo brings everything back', async () => {
  const { e, slide, slider, faces, rename, run } = await openFaces();
  e.modeManual.onclick();
  slide(BROW, 1);
  e.faceNew.onclick();
  assert.equal(e.faceApply.disabled, true, 'nothing has changed yet');
  rename('  しくしく ');
  assert.deepEqual([names(e.faceList), e.faceName.value], [['しくしく'], 'しくしく']);
  slide(BLUSH, 0.4);
  assert.deepEqual([e.faceApply.disabled, e.faceApply.textContent], [false, '更新']);
  assert.equal((await faces())[0].values.blush, undefined, 'only the button saves it');
  e.faceApply.onclick();
  assert.deepEqual((await faces())[0].values, { blush: 0.4, brow: 1 });
  assert.equal(e.faceApply.disabled, true);

  // Elsewhere the button leads to the sliders.
  e.modeIdle.onclick();
  run(1);
  assert.deepEqual([e.faceApply.disabled, e.faceApply.textContent], [false, '調整']);
  e.faceApply.onclick();
  assert.equal(e.modeManual.classList.contains('on'), true);
  assert.deepEqual([slider(BLUSH), slider(BROW), slider(YAW)], [0.4, 1, 0]);
  assert.equal(e.faceApply.textContent, '更新');

  e.faceDelete.onclick();
  assert.deepEqual(await faces(), []);
  assert.deepEqual([own(e).length, e.exprBar.children.length, e.liveExpressions.children.length], [0, 12, 12]);
  assert.deepEqual([e.faceEmpty.hidden, e.faceEditor.hidden], [false, true]);
  assert.match(e.status.textContent, /しくしく/);
  const steps = [];
  for (let i = 0; i < 4; i++) {
    e.editUndo.onclick();
    steps.push((await faces()).map(({ name, values }) => [name, values.blush])[0]);
  }
  assert.deepEqual(steps, [['しくしく', 0.4], ['しくしく', undefined], ['新しい表情', undefined], undefined]);
  assert.equal(e.editUndo.disabled, true);
  for (let i = 0; i < 3; i++) e.editRedo.onclick();
  assert.deepEqual(names(e.exprBar).at(-1), 'しくしく');
  assert.equal(e.faceEditor.hidden, false, 'the same face is still chosen');
});

test('The focus goes to the next face when one is deleted', async () => {
  const { e, slide, rename, document } = await openFaces();
  e.modeManual.onclick();
  for (const name of ['A', 'B', 'C']) {
    slide(BROW, 1);
    e.faceNew.onclick();
    rename(name);
  }
  const steps = [];
  for (const name of ['B', 'C', 'A']) {
    own(e).find(({ textContent }) => textContent === name).onclick();
    e.faceDelete.focus();
    e.faceDelete.onclick();
    steps.push(document.activeElement === e.faceNew ? 'add' : document.activeElement?.textContent);
  }
  assert.deepEqual(steps, ['C', 'A', 'add']);
});

test('The name field keeps what it had unless a name is given', async () => {
  const { e, slide, rename, faces } = await openFaces();
  e.modeManual.onclick();
  slide(BROW, 1);
  e.faceNew.onclick();
  rename('A');
  rename('   ');
  assert.equal(e.faceName.value, 'A');
  e.faceName.focus();
  e.faceName.value = 'B';
  // Enter and Escape belong to the input method until the word is there.
  for (const more of [{ isComposing: true }, { keyCode: 229 }])
    for (const key of ['Enter', 'Escape']) e.faceName.onkeydown({ key, ...more });
  assert.equal(e.faceName.value, 'B');
  assert.equal((await faces())[0].name, 'A');
  e.faceName.onkeydown({ key: 'Escape' });
  assert.equal(e.faceName.value, 'A');
  // Leaving the field is enough.
  e.faceName.focus();
  e.faceName.value = 'C';
  e.faceName.blur();
  assert.equal((await faces())[0].name, 'C');
  slide(BROW, -1);
  e.faceNew.onclick();
  rename('C');
  assert.deepEqual(names(e.faceList), ['C', 'C 2']);
});

test('The camera stays on while it takes a face', async () => {
  const seen = { face: {} },
    cameras = [];
  const { e, watch, faces } = await openFaces({ camera: createTracking(seen, cameras) });
  await e.modeCamera.onclick();
  await settle();
  await watch(1);
  e.faceAdd.onclick();
  assert.deepEqual(await faces(), []);
  assert.match(e.status.textContent, /カメラに向かって/);
  seen.face = { turn: 20, mouth: { gap: 0.18 }, scores: { cheekPuff: 0.9 } };
  await watch(2);
  e.faceAdd.onclick();
  const [face] = await faces();
  assert.ok(face.values.open > 0.5 && face.values.cheekPuff > 0.5, JSON.stringify(face.values));
  assert.equal(face.values.yaw, undefined, 'where somebody looks is no part of the face');
  assert.equal(cameras[0].stopped, false);
  assert.equal(e.modeCamera.classList.contains('on'), true);
  assert.deepEqual(lit(e.exprBar, 'expr'), []);
  assert.equal(e.faceApply.textContent, '調整');
  // Over the camera the button puts it on and takes it off.
  seen.face = {};
  own(e)[0].onclick();
  await watch(1);
  assert.deepEqual(lit(e.exprBar, 'expr'), [face.id]);
  own(e)[0].onclick();
  await watch(1);
  assert.deepEqual([lit(e.exprBar, 'expr'), cameras[0].stopped], [[], false]);
});

test('Nobody in front of the camera, no face to save', async () => {
  const seen = { face: null };
  const { e, watch, faces, load, read } = await openFaces({ camera: createTracking(seen) });
  await load({ ...(await read()), idle: 'sleepy' });
  await e.modeCamera.onclick();
  await settle();
  const refuses = async (reason) => {
    e.status.textContent = '';
    e.faceAdd.onclick();
    assert.deepEqual(await faces(), [], reason);
    assert.match(e.status.textContent, /カメラに向かって/, reason);
  };
  await watch(0.5);
  await refuses('nobody has been there yet');
  await watch(4);
  await refuses('the character moves by itself');
  const talking = { mouth: { gap: 0.18 } };
  seen.face = talking;
  await watch(4 * STEP);
  await refuses('the camera still gets to know the face');
  seen.face = {};
  await watch(1);
  seen.face = talking;
  await watch(1);
  e.faceAdd.onclick();
  assert.equal((await faces()).length, 1);
});

test('An idle character goes on moving under a face', async () => {
  const { e, run, slider } = await openFaces();
  const smile = pick(e.exprBar, 'expr', 'smile'),
    turns = new Set();
  smile.onclick();
  run(4, () => turns.add(slider(YAW)));
  assert.equal(e.modeIdle.classList.contains('on'), true);
  assert.match(e.status.textContent, /待機中/);
  assert.ok(turns.size > 3, 'the head stands still');
  assert.deepEqual(lit(e.exprBar, 'expr'), ['smile']);
  smile.onclick();
  assert.deepEqual(lit(e.exprBar, 'expr'), []);
});

test('Taking over by hand starts from a calm face instead of the middle of a movement', async () => {
  const { e, run, slider, slide } = await openFaces();
  const isCalm = () => e.poses.children.every((row) => +row.children[1].value === 0);
  for (let i = 0; i < 400 && slider(BLINK) < 0.5; i++) run(STEP);
  assert.ok(slider(BLINK) >= 0.5, 'no blink to leave behind');
  e.modeManual.onclick();
  assert.ok(isCalm());
  // The first touch of a slider does the same.
  e.modeIdle.onclick();
  run(3);
  assert.ok(!isCalm());
  slide(BLUSH, 0.7);
  assert.deepEqual([slider(BLUSH), slider(YAW), slider(PITCH), slider(BREATH)], [0.7, 0, 0, 0]);
  assert.deepEqual(lit(e.exprBar, 'expr'), []);
  // With a face on, that one is taken over.
  e.modeIdle.onclick();
  pick(e.exprBar, 'expr', 'laugh').onclick();
  run(1);
  e.modeManual.onclick();
  assert.deepEqual([slider(HAPPY_EYE), slider(OPEN), slider(PITCH)], [1, 0.92, 8]);
  assert.deepEqual(lit(e.exprBar, 'expr'), ['laugh']);
  // Back at the front, no face is left on the sliders.
  e.rest.onclick();
  assert.deepEqual(lit(e.exprBar, 'expr'), []);
});

test('Faces and the idle motion travel with the settings, and damaged ones are refused', async () => {
  const first = await openFaces();
  first.e.modeManual.onclick();
  first.slide(BROW, 1);
  first.e.faceNew.onclick();
  first.rename('Cry');
  first.e.idleStyle.value = 'sleepy';
  first.e.idleStyle.onchange();
  const settings = await first.read();
  assert.equal(settings.idle, 'sleepy');

  // The next visit starts with them.
  const next = await openFaces({ saved: first.saved });
  assert.equal(names(next.e.exprBar).at(-1), 'Cry');
  assert.equal(next.e.idleStyle.value, 'sleepy');
  assert.match(next.e.status.textContent, /眠そう/);

  const { e, load, faces } = await openFaces();
  await load(settings);
  assert.deepEqual(await faces(), settings.expressions);
  assert.deepEqual([names(e.faceList), names(e.liveExpressions).at(-1), e.idleStyle.value], [['Cry'], 'Cry', 'sleepy']);
  await load({ ...settings, expressions: [{ id: 'x', name: 'x', values: {} }] });
  assert.match(e.status.textContent, /表情の設定が無効です/);
  assert.deepEqual(await faces(), settings.expressions);
  e.editUndo.onclick();
  assert.deepEqual([names(e.faceList), e.exprBar.children.length, e.idleStyle.value], [[], 12, 'natural']);
});

test('Every character has faces and an idle motion of its own', async () => {
  const { elements: e, downloads } = await openEditor({ localStorage: createWindow({}).localStorage });
  e.charGrid.replaceChildren = (...cards) => { e.charGrid.children = cards; };
  const brow = poseRows(e)[BROW].children[1];
  brow.value = 1;
  brow.oninput();
  e.faceNew.onclick();
  e.idleStyle.value = 'calm';
  e.idleStyle.onchange();
  e.backupProject.onclick();
  const backup = Object.assign(downloads.pop(), { name: 'Aiko.mochi.json' });
  await e.projectFile.onchange({ target: { files: [backup] } });
  assert.equal(e.charGrid.children.length, 2, e.filesFeedback.textContent);
  assert.deepEqual([own(e).length, e.idleStyle.value], [1, 'calm'], 'the copy brings them along');
  e.faceDelete.onclick();
  assert.equal(own(e).length, 0);
  const show = (i) => e.charGrid.children[i].children[1].children[2].children[0].onclick();
  await show(0);
  assert.deepEqual([own(e).length, e.idleStyle.value], [1, 'calm']);
  await show(1);
  assert.equal(own(e).length, 0);
});

test('The idle motion can be chosen, and the timeline is one of them', async () => {
  const { e, run, slider, load, read } = await openFaces();
  assert.deepEqual(e.idleStyle.children.map(({ value }) => value), IDLE_STYLES);
  const timeline = e.idleStyle.children.at(-1);
  assert.equal(timeline.disabled, true, 'there is nothing to play');
  assert.match(e.status.textContent, /待機中（自然）/);
  const choose = (style) => {
    e.idleStyle.value = style;
    e.idleStyle.onchange();
  };
  const meanBlink = () => {
    let sum = 0;
    run(10, () => (sum += slider(BLINK)));
    return sum / (10 / STEP);
  };
  const awake = meanBlink();
  choose('sleepy');
  assert.match(e.status.textContent, /待機中（眠そう）/);
  assert.ok(meanBlink() > awake + 0.25);
  assert.equal((await read()).idle, 'sleepy');
  e.editUndo.onclick();
  assert.equal(e.idleStyle.value, 'natural');
  assert.match(e.status.textContent, /待機中（自然）/);

  // Only this mode has a use for it.
  e.modeManual.onclick();
  assert.equal(e.idleStyle.hidden, true);
  e.modeIdle.onclick();
  assert.equal(e.idleStyle.hidden, false);

  await load({ ...(await read()), idle: 'timeline', keyframes: { yaw: [[0, 28], [1000, 28]] } });
  assert.equal(timeline.disabled, false);
  run(3);
  assert.equal(slider(YAW), 28);
  e.keyTrack.value = 'yaw';
  e.keyTrack.onchange();
  e.keyClear.onclick();
  assert.equal(timeline.disabled, true);
  e.modeIdle.onclick();
  run(3);
  assert.ok(Math.abs(slider(YAW)) < 6);
  assert.match(e.status.textContent, /待機中（自然）/);
  assert.equal(e.idleStyle.value, 'natural');
  // The choice counts again as soon as there is something to play.
  e.editUndo.onclick();
  assert.equal(e.idleStyle.value, 'timeline');
  assert.match(e.status.textContent, /待機中（タイムライン）/);
  run(3);
  assert.equal(slider(YAW), 28);
});

test('Following the mouse has natural blinks, and the sliders stay still', async () => {
  const obsPoses = [];
  const { e, run, slider, page } = await openFaces();
  e.modeMouse.onclick();
  page.pointermove({ clientX: 480, clientY: 320 });
  e.tabs.children.find((b) => b.dataset.tab === 'animation').onclick();
  e.recordSources.children.find((b) => b.dataset.source === 'mouse').onclick();
  e.recordStart.onclick();
  run(8, () => obsPoses.push(slider(BLINK)));
  e.recordStart.onclick();
  assert.deepEqual(new Set(obsPoses), new Set([0]));
  e.keyTrack.value = 'blink';
  e.keyTrack.onchange();
  assert.equal(e.keyClear.disabled, false, 'the take has no blinks');
});

test('A key puts a face on from everywhere, and the sliders stay as they are', async () => {
  const { e, slide, slider, press, run, saved } = await openFaces();
  e.modeManual.onclick();
  slide(BROW, 1);
  e.faceNew.onclick();
  e.faceName.blur();
  const face = own(e)[0].dataset.face;
  assert.equal(e.faceKey.textContent, '—');
  e.faceKey.onclick();
  assert.equal(e.faceKey.textContent, 'キーを押す');
  assert.equal(press('KeyQ'), true);
  assert.equal(e.faceKey.textContent, 'Q');
  for (const button of [own(e)[0], e.exprBar.children.at(-1), e.liveExpressions.children.at(-1)])
    assert.equal(button.dataset.key, 'Q');
  assert.match(saved['mochi-keys-v1'], /KeyQ/);

  e.rest.onclick();
  e.modeManual.onclick();
  slide(YAW, 9);
  assert.equal(press('KeyQ'), true);
  run(1);
  assert.deepEqual([slider(BROW), slider(YAW)], [0, 9]);
  assert.deepEqual([lit(e.liveExpressions, 'name'), lit(e.exprBar, 'expr')], [[face], []]);
  press('KeyQ');
  assert.deepEqual(lit(e.liveExpressions, 'name'), []);

  // Not while something else needs the letter.
  assert.equal(press('KeyQ', { target: { tagName: 'INPUT', type: 'text' } }), false);
  e.settingsModal.hidden = false;
  assert.equal(press('KeyQ'), false);
  e.settingsModal.hidden = true;
  // A slider or a menu that was used keeps the focus. It must not keep the key.
  e.modeIdle.onclick();
  assert.equal(press('KeyQ', { target: { tagName: 'INPUT', type: 'range' } }), true);
  assert.deepEqual(lit(e.exprBar, 'expr'), [face]);
  assert.equal(press('KeyQ', { target: { tagName: 'SELECT' } }), true);
  assert.deepEqual(lit(e.exprBar, 'expr'), []);
});

test('The name of a box for a key tells what it is for and which key it has', async () => {
  const { e, slide, press } = await openFaces();
  e.modeManual.onclick();
  slide(BROW, 1);
  e.faceNew.onclick();
  const box = () => rowsOf(e).find(([label]) => label === '微笑')[1];
  const spoken = (button) => button.attributes['aria-label'];
  assert.deepEqual([spoken(e.faceKey), spoken(box())], ['ホットキー: なし', '微笑: なし']);
  e.faceKey.onclick();
  assert.equal(spoken(e.faceKey), 'ホットキー: キーを押す');
  press('KeyQ');
  box().onclick();
  press('Numpad3');
  assert.deepEqual([spoken(e.faceKey), spoken(box())], ['ホットキー: Q', '微笑: Num 3']);
});

test('Leaving the box for a key ends the question', async () => {
  const { e, press } = await openFaces();
  const boxOf = (name) => rowsOf(e).find(([label]) => label === name)[1];
  const smile = boxOf('微笑'),
    angry = boxOf('怒り');
  smile.onclick();
  assert.equal(smile.textContent, 'キーを押す');
  angry.onclick();
  assert.deepEqual([smile.textContent, angry.textContent], ['—', 'キーを押す']);
  angry.onclick();
  assert.equal(angry.textContent, '—', 'a second click gives up');
  assert.equal(press('Digit1'), false);
  angry.onclick();
  press('Space', { key: ' ' });
  assert.match(e.status.textContent, /Esc/);
  press('Digit1');
  assert.equal(angry.textContent, '1');
  smile.onclick();
  press('Digit1');
  assert.match(e.status.textContent, /1 .*「怒り」.*「微笑」/);
  assert.deepEqual([smile.textContent, angry.textContent], ['1', '—']);
  // The corner of a button has less room for it.
  angry.onclick();
  press('Numpad4');
  assert.equal(angry.textContent, 'Num 4');
  assert.equal(pick(e.exprBar, 'expr', 'angry').dataset.key, 'N4');
});

// Name and box of every hotkey in the live tab.
const rowsOf = (e) =>
  e.keyList.children
    .filter(({ children }) => children.length)
    .flatMap((group) => group.children.map((row) => [row.children[0].textContent, row.children[1]]));

test('The live tab lists every hotkey, and the script for OBS has the same ones', async () => {
  const { e, slide, rename, downloads } = await openFaces();
  const count = rowsOf(e).length;
  assert.equal(count, [EXPRESSION_NAMES, ACTIONS, VIEWS, ['stop']].flat().length);
  e.modeManual.onclick();
  slide(BROW, 1);
  e.faceNew.onclick();
  rename('Cry "x"');
  assert.equal(rowsOf(e).length, count + 1);
  assert.ok(rowsOf(e).some(([label]) => label === 'Cry "x"'));
  const [, box] = rowsOf(e)[0];
  rename('Weep');
  assert.ok(rowsOf(e).some(([label]) => label === 'Weep'));
  assert.equal(rowsOf(e)[0][1], box, 'a new name needs no new boxes');
  e.liveKeys.onclick();
  const script = await downloads.pop().text();
  assert.match(script, /id = "expression\.my-\w+", label = "Weep"/);
  e.faceDelete.onclick();
  assert.equal(rowsOf(e).length, count);
});

test('There is an end to the number of faces', async () => {
  const { e, load, read, slide, faces } = await openFaces();
  const expressions = Array.from({ length: MOST_FACES }, (_, i) => ({ id: 'my-' + i, name: 'F' + i, values: { brow: 1 } }));
  await load({ ...(await read()), expressions });
  assert.deepEqual([e.faceAdd.disabled, e.faceNew.disabled], [true, true]);
  own(e)[7].onclick();
  e.faceDelete.onclick();
  assert.deepEqual([e.faceAdd.disabled, e.faceNew.disabled], [false, false]);
  slide(BLUSH, 1);
  e.faceAdd.onclick();
  assert.equal((await faces()).length, MOST_FACES);
  assert.equal(e.faceAdd.disabled, true);
});

test('A take goes on when somebody reaches for a new face', async () => {
  const { e, run, faces } = await openFaces();
  e.tabs.children.find((b) => b.dataset.tab === 'animation').onclick();
  e.recordSources.children.find((b) => b.dataset.source === 'mouse').onclick();
  e.recordStart.onclick();
  run(4);
  e.faceAdd.onclick();
  run(1);
  assert.equal(e.stage.classList.contains('is-recording'), true);
  assert.deepEqual(await faces(), []);
});

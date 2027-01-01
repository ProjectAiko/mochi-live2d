import test from 'node:test';
import assert from 'node:assert/strict';
import { DICT, LANGS } from '../src/i18n.js';
import { SIGNS, isOptional } from '../src/hands.js';
import { partLabel } from '../src/part-labels.js';
import { attachVideo, settle } from './fake-camera.js';
import { createTracking } from './fake-watcher.js';
import { TextUrl, createWindow, openEditor, poseRows } from './open-editor.js';

const STEP = 0.05;
const FIST = 1 + SIGNS.indexOf('fist');
const PEACE = 1 + SIGNS.indexOf('peace');

// The editor with everything that decides about the hands. Nothing moves until a test lets time pass.
async function openHands({ camera, saved = {} } = {}) {
  const page = {},
    window = createWindow(page, saved);
  let now = 0;
  const editor = await openEditor({
    window, localStorage: window.localStorage, URL: TextUrl, ...camera?.globals, performance: { now: () => now },
  });
  const { elements: e, downloads } = editor;
  if (camera) attachVideo(e);
  e.filesPage.hidden = e.settingsModal.hidden = true;
  // A stage without a size takes no time to draw.
  Object.defineProperty(e.screen, 'clientHeight', { value: 0 });
  const run = (seconds) => {
    for (let i = 0; i < Math.round(seconds / STEP); i++) editor.tick((now += STEP * 1000));
  };
  editor.tick(now);
  // The same with a camera, which answers after every picture.
  const watch = async (seconds) => {
    for (let i = 0; i < Math.round(seconds / STEP); i++) {
      run(STEP);
      await camera.settle();
    }
  };
  const read = async () => (e.save.onclick(), JSON.parse(await downloads.pop().text()));
  const buttons = (side) => e.signs.children['RL'.indexOf(side)].children[1].children;
  return {
    ...editor, e, page, run, watch, read, buttons,
    // The sign that a row shows as pressed
    chosen: (side) => buttons(side).findIndex(({ attributes }) => attributes['aria-pressed'] === 'true'),
    slide(key, value) {
      const input = poseRows(e)[key].children[1];
      input.value = value;
      input.oninput();
    },
    // What the sliders and the buttons show, as a face would have it.
    async face() {
      e.faceNew.onclick();
      return (await read()).expressions.at(-1).values;
    },
    async load(settings) {
      await e.file.onchange({ target: { files: [new Blob([JSON.stringify(settings)])] } });
    },
    pressKey: (code, key) => page.keydown({
      code, key, target: { tagName: 'BODY' }, preventDefault() {}, stopPropagation() {}, stopImmediatePropagation() {},
    }),
  };
}
const isOn = (button) => button.classList.contains('on');

test('Each hand has a row of buttons for its signs, which has a name in every language', async () => {
  const { e, buttons, chosen } = await openHands();
  assert.equal(e.signs.children.length, 2);
  for (const { id } of LANGS) {
    e.langSelect.value = id;
    e.langSelect.onchange();
    for (const side of ['R', 'L']) {
      const [label, bar] = e.signs.children['RL'.indexOf(side)].children;
      assert.equal(label.textContent, DICT[id]['ctrl.sign' + side]);
      assert.deepEqual([bar.attributes.role, bar.attributes['aria-label']], ['group', label.textContent]);
      const [auto, ...signs] = buttons(side);
      assert.equal(auto.textContent, DICT[id]['sign.auto']);
      assert.deepEqual(signs.map(({ attributes }) => attributes['aria-label']), SIGNS.map((name) => partLabel(name, id)));
      assert.deepEqual(signs.map(({ title }) => title), SIGNS.map((name) => partLabel(name, id)));
      assert.ok(signs.every(({ textContent }) => textContent.trim()));
      assert.equal(chosen(side), 0);
    }
    assert.equal(e.signHint.textContent, DICT[id]['hand.hint']);
  }
});

test('A button changes one hand by hand, and a new face keeps it', async () => {
  const { e, buttons, chosen, slide, face, run } = await openHands();
  run(1);
  assert.ok(isOn(e.modeIdle));
  buttons('R')[FIST].onclick();
  assert.ok(isOn(e.modeManual), 'the idle motion would take it away again');
  assert.deepEqual([chosen('R'), chosen('L')], [FIST, 0]);
  slide('armR', 30);
  slide('elbowR', 118);
  slide('wristR', 12);
  assert.deepEqual(await face(), { armR: 30, elbowR: 118, wristR: 12, signR: FIST });
  buttons('R')[0].onclick();
  buttons('L')[PEACE].onclick();
  assert.deepEqual([chosen('R'), chosen('L')], [0, PEACE]);
  run(1);
  assert.deepEqual(await face(), { armR: 30, elbowR: 118, wristR: 12, signL: PEACE });
  e.modeIdle.onclick();
  run(1);
  assert.deepEqual([chosen('R'), chosen('L')], [0, 0]);
});

test('A hand can make a sign and turn while the camera or the mouse goes on', async () => {
  const seen = { face: {} },
    { e, buttons, chosen, slide, watch, face } = await openHands({ camera: createTracking(seen) });
  await e.modeCamera.onclick();
  await settle();
  await watch(1);
  buttons('R')[PEACE].onclick();
  slide('wristR', -20);
  await watch(1);
  assert.ok(isOn(e.modeCamera));
  assert.deepEqual([chosen('R'), +poseRows(e).wristR.children[1].value], [PEACE, -20]);
  e.modeMouse.onclick();
  buttons('L')[FIST].onclick();
  await watch(1);
  assert.ok(isOn(e.modeMouse));
  assert.equal(chosen('L'), FIST);
  // An arm is not one of them. It goes where the slider is, and nobody else moves it.
  slide('armL', 40);
  assert.ok(isOn(e.modeManual));
  assert.deepEqual((await face()).signL, FIST);
});

test('A hand that moved by itself lets go when the camera or the mouse takes over, but a chosen one does not', async () => {
  const { e, buttons, chosen, watch, read, load } = await openHands({ camera: createTracking({ face: {} }) });
  const hand = () => [chosen('R'), Math.round(poseRows(e).wristR.children[1].value)];
  await load({ ...(await read()), keyframes: { signR: [[0, FIST]], wristR: [[0, 20]] }, idle: 'timeline' });
  const starts = {
    idle: () => e.modeIdle.onclick(),
    play() {
      [...e.tabs.children].find(({ dataset }) => dataset.tab === 'animation').onclick();
      e.keyPlay.onclick();
    },
  };
  for (const [name, start] of Object.entries(starts))
    for (const follow of [e.modeMouse, e.modeCamera]) {
      start();
      await watch(1);
      assert.deepEqual(hand(), [FIST, 20], name);
      await follow.onclick();
      await settle();
      await watch(1);
      assert.ok(isOn(follow));
      assert.deepEqual(hand(), [0, 0], name);
    }
  buttons('R')[PEACE].onclick();
  e.modeMouse.onclick();
  await watch(1);
  assert.deepEqual(hand(), [PEACE, 0]);
  // The camera would never bring back what a stopped motion left there.
  starts.play();
  await watch(1);
  e.keyPlay.onclick();
  assert.deepEqual(hand(), [FIST, 20]);
  await e.modeCamera.onclick();
  await settle();
  await watch(1);
  assert.deepEqual(hand(), [0, 0]);
});

test('A sign that is chosen shows, even if a face has another one', async () => {
  const { e, buttons, run, read, load, pressKey } = await openHands();
  await load({
    ...(await read()),
    expressions: [
      { id: 'my-peace', name: 'Peace', values: { signR: PEACE } },
      { id: 'my-smile', name: 'Smile', values: { mouthForm: 0.8 } },
    ],
  });
  e.modeMouse.onclick();
  const press = (id) => e.faceList.children.find(({ dataset }) => dataset.face === id).onclick(),
    lit = () => e.faceList.children.filter(isOn).map(({ dataset }) => dataset.face);
  press('my-smile');
  run(1);
  buttons('R')[FIST].onclick();
  run(1);
  assert.deepEqual(lit(), ['my-smile'], 'it has nothing to do with the hand');
  press('my-peace');
  run(1);
  buttons('L')[FIST].onclick();
  run(1);
  assert.deepEqual(lit(), ['my-peace'], 'the other hand is free');
  buttons('R')[FIST].onclick();
  run(1);
  assert.deepEqual(lit(), []);
});

test('The timeline names the signs, moves in whole steps and has no curves for them', async () => {
  const { e, run, read } = await openHands();
  [...e.tabs.children].find(({ dataset }) => dataset.tab === 'animation').onclick();
  run(0.1);
  const choose = (key) => {
    e.keyTrack.value = key;
    e.keyTrack.onchange();
  };
  choose('signR');
  assert.deepEqual([+e.keyValue.min, +e.keyValue.max, +e.keyValue.step], [-SIGNS.length, SIGNS.length, 1]);
  assert.equal(e.keyNumber.textContent, DICT.ja['sign.auto']);
  // Its number says nothing to somebody who listens to the slider either.
  assert.equal(e.keyValue.attributes['aria-valuetext'], DICT.ja['sign.auto']);
  assert.equal(e.curvePanel.hidden, true);
  for (const [at, value] of [[1, FIST], [3, PEACE]]) {
    e.keySeek.oninput({ target: { value: at * 100 } });
    e.keyValue.value = value;
    e.keyValue.oninput();
    assert.equal(e.keyNumber.textContent, partLabel(SIGNS[value - 1], 'ja'));
    assert.equal(e.keyValue.attributes['aria-valuetext'], e.keyNumber.textContent);
    e.keySet.onclick();
  }
  assert.deepEqual((await read()).keyframes, { signR: [[100, FIST], [300, PEACE]] });
  const row = e.keyRows.children.find(({ children }) => children[0].textContent === DICT.ja['ctrl.signR']);
  assert.deepEqual(row.children[1].children.slice(-2).map(({ title }) => title), [
    `${DICT.ja['ctrl.signR']} · 1.00s · ${partLabel('fist', 'ja')}`,
    `${DICT.ja['ctrl.signR']} · 3.00s · ${partLabel('peace', 'ja')}`,
  ]);
  choose('wristR');
  assert.equal(+e.keyValue.step, 0.01);
  assert.equal(e.keyNumber.textContent, '0.00');
  assert.equal(e.keyValue.attributes['aria-valuetext'], undefined);
  assert.equal(e.curvePanel.hidden, false);
});

test('Signs that a character does not have cannot be picked, and the page says so if it has none at all', async () => {
  const { e, buttons, read, load } = await openHands();
  const enabled = (side) => buttons(side).map(({ disabled }) => !disabled),
    all = (value) => [value, ...SIGNS.map(() => value)];
  assert.deepEqual([enabled('R'), enabled('L')], [all(true), all(true)]);
  const settings = await read(),
    hidden = (ids) => Object.fromEntries(ids.map((id) => [id, { x: 0, y: 0, visible: false }]));
  // One of its sides is enough for a sign.
  await load({ ...settings, layers: hidden(['fist', 'fistBack', 'peaceBack']) });
  assert.deepEqual(enabled('R'), all(true).with(FIST, false));
  assert.equal(e.signHint.textContent, DICT.ja['hand.hint']);
  await load({ ...settings, layers: hidden(SIGNS.flatMap((name) => [name, name + 'Back'])) });
  assert.deepEqual(enabled('L'), all(false));
  assert.equal(e.signHint.textContent, DICT.ja['hand.none']);
});

test('The status counts the layers that the list has, also for a character with fewer of them', async () => {
  const { e, downloads } = await openHands(),
    counts = () => {
      e.partSearch.oninput();
      e.modeIdle.onclick();
      return [e.partsCount, e.status].map(({ textContent }) => +textContent.match(/(\d+)\D*$/)[1]);
    };
  e.partsList.replaceChildren = (...rows) => { e.partsList.children = rows; };
  const [all, inStatus] = counts();
  assert.equal(inStatus, all);
  e.backupProject.onclick();
  const backup = JSON.parse(await downloads.pop().text()),
    text = JSON.stringify({ ...backup, name: 'Older', parts: backup.parts.filter(({ id }) => !isOptional(id)) });
  await e.projectFile.onchange({ target: { files: [Object.assign(new Blob([text]), { name: 'Older.mochi.json' })] } });
  const [fewer, now] = counts();
  assert.ok(fewer < all, `${fewer} of ${all}`);
  assert.equal(now, fewer);
});

test('A sign can still be taken back after its pictures are gone', async () => {
  const { buttons, chosen, read, load } = await openHands(),
    names = SIGNS.flatMap((name) => [name, name + 'Back']),
    enabled = () => buttons('L').map(({ disabled }) => !disabled);
  buttons('L')[FIST].onclick();
  await load({ ...(await read()), layers: Object.fromEntries(names.map((id) => [id, { x: 0, y: 0, visible: false }])) });
  assert.equal(chosen('L'), FIST);
  assert.deepEqual(enabled(), [true, ...SIGNS.map(() => false)]);
  buttons('L')[0].onclick();
  assert.equal(chosen('L'), 0);
  assert.deepEqual(enabled(), [false, ...SIGNS.map(() => false)]);
});

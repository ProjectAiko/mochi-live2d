import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createCanvas } from '@napi-rs/canvas';
import { TextUrl, createWindow, openEditor, openTab, poseRows, switchPhysics } from './open-editor.js';
import { ASIDE, WORKSPACES, readWorkspace, workspaceOf } from '../src/workspaces.js';

const KEY = 'mochi-workspace-v1';
const NAMES = Object.keys(WORKSPACES);
const html = readFileSync('src/index.html', 'utf8');
const storageWith = (text) => ({ getItem: () => text });

// The editor with a browser around it. `saved` is what the last visit has left, and `isNarrow` a window with little room.
async function openPage({ saved = {}, isNarrow = false, ...globals } = {}) {
  const page = {}, turned = [],
    narrow = { matches: isNarrow, addEventListener: (_, turn) => turned.push(turn) },
    ai = { programs: async () => [], ask: async () => '', draw: async () => '', stop: async () => {}, signIn: async () => {} },
    window = Object.assign(createWindow(page, saved), {
      mochiDesktop: { ai },
      matchMedia: (query) => (query === '(max-width: 900px)' ? narrow : { matches: false }),
    }),
    opened = await openEditor({ window, localStorage: window.localStorage, URL: TextUrl, ...globals }),
    { elements: e } = opened,
    has = (id, name) => e[id].classList.contains(name);
  return {
    ...opened, e, saved,
    go: (name) => e.workspaces.children.find(({ dataset }) => dataset.workspace === name).onclick(),
    /** What is on: the workspace, its tabs, the one that is open and whether the list of layers is. */
    seen: () => ({
      name: e.studioView.dataset.workspace,
      tabs: e.tabs.hidden ? [] : e.tabs.children.filter(({ hidden }) => !hidden).map(({ dataset }) => dataset.tab),
      open: [...Object.values(WORKSPACES).flat(), ASIDE].filter((id) => !e[id].hidden),
      hasList: !has('leftPanel', 'collapsed'),
    }),
    has,
    resize(matches) {
      narrow.matches = matches;
      for (const turn of turned) turn();
    },
  };
}

test('Every tab is in one workspace, and the page has a button and a panel for each', () => {
  const tabs = Object.values(WORKSPACES).flat();
  assert.equal(new Set(tabs).size, tabs.length);
  for (const [name, [first]] of Object.entries(WORKSPACES)) assert.equal(workspaceOf(first), name);
  assert.equal(workspaceOf(ASIDE), null, 'the AI is at hand in all of them');
  const valuesOf = (key) => [...html.matchAll(new RegExp(` ${key}="([^"]+)"`, 'g'))].map(([, value]) => value);
  assert.deepEqual(valuesOf('data-tab'), tabs);
  assert.deepEqual(valuesOf('data-workspace'), [...NAMES, 'play']);
  for (const id of [...tabs, ASIDE]) assert.match(html, new RegExp(`<section id="${id}"`));
  // Each word in `data-in` has to be a workspace, or the part would never show.
  for (const value of valuesOf('data-in')) for (const name of value.split(' ')) assert.ok(NAMES.includes(name), value);
});

test('Damaged, foreign and blocked storage leaves the workspaces as they are at first', () => {
  const first = { name: 'play', lists: { play: false, edit: true, animate: false, live: false } };
  for (const text of [null, '', '{', '[]', '7', '{"name":"toString","lists":{"play":"yes"}}', '{"name":"ai","lists":3}'])
    assert.deepEqual(readWorkspace(storageWith(text)), first, text);
  assert.deepEqual(readWorkspace({ getItem() { throw new Error('blocked'); } }), first);
  assert.deepEqual(readWorkspace(storageWith('{"name":"live","lists":{"live":true,"edit":false,"other":true}}')), {
    name: 'live', lists: { play: false, edit: false, animate: false, live: true },
  });
});

test('A workspace has its own tabs, and remembers which of them was open', async () => {
  const { e, go, seen } = await openPage();
  assert.deepEqual(seen(), { name: 'play', tabs: ['pose', 'face', 'speech'], open: ['pose'], hasList: false });
  openTab(e, 'face');
  go('edit');
  assert.deepEqual(seen(), { name: 'edit', tabs: ['layer', 'warp', 'rig', 'physics'], open: ['layer'], hasList: true });
  openTab(e, 'physics');
  go('animate');
  assert.deepEqual(seen(), { name: 'animate', tabs: [], open: ['animation'], hasList: false });
  e.liveBtn.onclick();
  assert.deepEqual(seen(), { name: 'live', tabs: ['live', 'hotkeys', 'outputs'], open: ['live'], hasList: false });
  assert.deepEqual(e.workspaces.children.map(({ attributes }) => attributes['aria-pressed']), ['false', 'false', 'false', 'true']);
  go('edit');
  assert.deepEqual(seen().open, ['physics']);
  go('play');
  assert.deepEqual(seen().open, ['face']);
});

test('The next visit begins where the last one ended, with the list of layers as it was left', async () => {
  const first = await openPage();
  first.go('live');
  first.e.toggleLeft.onclick();
  assert.equal(first.seen().hasList, true);
  first.go('edit');
  first.e.toggleLeft.onclick();
  assert.equal(first.seen().hasList, false);
  first.go('live');

  const next = await openPage({ saved: first.saved });
  assert.deepEqual(next.seen(), { name: 'live', tabs: ['live', 'hotkeys', 'outputs'], open: ['live'], hasList: true });
  assert.equal(next.has('toggleLeft', 'on'), true);
  next.go('edit');
  assert.equal(next.seen().hasList, false);

  const broken = { getItem() { throw new Error('blocked'); }, setItem() { throw new Error('blocked'); }, removeItem() {} },
    blocked = await openPage({ localStorage: broken });
  blocked.go('edit');
  assert.equal(blocked.seen().name, 'edit', 'it still counts until the page is closed');
});

test('In a narrow window the list of layers lies over the stage until somebody moves on', async () => {
  const { e, go, has, resize, saved } = await openPage({ isNarrow: true });
  go('edit');
  assert.deepEqual([has('leftPanel', 'mobile-open'), has('toggleLeft', 'on')], [false, false], 'it would cover the character');
  e.toggleLeft.onclick();
  assert.deepEqual([has('leftPanel', 'mobile-open'), has('toggleLeft', 'on')], [true, true]);
  openTab(e, 'rig');
  assert.equal(has('leftPanel', 'mobile-open'), true);
  go('play');
  assert.deepEqual([has('leftPanel', 'mobile-open'), has('toggleLeft', 'on')], [false, false]);
  assert.equal(JSON.parse(saved[KEY]).lists.play, false, 'that says nothing about a wide window');
  go('edit');
  resize(false);
  assert.deepEqual([has('leftPanel', 'collapsed'), has('toggleLeft', 'on')], [false, true]);
});

test('The AI takes the place of the panel in any workspace, and gives it back', async () => {
  const { e, go, seen, has } = await openPage();
  assert.doesNotMatch(html, /id="aiBtn"[^>]*hidden/);
  for (const name of NAMES) {
    go(name);
    const before = seen();
    e.aiBtn.onclick();
    assert.deepEqual(seen(), { ...before, tabs: [], open: ['ai'] });
    assert.equal(e.studioView.dataset.aside, 'true');
    assert.equal(e.aiBtn.attributes['aria-pressed'], 'true');
    (name === 'edit' ? e.aiClose : e.aiBtn).onclick();
    assert.deepEqual(seen(), before);
    assert.equal(e.studioView.dataset.aside, 'false');
    assert.equal(e.aiBtn.attributes['aria-pressed'], 'false');
  }
  // A panel that is folded away comes back for it, whatever was open there.
  e.aiBtn.onclick();
  e.toggleRight.onclick();
  assert.equal(has('rightPanel', 'collapsed'), true);
  e.aiBtn.onclick();
  assert.deepEqual([has('rightPanel', 'collapsed'), seen().open], [false, ['ai']]);
  // Another workspace shows its own tabs, and the panel stays folded away there.
  e.toggleRight.onclick();
  go('edit');
  assert.deepEqual([has('rightPanel', 'collapsed'), seen().open], [true, ['layer']]);
});

test('A workspace is there right away from the page for characters and files', async () => {
  const { e, go } = await openPage();
  e.filesPage.hidden = true;
  e.filesBtn.onclick();
  assert.deepEqual([e.filesPage.hidden, e.studioView.hidden], [false, true]);
  go('live');
  assert.deepEqual([e.filesPage.hidden, e.studioView.hidden], [true, false]);
  // The AI lies behind that page as well, and its button shows it.
  e.aiBtn.onclick();
  e.filesBtn.onclick();
  e.aiBtn.onclick();
  assert.deepEqual([e.filesPage.hidden, e.studioView.hidden, e.ai.hidden], [true, false, false]);
});

test('The camera stays on in every workspace', async () => {
  const camera = { stopped: false, stop: () => (camera.stopped = true) },
    mediaDevices = { getUserMedia: async () => ({ getTracks: () => [camera] }) },
    { e, go } = await openPage({ navigator: { mediaDevices }, performance });
  e.camVideo.play = async () => {};
  e.camOverlay = createCanvas(320, 240);
  await e.modeCamera.onclick();
  for (const name of [...NAMES, ...NAMES.toReversed()]) {
    go(name);
    assert.deepEqual([camera.stopped, e.modeCamera.classList.contains('on')], [false, true], name);
  }
});

test('A character that moves by itself goes on after a look at the timeline', async () => {
  const { e, go, has } = await openPage(),
    leave = (act = () => {}, name = 'live') => {
      go('animate');
      act();
      go(name);
      return ['modeIdle', 'modeMouse', 'modeAuto', 'modeManual'].find((id) => has(id, 'on'));
    };
  assert.equal(leave(), 'modeIdle');
  assert.equal(leave(() => e.keySeek.oninput({ target: { value: 300 } })), 'modeIdle');
  // A value that somebody only tries out holds her as well.
  assert.equal(leave(() => { e.keyValue.value = 12; e.keyValue.oninput(); }, 'edit'), 'modeIdle');
  // Whatever they have chosen there stays.
  assert.equal(leave(() => e.keyPlay.onclick()), 'modeAuto');
  e.modeIdle.onclick();
  assert.equal(leave(() => e.modeMouse.onclick()), 'modeMouse');
  // Who has held her before wants nothing else.
  e.modeManual.onclick();
  assert.equal(leave(), 'modeManual');
  // The AI does not leave the timeline.
  e.modeIdle.onclick();
  go('animate');
  e.aiBtn.onclick();
  assert.equal(has('modeIdle', 'on'), false);
  e.aiBtn.onclick();
  assert.equal(e.keyScroll.hidden, false);
});

test('The timeline follows while the AI is open beside it', async () => {
  const { e, go, tick } = await openPage();
  go('animate');
  e.keySet.onclick();
  e.keyPlay.onclick();
  e.aiBtn.onclick();
  tick(0);
  tick(80);
  assert.equal(e.keyClock.textContent, '0.08s');
  assert.equal(e.status.textContent.split(' · ')[0], 'キーフレーム');
  e.aiBtn.onclick();
  tick(160);
  assert.equal(e.keyClock.textContent, '0.16s', 'it plays on when the AI is closed');
});

test('The mesh and the bones only show where there are buttons for them', async () => {
  const { e, go, tick } = await openPage();
  let time = 0;
  const shot = () => {
    tick((time += 16));
    const { width, height } = e.screen;
    return Buffer.from(e.screen.getContext('2d').getImageData(0, 0, width, height).data);
  };
  e.surface.value = 'all';
  e.modeManual.onclick();
  // Hair that still swings would make every picture another one.
  switchPhysics(e);
  const plain = shot();
  go('edit');
  openTab(e, 'rig');
  assert.ok(plain.equals(shot()));
  for (const id of ['btnMesh', 'btnDeformer']) {
    e[id].onclick();
    assert.ok(!plain.equals(shot()), id);
    go('play');
    assert.ok(plain.equals(shot()), id);
    go('edit');
    e[id].onclick();
    assert.ok(plain.equals(shot()), id);
  }
});

test('The sliders of the face have a tab of their own, and both tabs move the same pose', async () => {
  const { e, tick } = await openPage(),
    rows = poseRows(e);
  assert.ok(Object.values(rows).every(Boolean));
  assert.equal(e.poses.children.length + e.faceSliders.children.length, Object.keys(rows).length);
  assert.deepEqual([rows.blink, rows.browL].map((row) => e.faceSliders.children.indexOf(row)), [0, 14]);
  const set = (name, value) => Object.assign(rows[name].children[1], { value }).oninput();
  set('yaw', 12);
  set('brow', 0.5);
  tick(0);
  assert.deepEqual([+rows.yaw.children[1].value, +rows.brow.children[1].value], [12, 0.5]);
});

test('Each choice has one button, wherever it is needed', () => {
  const gone = ['png', 'play', 'seek', 'time', 'faceAdd', 'btnPhysics', 'keyUndo', 'keyRedo', 'visible', 'layerLocked', 'centerPivot', 'bones', 'mesh', 'sweep', 'nod', 'jawCompare', 'camOptMic', 'camOptPrivacy', 'bgTheme', 'grid', 'bgGreen', 'bgWhite'];
  for (const id of gone) assert.doesNotMatch(html, new RegExp(`id="${id}"`), id);
  const bar = html.slice(html.indexOf('<div class="bar-right">'), html.indexOf('</header>'));
  assert.deepEqual([...bar.matchAll(/<button id="(\w+)"/g)].map(([, id]) => id), ['editUndo', 'editRedo', 'filesBtn', 'aiBtn', 'settingsBtn']);
  // The buttons without words say what they do.
  for (const id of ['toggleLeft', 'toggleRight', 'zenBtn', 'editUndo', 'editRedo'])
    assert.match(html, new RegExp(`<button id="${id}"[^>]* data-i18n-title="[^"]+"[^>]* data-i18n-aria="[^"]+"`), id);
});

test('Undo and redo work in every workspace, but not behind the page with the files', async () => {
  const { e, go } = await openPage(),
    isReady = () => [!e.editUndo.disabled, !e.editRedo.disabled];
  assert.deepEqual(isReady(), [false, false]);
  go('edit');
  openTab(e, 'rig');
  const slider = e.binding.children[0].children[1], before = +slider.value;
  Object.assign(slider, { value: 0.5 }).oninput();
  for (const name of NAMES) {
    go(name);
    assert.deepEqual(isReady(), [true, false], name);
    e.editUndo.onclick();
    assert.deepEqual([+slider.value, ...isReady()], [before, false, true], name);
    e.editRedo.onclick();
    assert.deepEqual([+slider.value, ...isReady()], [0.5, true, false], name);
  }
  e.filesBtn.onclick();
  assert.deepEqual(isReady(), [false, false], 'nobody would see what changes');
  e.filesBtn.onclick();
  assert.deepEqual(isReady(), [true, false]);
});

test('The live workspace shows the part of the character that goes out, and the others the one that is chosen there', async () => {
  const { e, go, tick } = await openPage(),
    lit = (bar) => bar.children.filter((b) => b.classList.contains('on')).map(({ dataset }) => dataset.view);
  let time = 0;
  const shot = () => {
    tick((time += 16));
    const { width, height } = e.screen;
    return Buffer.from(e.screen.getContext('2d').getImageData(0, 0, width, height).data);
  };
  switchPhysics(e);
  e.modeManual.onclick();
  const shots = e.views.children.slice(0, 3).map((button) => {
    button.onclick();
    return shot();
  });
  assert.ok(!shots[0].equals(shots[1]) && !shots[1].equals(shots[2]));
  assert.deepEqual(lit(e.views), ['2']);
  go('live');
  assert.deepEqual(lit(e.liveViews), ['bust']);
  assert.ok(shots[1].equals(shot()), 'the stage follows the outputs');
  e.liveViews.children[0].onclick();
  assert.ok(shots[0].equals(shot()));
  for (const name of ['play', 'edit', 'animate']) {
    go(name);
    assert.deepEqual(lit(e.views), ['2'], name);
  }
  go('play');
  assert.ok(shots[2].equals(shot()), 'the choice of the editor is still there');
});

test('The view of the crown stays in the workspace that has the button for it', async () => {
  const { e, go } = await openPage(),
    lit = () => e.views.children.filter((b) => b.classList.contains('on')).map(({ dataset }) => dataset.view);
  for (const name of ['play', 'animate', 'live']) {
    go('edit');
    openTab(e, 'rig');
    e.views.children[3].onclick();
    openTab(e, 'physics');
    assert.deepEqual(lit(), ['3']);
    go(name);
    assert.deepEqual(lit(), ['2'], name);
  }
});

test('One list holds the backgrounds of the stage', async () => {
  const { e } = await openPage(),
    shown = () => ['bg-checker', 'check', 'bg-green', 'bg-white'].filter((name) => e.stage.classList.contains(name));
  const seen = ['checker', 'green', 'white', 'theme'].map((value) => {
    Object.assign(e.stageBg, { value }).onchange();
    return shown();
  });
  assert.deepEqual(seen, [['bg-checker', 'check'], ['bg-green'], ['bg-white'], []]);
});

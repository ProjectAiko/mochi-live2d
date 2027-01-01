import test from 'node:test';
import assert from 'node:assert/strict';
import { createCanvas } from '@napi-rs/canvas';
import { initializeCanvas, readPsd, writePsd } from 'ag-psd';
import { layerRow, listeners, openEditor, openTab, pressLayer, switchPhysics, timelineAt } from './open-editor.js';

test('Offline bundle loads, plays, adjusts layers, exports and restores settings', async () => {
  const { elements, downloads, tick } = await openEditor();
  tick(0);
  tick(32);
  assert.match(elements.status.textContent, /待機中/);
  assert.ok(
    elements.screen.getContext('2d').getImageData(320, 110, 1, 1).data[3] > 0,
  );
  elements.modeAuto.onclick();
  assert.match(elements.status.textContent, /デモ再生/);
  const lit = () => elements.clips.children.filter((b) => b.classList.contains('on')).map(({ dataset }) => dataset.start);
  assert.deepEqual(lit(), ['0']);
  elements.clips.children[1].onclick();
  tick(64);
  assert.deepEqual(lit(), ['4']);
  elements.keyPlay.onclick();
  assert.match(elements.status.textContent, /一時停止/);
  assert.deepEqual(lit(), []);
  elements.views.children[2].onclick();
  openTab(elements, 'physics');
  assert.ok(elements.pose.hidden && !elements.physics.hidden);
  elements.group.value = 'tail';
  elements.group.onchange();
  const set = (ctrl, value) => {
    const input = ctrl.children[1];
    input.value = value;
    input.oninput();
  };
  set(elements.params.children[0], 1.7);
  set(elements.poses.children[0], -20);
  tick(96);
  assert.match(elements.status.textContent, /手動操作/);
  set(elements.offsets.children[0], 23);

  openTab(elements, 'rig');
  assert.ok(!elements.rig.hidden);
  elements.leftTurn.onclick();
  assert.equal(+elements.poses.children[0].children[1].value, -30);
  elements.btnDeformer.onclick();
  elements.surface.value = 'all';
  elements.surface.onchange();
  set(elements.binding.children[0], 1.17);
  tick(132);
  for (const id of ['btnMesh', 'btnDeformer']) assert.equal(elements[id].attributes['aria-pressed'], 'true', id);
  elements.rightTurn.onclick();
  assert.equal(+elements.poses.children[0].children[1].value, 30);
  elements.upRightTurn.onclick();
  assert.equal(+elements.poses.children[1].children[1].value, 30);
  elements.downLeftTurn.onclick();
  assert.equal(+elements.poses.children[0].children[1].value, -30);
  assert.equal(+elements.poses.children[1].children[1].value, -30);
  elements.enabled.onchange();
  assert.equal(+elements.poses.children[1].children[1].value, -30);

  assert.equal(elements.views.children[3].dataset.view, '3');
  elements.views.children[3].onclick();
  elements.centerTurn.onclick();
  tick(138);
  const head = elements.screen.getContext('2d');
  // Only the crown camera puts the space between the ears at this
  // row, with the hair part itself near the centre of the viewport.
  const crownAlpha = () =>
    [205, 320].map((y) => head.getImageData(320, y, 1, 1).data[3]);
  assert.deepEqual(crownAlpha(), [0, 255]);
  elements.tour.onclick();
  tick(140);
  assert.deepEqual(crownAlpha(), [0, 255]);
  assert.match(elements.status.textContent, /8方向ツアー/);
  // It takes the head through every direction that has a button, and then starts again.
  const angles = new Set();
  elements.screen.clientWidth = 0;
  for (let time = 200; time <= 10200; time += 50) {
    tick(time);
    angles.add([0, 1].map((row) => Math.round(elements.poses.children[row].children[1].value)).join());
  }
  elements.screen.clientWidth = 640;
  for (const yaw of [-30, 0, 30]) for (const pitch of [-30, 0, 30]) assert.ok(angles.has(`${yaw},${pitch}`), `${yaw}, ${pitch}`);
  elements.tour.onclick();
  assert.match(elements.status.textContent, /デモ再生/);
  elements.surface.value = 'hair';
  elements.surface.onchange();
  tick(10300);
  elements.surface.value = 'rear';
  elements.surface.onchange();
  elements.views.children[1].onclick();
  set(elements.binding.children[1], 0.88);
  set(elements.binding.children[2], 0.67);
  tick(10400);
  elements.save.onclick();
  const data = JSON.parse(await downloads[0].text());
  assert.equal(data.rig.rear, 0.88);
  assert.equal(data.rig.shade, 0.67);
  assert.equal(data.layers.flower.x, 23);
  assert.equal(data.groups.tail[0], 1.7);

  assert.equal(data.rig.depth, 1.17);
  elements.resetRig.onclick();
  assert.equal(+elements.binding.children[0].children[1].value, 1);
  elements.resetLayer.onclick();
  elements.resetGroup.onclick();
  await elements.file.onchange({ target: { files: downloads } });
  assert.equal(+elements.offsets.children[0].children[1].value, 23);
  assert.equal(+elements.params.children[0].children[1].value, 1.7);

  assert.equal(+elements.binding.children[0].children[1].value, 1.17);
  elements.exportPngPage.onclick();
  assert.ok(downloads[1].size > 100000);

  elements.showWarp.checked = true;
  elements.tabs.children.find((b) => b.dataset.tab === 'warp').onclick();
  elements.warpModes.children.find((b) => b.dataset.warp === 'grid').onclick();
  elements.centerWarp.onclick();
  tick(10500);
  const screen = elements.screen;
  screen.getBoundingClientRect = () => ({ left: 0, top: 0 });
  // Head center in the face camera. Drag again from its new screen location.
  const pointer = (x) => ({
    pointerId: 1, button: 0, clientX: 320 + x * (628 / 665),
    clientY: 12 + 365 * (628 / 665),
  });
  screen.onpointerdown(pointer(0));
  screen.onpointermove(pointer(40));
  screen.onpointerup(pointer(40));
  tick(10600);
  screen.onpointerdown(pointer(40));
  screen.onpointermove(pointer(50));
  screen.onpointercancel(pointer(50));
  screen.onpointermove(pointer(100));
  elements.save.onclick();
  const dragged = JSON.parse(await downloads[2].text());
  assert.deepEqual(dragged.warps.head.center[4], [50, 0]);
  openTab(elements, 'rig');
  elements.upTurn.onclick();
  tick(10700);
  assert.equal(elements.rig.hidden, false);
  assert.equal(+elements.poses.children[1].children[1].value, 30);
  const [lift, cover] = elements.jawControls.children;
  set(lift, 0.67);
  set(cover, 0.71);
  tick(10800);
  elements.save.onclick();
  elements.resetRig.onclick();
  await elements.file.onchange({target: {files: [downloads[3]]}});
  assert.equal(+lift.children[1].value, 0.67);
  assert.equal(+cover.children[1].value, 0.71);
});

test('Playing after idle and starting at a clip give identical frames and restore manual wind', async () => {
  const { elements: e, tick } = await openEditor();
  const wind = e.poses.children.at(-1).children[1];
  wind.value = 0.35;
  wind.oninput();
  e.modeIdle.onclick();
  // Run the actual frame loop, only painting the two frames under comparison.
  e.screen.clientWidth = 0;
  for (let i = 0; i <= 100; i++) tick(i * 100);
  e.modeAuto.onclick();
  for (let i = 101; i < 231; i++) tick(i * 100);
  e.screen.clientWidth = 640;
  tick(23100);
  const played = e.screen.toBuffer('image/png');
  assert.ok(+wind.value > 1);
  // The clip of the wind starts at 12 seconds.
  e.clips.children[3].onclick();
  e.screen.clientWidth = 0;
  for (let i = 1; i < 11; i++) tick(23100 + i * 100);
  e.screen.clientWidth = 640;
  tick(24200);
  e.keyPlay.onclick();
  assert.ok(played.equals(e.screen.toBuffer('image/png')));
  switchPhysics(e);
  tick(24220);
  assert.ok(!played.equals(e.screen.toBuffer('image/png')));
  switchPhysics(e);
  tick(24240);
  assert.ok(played.equals(e.screen.toBuffer('image/png')));
  e.modeMouse.onclick();
  tick(24260);
  assert.equal(+wind.value, 0.35);
  assert.match(e.filesSubtitle.textContent, /一時保存/);
});

test('Camera and mic ignore duplicate starts and release late permissions', async () => {
  const tracks = [];
  const requests = [];
  const navigator = {
    mediaDevices: {
      getUserMedia() {
        const track = { stopped: false, stop() { this.stopped = true; } };
        tracks.push(track);
        return new Promise((resolve) => {
          requests.push(() => resolve({ getTracks: () => [track] }));
        });
      },
    },
  };
  const { elements: e } = await openEditor({
    navigator, performance, window: { AudioContext: class {} },
  });
  e.camVideo.play = async () => {};
  e.camOverlay = createCanvas(320, 240);
  const opening = e.modeCamera.onclick();
  await e.modeCamera.onclick();
  assert.equal(requests.length, 1);
  e.modeManual.onclick();
  requests.shift()();
  await opening;
  assert.ok(tracks[0].stopped);

  const active = e.modeCamera.onclick();
  requests.shift()();
  await active;
  await e.modeCamera.onclick();
  assert.equal(requests.length, 0);
  e.micToggle.onclick();
  e.camClose.onclick();
  requests.shift()();
  await new Promise((resolve) => setImmediate(resolve));
  assert.equal(tracks.length, 3);
  assert.ok(tracks.every((track) => track.stopped));
  assert.equal(e.micToggle.classList.contains('on'), false);
  assert.equal(e.camBox.hidden, true);
});

test('A failed PSD save can be retried without selecting the file again', async () => {
  const rows = [];
  let rejectFirst = true;
  const db = {
    transaction() {
      const tx = {
        objectStore: () => ({
          getAll() {
            queueMicrotask(() => tx.oncomplete());
            return { result: rows.slice() };
          },
          put(row) {
            queueMicrotask(() => {
              if (rejectFirst) {
                rejectFirst = false;
                tx.error = Error('Quota exceeded');
                tx.onabort();
              } else {
                rows.push(row);
                tx.oncomplete();
              }
            });
            return { result: row.id };
          },
        }),
      };
      return tx;
    },
  };
  const indexedDB = {
    open() {
      const req = { result: db };
      queueMicrotask(() => req.onsuccess());
      return req;
    },
  };
  const { elements: e } = await openEditor({ indexedDB });
  initializeCanvas(createCanvas);
  const dot = createCanvas(10, 10);
  dot.getContext('2d').fillRect(0, 0, 10, 10);
  const data = writePsd({
    width: 1750, height: 2336,
    children: [{ name: 'nose', left: 865, top: 440, canvas: dot }],
  });
  const file = { name: 'Test.psd', arrayBuffer: async () => data };
  await e.psdFile.onchange({ target: { files: [file] } });
  assert.match(e.filesFeedback.textContent, /Quota exceeded/);
  assert.equal(e.retryImport.hidden, false);
  assert.equal(rows.length, 0);
  await e.retryImport.onclick();
  assert.equal(e.retryImport.hidden, true);
  assert.equal(rows.length, 1);
  assert.equal(e.exportActiveName.textContent, 'Test');
  assert.match(e.filesFeedback.textContent, /ブラウザに保存しました/);
});

function memorySettings() {
  const data = new Map();
  return {
    getItem: (key) => data.get(key) ?? null,
    setItem: (key, raw) => data.set(key, raw),
    removeItem: (key) => data.delete(key),
  };
}

test('A full back-hair drag is one edit, cancels safely, and persists after reopening', async () => {
  const localStorage = memorySettings();
  const { elements: e, tick, downloads } = await openEditor({ localStorage, devicePixelRatio: 2 });
  openTab(e, 'layer');
  e.layerSnap.checked = true;
  e.layerGuides.checked = true;
  tick(0);
  const screen = e.screen;
  screen.getBoundingClientRect = () => ({ left: 100, top: 45 });
  const event = (dx) => ({
    pointerId: 7, button: 0,
    clientX: 420 + (625 + dx - 875) * (628 / 1370),
    clientY: 57 + 615 * (628 / 1370),
  });
  screen.onpointerdown(event(0));
  assert.equal(e.part.value, 'back');
  for (let dx = -1; dx >= -8; dx--) screen.onpointermove(event(dx));
  screen.onpointerup(event(-8));
  const x = () => +e.offsets.children[0].children[2].value;
  assert.equal(x(), -8);
  e.editUndo.onclick();
  assert.equal(x(), 0);
  assert.equal(e.editUndo.disabled, true);
  e.editRedo.onclick();
  assert.equal(x(), -8);
  screen.onpointerdown(event(-8));
  screen.onpointermove(event(-20));
  screen.onpointercancel({ ...event(-20), type: 'pointercancel' });
  assert.equal(x(), -8);
  screen.onkeydown({ key: 'ArrowLeft', preventDefault() {} });
  assert.equal(x(), -9);
  e.editUndo.onclick();
  for (const id of ['upLeft','up','upRight','left','center','right','downLeft','down','downRight']) {
    e[id + 'Turn'].onclick();
    tick(100);
  }
  e.save.onclick();
  const exported = JSON.parse(await downloads[0].text());
  assert.deepEqual(exported.layers.back, { x: -8, y: 0, visible: true });
  const reopened = await openEditor({ localStorage });
  reopened.elements.save.onclick();
  assert.deepEqual(JSON.parse(await reopened.downloads[0].text()), exported);
});

test('Character backup restores an independent copy and PSD updates apply placement once', async () => {
  const { elements: e, downloads } = await openEditor({ localStorage: memorySettings() });
  e.charGrid.replaceChildren = (...cards) => { e.charGrid.children = cards; };
  const set = (label, n) => {
    const input = label.children[1];
    input.value = n;
    input.oninput();
  };
  e.part.value = 'back';
  e.part.onchange();
  set(e.offsets.children[0], -8);
  set(e.binding.children[0], 0.85);
  set(e.params.children[0], 1.4);
  e.backupProject.onclick();
  const backup = downloads.pop();
  const data = JSON.parse(await backup.text());
  assert.equal(data.parts.length, 74);
  assert.equal(data.parts.find((p) => p.id === 'back').x, 419);
  assert.equal(data.settings.layers.back.x, -8);
  await e.projectFile.onchange({ target: { files: [Object.assign(backup, { name: 'Aiko.mochi.json' })] } });
  assert.equal(e.charGrid.children.length, 2, e.filesFeedback.textContent);
  assert.equal(e.editUndo.disabled, true);
  const actions = (i) => e.charGrid.children[i].children[1].children[2].children;
  set(e.offsets.children[0], 15);
  set(e.binding.children[0], 1.1);
  set(e.params.children[0], 1.8);
  const values = () => [e.offsets, e.binding, e.params].map((box) => +box.children[0].children[1].value);
  await actions(0)[0].onclick();
  assert.deepEqual(values(), [-8, 0.85, 1.4]);
  await actions(1)[0].onclick();
  assert.deepEqual(values(), [15, 1.1, 1.8]);
  await e.exportPsd.onclick();
  const psd = Object.assign(downloads.pop(), { name: 'edited.psd' });
  actions(1)[3].onclick();
  await e.updateCharPsdFile.onchange({ target: { files: [psd] } });
  assert.deepEqual(values(), [0, 1.1, 1.8], e.filesFeedback.textContent);
  assert.equal(e.resultXY.textContent, 'X 434   Y 189');
  await actions(0)[0].onclick();
  assert.deepEqual(values(), [-8, 0.85, 1.4]);
});

test('PSD import marks absent parts as missing, never shows Aiko artwork for them, and shows them once supplied', async () => {
  const { elements: e, downloads } = await openEditor({ localStorage: memorySettings() });
  e.charGrid.replaceChildren = (...cards) => { e.charGrid.children = cards; };
  initializeCanvas(createCanvas);
  const dot = createCanvas(10, 10);
  dot.getContext('2d').fillRect(0, 0, 10, 10);
  const psdFile = (...names) => {
    const data = writePsd({
      width: 1750, height: 2336,
      children: names.map((name) => ({ name, left: 600, top: 440, canvas: dot })),
    });
    return { name: 'Test.psd', arrayBuffer: async () => data };
  };
  const visible = (id) => {
    e.part.value = id;
    e.part.onchange();
    return !/\bdim\b/.test(layerRow(e).className);
  };
  const exportedIds = async () => {
    await e.exportPsd.onclick();
    const psd = readPsd(await downloads.pop().arrayBuffer(), {
      skipLayerImageData: true, skipCompositeImageData: true, skipThumbnail: true,
    });
    return psd.children.map((layer) => layer.name.split(' · ')[0]);
  };

  assert.equal(e.hideMissingParts, undefined);
  const offered = () => e.part.children.filter(({ hidden }) => !hidden).map(({ value }) => value);
  assert.equal(offered().length, 74);
  assert.equal(visible('handR'), true);
  await e.psdFile.onchange({ target: { files: [psdFile('back', 'nose')] } });
  // It can do without hands, so nobody has to know about them. A tail would be missed.
  assert.ok(offered().includes('tail') && offered().includes('armR'));
  for (const id of ['handR', 'foreL', 'cuffR', 'fist', 'thumbBack']) assert.ok(!offered().includes(id), id);
  // Safari also shows the options that are only hidden.
  assert.ok(e.part.children.every(({ hidden, disabled }) => hidden === disabled), 'what is not offered cannot be chosen');
  assert.ok(offered().includes(e.part.value), `${e.part.value} is still chosen`);
  assert.equal(visible('back'), true, e.filesFeedback.textContent);
  assert.equal(visible('tail'), false);
  assert.equal(visible('glintR'), false);
  assert.equal(visible('shutR'), false);
  assert.match(e.filesFeedback.textContent, /欠けているパーツ 44 レイヤーは非表示/);
  assert.equal(e.filesFeedback.textContent.split('閉じた目').length, 2);
  assert.deepEqual((await exportedIds()).sort(), ['back', 'nose']);

  // Show all must not reveal built-in artwork, and a backup keeps the gaps.
  e.showAllParts.onclick();
  assert.equal(visible('tail'), false);
  e.backupProject.onclick();
  const backup = downloads.pop();
  const aikoTail = JSON.parse(e.model.textContent).parts.find((p) => p.id === 'tail').url;
  assert.ok(!(await backup.text()).includes(aikoTail));
  await e.projectFile.onchange({ target: { files: [Object.assign(backup, { name: 'Copy.mochi.json' })] } });
  assert.equal(visible('tail'), false, e.filesFeedback.textContent);
  assert.deepEqual((await exportedIds()).sort(), ['back', 'nose']);
  await e.charGrid.children[1].children[1].children[2].children[0].onclick();

  // A part the user hid stays hidden. A part added by this update appears.
  e.part.value = 'nose';
  e.part.onchange();
  pressLayer(e, 'eye');
  e.charGrid.children[1].children[1].children[2].children[3].onclick();
  await e.updateCharPsdFile.onchange({ target: { files: [psdFile('tail', 'nose')] } });
  assert.equal(visible('tail'), true, e.filesFeedback.textContent);
  assert.equal(visible('nose'), false);
  assert.equal(visible('skirt'), false);

  await e.psdFile.onchange({ target: { files: [psdFile('back')] } });
  assert.equal(visible('tail'), false);
  assert.deepEqual(await exportedIds(), ['back']);
  e.backupProject.onclick();
  const partial = JSON.parse(await downloads.pop().text());
  assert.equal(partial.parts.filter((p) => p.missing).length, 73);
  const base = JSON.parse(e.model.textContent);
  assert.ok(!partial.parts.some((p) => base.parts.some((b) => b.url === p.url)));
  // Older backups stored Aiko's original PNGs in place of missing parts.
  partial.parts = partial.parts.map((p) => p.missing ? base.parts.find((b) => b.id === p.id) : p);
  partial.name = 'Legacy QA';
  const mixed = { name: 'legacy.mochi.json', text: async () => JSON.stringify(partial) };
  await e.projectFile.onchange({ target: { files: [mixed] } });
  assert.equal(e.activeCharPill.textContent, partial.name);
  assert.deepEqual(await exportedIds(), ['back']);
  e.backupProject.onclick();
  const cleaned = JSON.parse(await downloads.pop().text());
  assert.equal(cleaned.parts.filter((p) => p.missing).length, 73);
  assert.ok(!cleaned.parts.some((p) => base.parts.some((b) => b.url === p.url)));
});

test('Auto system language on first run, manual override, live layer names and PSD export', async () => {
  const localStorage = memorySettings();
  const navigator = { languages: ['zh-TW'] };
  const { elements: e, downloads } = await openEditor({ localStorage, navigator });
  const back = e.part.children.find((opt) => opt.value === 'back');
  assert.equal(e.langSelect.value, 'auto');
  assert.equal(back.textContent, '後髮 · back');
  assert.equal(e.offsets.children[0].children[2].title, '水平位移');
  e.part.value = 'back';
  e.partsList.replaceChildren = (...rows) => { e.partsList.children = rows; };
  const change = (lang) => {
    e.langSelect.value = lang;
    e.langSelect.onchange();
    assert.equal(e.part.value, 'back');
  };
  change('ja');
  assert.equal(back.textContent, '後ろ髪 · back');
  navigator.languages = ['zh-Hans'];
  change('auto');
  assert.equal(back.textContent, '后发 · back');
  navigator.languages = ['de-DE'];
  change('auto');
  assert.equal(back.textContent, 'Back Hair · back', 'most people can read that');
  navigator.languages = [];
  change('auto');
  assert.equal(back.textContent, 'Back Hair · back');
  navigator.languages = ['ja-JP', 'en-US'];
  change('auto');
  assert.equal(back.textContent, '後ろ髪 · back');
  navigator.languages = ['de-DE', 'en-US'];
  change('auto');
  assert.equal(back.textContent, 'Back Hair · back');
  const offset = e.offsets.children[0].children;
  assert.equal(offset[2].title, offset[0].textContent);
  assert.match(offset[2].title, /[a-z]/i);
  const names = e.partsList.children.map((row) => row.children[1].children[0].textContent);
  assert.ok(names.includes('Back Hair'));
  assert.ok(names.includes('Animal Ear or Horn'));
  await e.exportPsd.onclick();
  const psd = readPsd(await downloads.pop().arrayBuffer(), {
    skipLayerImageData: true, skipCompositeImageData: true, skipThumbnail: true,
  });
  assert.equal(psd.children.length, 74);
  assert.ok(psd.children.some((p) => p.name === 'back · Back Hair'));
  change('zh-CN');
  const { elements: restored } = await openEditor({ localStorage, navigator });
  assert.equal(restored.langSelect.value, 'zh-CN');
  assert.equal(restored.part.children.find((opt) => opt.value === 'back').textContent, '后发 · back');
});

test('Wind controls support presets, undo and settings restore without losing manual wind', async () => {
  const { elements: e, downloads } = await openEditor();
  const preset = (value) => {
    e.windPreset.value = value;
    e.windPreset.onchange();
  };
  const strength = e.windControls.children[0].children[1];
  const poseWind = e.poses.children.at(-1).children[1];
  poseWind.value = 0.31;
  poseWind.oninput();
  assert.equal(e.windPreset.value, 'auto');
  assert.equal(strength.disabled, true);
  preset('breeze');
  assert.equal(+strength.value, 0.55);
  e.windDirection.value = '-1';
  e.windDirection.onchange();
  assert.equal(e.windPreset.value, 'custom');
  e.editUndo.onclick();
  assert.equal(e.windPreset.value, 'breeze');
  e.editRedo.onclick();
  assert.equal(+e.windDirection.value, -1);
  strength.value = 1.23;
  strength.oninput();
  assert.equal(+poseWind.value, 1.23);
  e.save.onclick();
  const saved = JSON.parse(await downloads[0].text());
  assert.deepEqual(saved.wind, { strength: 1.23, direction: -1, gust: 0.24, turbulence: 0.22 });
  preset('auto');
  assert.equal(+poseWind.value, 0.31);
  await e.file.onchange({ target: { files: downloads } });
  assert.equal(+strength.value, 1.23);
  assert.equal(+e.windDirection.value, -1);
});

test('Physics inspector highlights groups, edits presets, slows playback and keeps PNG clean', async () => {
  const { elements: e, downloads, tick } = await openEditor();
  openTab(e, 'physics');
  e.group.value = 'back';
  e.group.onchange();
  const params = () => e.params.children.map((row) => +row.children[1].value);
  const original = params();
  e.physicsPreset.value = 'soft';
  e.physicsPreset.onchange();
  assert.ok(params()[1] < original[1]);
  e.editUndo.onclick();
  assert.deepEqual(params(), original);
  e.editRedo.onclick();
  assert.equal(e.physicsPreset.value, 'soft');
  e.params.children[0].children[1].value = 0.21;
  e.params.children[0].children[1].oninput();
  assert.equal(e.physicsPreset.value, 'custom');
  e.resetGroup.onclick();
  assert.deepEqual(params(), original);
  openTab(e, 'animation');
  e.keyPlay.onclick();
  e.screen.clientWidth = 0;
  let now = 0;
  const run = (times) => { while (times--) tick((now += 100)); };
  run(1);
  const began = timelineAt(e);
  for (const [rate, expected] of [[0.25, 0.1], [0.5, 0.3], [1, 0.7]]) {
    e.physicsSpeed.value = String(rate);
    e.physicsSpeed.onchange();
    run(4);
    assert.equal(Math.round((timelineAt(e) - began) * 100) / 100, expected);
  }
  // In the middle of the wind.
  openTab(e, 'physics');
  e.clips.children[3].onclick();
  run(11);
  e.keyPlay.onclick();
  e.screen.clientWidth = 640;
  tick((now += 20));
  const screen = () => e.screen.toBuffer('image/png');
  const before = screen();
  e.exportPngPage.onclick();
  e.physicsBones.checked = true;
  e.physicsBones.onchange();
  tick((now += 20));
  const highlighted = screen();
  assert.ok(!before.equals(highlighted));
  e.group.value = 'sideR';
  e.group.onchange();
  tick((now += 20));
  assert.ok(!highlighted.equals(screen()));
  e.physicsBones.checked = false;
  e.physicsContacts.checked = true;
  e.physicsContacts.onchange();
  tick((now += 20));
  assert.ok(!before.equals(screen()));
  e.physicsBones.checked = true;
  e.physicsBones.onchange();
  tick((now += 20));
  e.exportPngPage.onclick();
  assert.deepEqual(await downloads[0].arrayBuffer(), await downloads[1].arrayBuffer());
  openTab(e, 'pose');
  tick((now += 20));
  assert.ok(before.equals(screen()));
});

test('FPS counts actual frame intervals even below 10 Hz and in slow motion', async () => {
  const { elements: e, tick } = await openEditor();
  e.screen.clientWidth = 0;
  tick(0);
  for (let i = 1; i <= 3; i++) tick(i * 200);
  assert.equal(e.fpsBadge.textContent, '5 FPS');
  e.physicsSpeed.value = '0.25';
  e.physicsSpeed.onchange();
  for (let i = 1; i <= 25; i++) tick(600 + i * 20);
  assert.equal(e.fpsBadge.textContent, '50 FPS');
  tick(2100);
  assert.equal(e.fpsBadge.textContent, '1 FPS');
  tick(6200);
  for (let i = 1; i <= 6; i++) tick(6200 + i * 100);
  assert.equal(e.fpsBadge.textContent, '10 FPS');
});

test('Keyframe editor previews tracks, moves, copies, deletes, undoes and saves keys', async () => {
  const { elements: e, downloads, tick } = await openEditor();
  tick(0);
  e.tabs.children.find(b => b.dataset.tab === 'animation').onclick();
  const seek = value => e.keySeek.oninput({ target: { value } });
  const set = value => {
    e.keyValue.value = value;
    e.keyValue.oninput();
    e.keySet.onclick();
  };
  set(-20);
  seek(200);
  set(20);
  seek(100);
  assert.equal(+e.keyValue.value, 0);
  e.keyTrack.value = 'blink';
  e.keyTrack.onchange();
  assert.equal(e.keyValue.max, 1);
  set(1);
  e.keyCopy.onclick();
  seek(300);
  e.keyPaste.onclick();
  assert.equal(e.keyPaste.disabled, true);
  e.keyRemove.onclick();
  assert.equal(e.keyRemove.disabled, true);
  e.editUndo.onclick();
  assert.equal(e.keyRemove.disabled, false);
  e.editRedo.onclick();
  e.keyTrack.value = 'yaw';
  e.keyTrack.onchange();
  const lane = e.keyRows.children[0].children[1];
  lane.getBoundingClientRect = () => ({ left: 0, width: 1000 });
  const dot = lane.children.at(-1);
  dot.onpointerdown({button:0,clientX:200});
  dot.onpointerup({clientX:400});
  seek(200);
  assert.equal(+e.keyValue.value, 0);
  e.keyPlay.onclick();
  tick(40);
  assert.ok(+e.keyValue.value > 0);
  e.save.onclick();
  const saved = JSON.parse(await downloads.at(-1).text());
  assert.deepEqual(saved.keyframes, {yaw:[[0,-20],[400,20]],blink:[[100,1]]});
  e.clips.children[0].onclick();
  assert.equal(e.keyEditor.hidden,true);
  e.keyReturn.onclick();
  assert.equal(+e.keyValue.value,-20);
});

test('Curve presets and numeric edits preview, undo, copy and restore in settings', async () => {
  const {elements:e,downloads} = await openEditor();
  e.tabs.children.find(b=>b.dataset.tab==='animation').onclick();
  const seek = value=>e.keySeek.oninput({target:{value}});
  const preset = value=>{e.curvePreset.value=value;e.curvePreset.onchange();};
  assert.equal(e.curveBody.hidden,true);
  e.keySet.onclick();
  seek(200);
  e.keyValue.value=20;
  e.keySet.onclick();
  assert.equal(e.curveBody.hidden,false);
  seek(100);
  preset('easeIn');
  assert.ok(+e.keyValue.value<10);
  preset('easeOut');
  assert.ok(+e.keyValue.value>10);
  e.editUndo.onclick();
  assert.equal(e.curvePreset.value,'easeIn');
  e.editRedo.onclick();
  assert.equal(e.curvePreset.value,'easeOut');
  preset('smooth');
  assert.equal(+e.keyValue.value,10);
  e.curveX1.value='0.15';
  e.curveX1.onchange();
  assert.equal(e.curvePreset.value,'custom');
  seek(0);
  e.keyCopy.onclick();
  seek(300);
  e.keyPaste.onclick();
  e.save.onclick();
  const data=JSON.parse(await downloads.at(-1).text());
  assert.deepEqual(data.keyframes.yaw[2],[300,0,[0.15,0,0.58,1]]);
  seek(100);
  preset('linear');
  assert.equal(+e.keyValue.value,10);
  await e.file.onchange({target:{files:[downloads.at(-1)]}});
  assert.equal(e.curvePreset.value,'custom');
  assert.equal(+e.curveX1.value,0.15);
});

const setKey = (e, time, value) => {
  e.keySeek.oninput({ target: { value: time } });
  e.keyValue.value = value;
  e.keyValue.oninput();
  e.keySet.onclick();
};

test('Undo, settings and character changes keep the mode after a visit to the timeline', async () => {
  const cameras = [];
  const navigator = {
    mediaDevices: {
      async getUserMedia() {
        const track = { stopped: false, stop() { this.stopped = true; } };
        cameras.push(track);
        return { getTracks: () => [track] };
      },
    },
  };
  const { elements: e, downloads, tick } = await openEditor({ navigator, performance });
  e.camVideo.play = async () => {};
  e.camOverlay = createCanvas(320, 240);
  e.charGrid.replaceChildren = (...cards) => { e.charGrid.children = cards; };
  const undoAnEdit = () => {
    e.physicsPreset.value = 'soft';
    e.physicsPreset.onchange();
    e.editUndo.onclick();
  };
  tick(0);
  openTab(e, 'animation');
  // With a key, the timeline stays the current clip on every other tab.
  e.keySet.onclick();
  openTab(e, 'physics');
  e.keyPlay.onclick();
  assert.match(e.status.textContent, /キーフレーム/);
  e.modeIdle.onclick();
  undoAnEdit();
  assert.match(e.status.textContent, /待機中/);
  e.modeMouse.onclick();
  const mouseStatus = e.status.textContent;
  undoAnEdit();
  assert.equal(e.status.textContent, mouseStatus);
  await e.modeCamera.onclick();
  undoAnEdit();
  assert.equal(cameras[0].stopped, false);
  assert.equal(e.camBox.hidden, false);

  // Nobody has to look at the layers from the front, so the camera stays until somebody wants that.
  openTab(e, 'layer');
  assert.equal(cameras[0].stopped, false);
  assert.equal(e.alignmentOptions.hidden, true);
  e.alignMode.onclick();
  assert.equal(cameras[0].stopped, true);
  // Undoing a layer move must not leave the alignment view either.
  const offset = e.offsets.children[0].children[1];
  offset.value = 12;
  offset.oninput();
  e.editUndo.onclick();
  assert.equal(+offset.value, 0);
  assert.equal(e.alignmentOptions.hidden, false);

  // Only a running idle motion moves the head between two frames.
  openTab(e, 'animation');
  openTab(e, 'pose');
  e.modeIdle.onclick();
  let now = 1000;
  const assertIdle = () => {
    const yaw = () => +e.poses.children[0].children[1].value;
    tick((now += 100));
    const before = yaw();
    tick((now += 2000));
    assert.notEqual(yaw(), before);
  };
  e.save.onclick();
  await e.file.onchange({ target: { files: [downloads.pop()] } });
  assertIdle();
  e.backupProject.onclick();
  const backup = Object.assign(downloads.pop(), { name: 'Copy.mochi.json' });
  await e.projectFile.onchange({ target: { files: [backup] } });
  assert.equal(e.charGrid.children.length, 2, e.filesFeedback.textContent);
  assertIdle();
});

test('Play runs the demo again once the timeline is left without keys', async () => {
  const { elements: e, tick } = await openEditor();
  e.screen.clientWidth = 0;
  tick(0);
  openTab(e, 'animation');
  openTab(e, 'pose');
  e.keyPlay.onclick();
  assert.match(e.status.textContent, /デモ再生/);

  openTab(e, 'animation');
  e.keyValue.value = 20;
  e.keyValue.oninput();
  e.keySet.onclick();
  openTab(e, 'pose');
  e.keyPlay.onclick();
  assert.match(e.status.textContent, /キーフレーム/);
  // Undoing the only key from another tab empties the timeline as well, and
  // redoing it brings the timeline back. Each clip starts at its beginning.
  tick(100);
  const lit = new Set();
  for (const button of e.clips.children)
    button.classList = { toggle: (_, on) => (on ? lit.add(button) : lit.delete(button)) };
  e.editUndo.onclick();
  assert.match(e.status.textContent, /デモ再生/);
  assert.deepEqual([...lit], [e.clips.children[0]]);
  openTab(e, 'physics');
  tick(200);
  e.editRedo.onclick();
  assert.match(e.status.textContent, /キーフレーム/);
  assert.equal(lit.size, 0);
  openTab(e, 'animation');
  assert.equal(timelineAt(e), 0);
  openTab(e, 'physics');

  // A demo that was picked by hand stays, whatever the history brings back.
  e.editUndo.onclick();
  e.clips.children[1].onclick();
  e.editRedo.onclick();
  assert.match(e.status.textContent, /デモ再生/);
  assert.deepEqual([...lit], [e.clips.children[1]]);
});

test('Loaded keys become the current clip unless a demo is already on screen', async () => {
  const { elements: e, downloads, tick } = await openEditor();
  e.screen.clientWidth = 0;
  let now = 0;
  tick(now);
  openTab(e, 'animation');
  e.keySet.onclick();
  e.save.onclick();
  const file = downloads.pop();
  e.editUndo.onclick();
  // Loads the file on another tab, while the demo stands in for the empty timeline.
  const loadAfter = async (prepare) => {
    openTab(e, 'animation');
    openTab(e, 'pose');
    e.modeIdle.onclick();
    prepare();
    await e.file.onchange({ target: { files: [file] } });
    if (e.modeAuto.classList.contains('on')) e.keyPlay.onclick();
    e.keyPlay.onclick();
    const lit = e.clips.children.filter((b) => b.classList.contains('on')).map(({ dataset }) => dataset.start);
    const [playing] = e.status.textContent.split(' · ');
    e.editUndo.onclick();
    return [playing, ...lit];
  };
  // Into the second clip of the demo.
  const run = () => {
    e.keyPlay.onclick();
    for (let i = 0; i < 42; i++) tick((now += 100));
  };
  const keys = ['キーフレーム'];
  assert.deepEqual(await loadAfter(() => {}), keys);
  assert.deepEqual(await loadAfter(e.modeIdle.onclick), keys);
  assert.deepEqual(await loadAfter(() => { run(); e.modeMouse.onclick(); }), keys);
  // A demo that has started keeps its place, playing or paused.
  assert.deepEqual(await loadAfter(run), ['デモ再生', '4']);
  assert.deepEqual(await loadAfter(() => { run(); e.keyPlay.onclick(); }), ['デモ再生', '4']);
});

test('An exported motion works on another character, keeps its layers and physics, and can be undone', async () => {
  const { elements: e, downloads } = await openEditor();
  e.charGrid.replaceChildren = (...cards) => { e.charGrid.children = cards; };
  const settings = async () => {
    e.save.onclick();
    return JSON.parse(await downloads.pop().text());
  };
  openTab(e, 'animation');
  assert.equal(e.keyExport.disabled, true);
  setKey(e, 0, -20);
  setKey(e, 400, 20);
  e.keySeek.oninput({ target: { value: 200 } });
  e.curvePreset.value = 'easeIn';
  e.curvePreset.onchange();
  assert.equal(e.keyExport.disabled, false);
  // A value that is only being tried out is not part of the motion yet.
  e.keyValue.value = 5;
  e.keyValue.oninput();
  e.keyExport.onclick();
  const motion = downloads.pop();
  assert.equal(motion.download, 'Mochi.motion.json');
  const keyframes = { yaw: [[0, -20, [0.42, 0, 1, 1]], [400, 20]] };
  assert.deepEqual(JSON.parse(await motion.text()), { format: 'mochi-motion/1', keyframes });

  // Restoring a backup adds a second character and makes it the current one.
  e.backupProject.onclick();
  const backup = Object.assign(downloads.pop(), { name: 'Copy.mochi.json' });
  await e.projectFile.onchange({ target: { files: [backup] } });
  assert.equal(e.charGrid.children.length, 2, e.filesFeedback.textContent);
  e.physicsPreset.value = 'soft';
  e.physicsPreset.onchange();
  const offset = e.offsets.children[0].children[1];
  offset.value = 12;
  offset.oninput();
  for (const time of [0, 400]) {
    e.keySeek.oninput({ target: { value: time } });
    e.keyRemove.onclick();
  }
  assert.equal(e.keyExport.disabled, true);
  // A track the motion does not use, which importing has to clear.
  e.keyTrack.value = 'roll';
  e.keyTrack.onchange();
  setKey(e, 100, 5);
  const before = await settings();
  assert.deepEqual(before.keyframes, { roll: [[100, 5]] });

  let dialogs = 0;
  e.keyFile.click = () => dialogs++;
  e.keyImport.onclick();
  assert.equal(dialogs, 1);
  const input = { files: [motion], value: 'Mochi.motion.json' };
  await e.keyFile.onchange({ target: input });
  assert.equal(e.status.textContent, '動作を読み込みました');
  // Choosing the same file again has to count as a new choice.
  assert.equal(input.value, '');
  assert.equal(e.keyClock.textContent, '0.00s');
  assert.equal(+e.poses.children[0].children[1].value, -20);
  assert.deepEqual(await settings(), { ...before, keyframes });
  e.editUndo.onclick();
  assert.deepEqual(await settings(), before);
  e.editRedo.onclick();
  assert.deepEqual(await settings(), { ...before, keyframes });
});

test('A file that is not a motion is refused and leaves the timeline as it was', async () => {
  const { elements: e, downloads } = await openEditor();
  const settings = async () => {
    e.save.onclick();
    return downloads.pop();
  };
  openTab(e, 'animation');
  setKey(e, 300, -20);
  const file = await settings();
  const before = await file.text();
  e.keyValue.value = 10;
  e.keyValue.oninput();
  const wrongFrames = { format: 'mochi-motion/1', keyframes: { yaw: [[0, 99]] } };
  for (const [choice, reason] of [
    [file, /^読込失敗 ・ 動作ファイルではありません/],
    [new Blob(['{']), /^読込失敗 ・ 動作ファイルではありません/],
    [new Blob([JSON.stringify(wrongFrames)]), /^読込失敗 ・ キーフレームが無効です$/],
  ]) {
    await e.keyFile.onchange({ target: { files: [choice] } });
    assert.match(e.status.textContent, reason);
    assert.equal(+e.keyValue.value, 10);
    assert.equal(e.keyClock.textContent, '3.00s');
  }
  // Closing the file dialog without a choice says nothing either.
  const status = e.status.textContent;
  await e.keyFile.onchange({ target: { files: [] } });
  assert.equal(e.status.textContent, status);
  assert.equal(await (await settings()).text(), before);
});

test('Trying a value on the timeline swings the hair, and undo drops it before any key', async () => {
  const { elements: e, tick } = await openEditor();
  const tryValue = (value) => {
    e.keyValue.value = value;
    e.keyValue.oninput();
  };
  // Above the shoulders only the hair can differ while the pose stays the same.
  const head = () =>
    Buffer.from(e.screen.getContext('2d').getImageData(0, 0, 640, 500).data);
  e.views.children[2].onclick();
  openTab(e, 'animation');
  let now = 0;
  tick(now);
  const assertSwing = () => {
    const swinging = head();
    switchPhysics(e);
    tick((now += 16));
    assert.ok(!swinging.equals(head()));
    switchPhysics(e);
  };
  tryValue(25);
  for (let i = 0; i < 6; i++) tick((now += 16));
  assertSwing();
  for (let i = 1; i <= 8; i++) {
    tryValue(25 - 5 * i);
    tick((now += 16));
  }
  assertSwing();

  // Nothing is saved yet, but there is a value to drop.
  assert.equal(e.editUndo.disabled, false);
  e.editUndo.onclick();
  assert.equal(+e.keyValue.value, 0);
  assert.equal(e.editUndo.disabled, true);
  tryValue(-15);
  openTab(e, 'pose');
  openTab(e, 'animation');
  assert.equal(e.editUndo.disabled, true);
  tryValue(-15);
  e.keySet.onclick();
  assert.equal(+e.keyValue.value, -15);
  tryValue(10);
  e.editUndo.onclick();
  assert.equal(+e.keyValue.value, -15);
  assert.equal(e.keyRemove.disabled, false);

  // On another tab the value is an ordinary pose, and undo is for that tab.
  tryValue(10);
  openTab(e, 'layer');
  assert.equal(e.alignmentOptions.hidden, false);
  const offset = e.offsets.children[0].children[1];
  offset.value = 12;
  offset.oninput();
  e.editUndo.onclick();
  assert.equal(+offset.value, 0);
  assert.equal(e.alignmentOptions.hidden, false);
  openTab(e, 'animation');
  e.editUndo.onclick();
  assert.equal(+e.keyValue.value, 0);
  assert.equal(e.keyRemove.disabled, true);
});

test('Dragging a value on the timeline swings the hair like the pose slider', async () => {
  const { elements: e, tick } = await openEditor();
  let now = 0;
  const drag = (input) => {
    for (const value of [0, 6, 12, 18, 24, 30, 22, 14, 6]) {
      input.value = value;
      input.oninput();
      tick((now += 16));
    }
    return e.screen.toBuffer('image/png');
  };
  e.views.children[2].onclick();
  tick(now);
  e.rest.onclick();
  const posed = drag(e.poses.children[0].children[1]);
  openTab(e, 'animation');
  assert.ok(posed.equals(drag(e.keyValue)));
});

test('A looping timeline carries hair swing across the join and holds it when paused', async () => {
  const { elements: e, tick } = await openEditor();
  const shot = () => e.screen.toBuffer('image/png');
  e.views.children[2].onclick();
  openTab(e, 'animation');
  setKey(e, 0, -20);
  setKey(e, 1000, 25);
  e.keySeek.oninput({ target: { value: 990 } });
  e.keyPlay.onclick();
  for (const now of [0, 100, 200]) tick(now);
  assert.equal(timelineAt(e), 0.1);
  const looped = shot();
  e.keyPlay.onclick();
  tick(216);
  assert.ok(looped.equals(shot()));
  // Choosing a track or dropping a tried value returns to the moment shown.
  e.keyTrack.value = 'blink';
  e.keyTrack.onchange();
  tick(232);
  assert.ok(looped.equals(shot()));
  e.keyValue.value = 1;
  e.keyValue.oninput();
  tick(248);
  assert.ok(!looped.equals(shot()));
  e.editUndo.onclick();
  tick(264);
  assert.ok(looped.equals(shot()));
  // The same moment reached by scrubbing has not been through the join.
  e.keySeek.oninput({ target: { value: 20 } });
  e.keySeek.oninput({ target: { value: 10 } });
  tick(280);
  const scrubbed = shot();
  assert.ok(!looped.equals(scrubbed));
  for (const value of [30, 10]) e.keySeek.oninput({ target: { value } });
  tick(296);
  assert.ok(scrubbed.equals(shot()));
  // Nor does a loop of the demo count, when it stops at the same moment.
  e.keySeek.oninput({ target: { value: 0 } });
  tick(312);
  const start = shot();
  e.clips.children[5].onclick();
  e.screen.clientWidth = 0;
  for (let i = 1; i <= 40; i++) tick(312 + i * 100);
  e.screen.clientWidth = 640;
  assert.ok(e.clips.children[0].classList.contains('on'), 'the demo has started again');
  e.keyReturn.onclick();
  tick(4400);
  assert.ok(start.equals(shot()));
});

test('Importing a PSD of another shape says so, and one of the same shape does not', async () => {
  const { elements: e } = await openEditor({ localStorage: memorySettings() });
  initializeCanvas(createCanvas);
  const dot = createCanvas(10, 10);
  dot.getContext('2d').fillRect(0, 0, 10, 10);
  const load = async (width, height) => {
    const data = writePsd({
      width, height, children: [{ name: 'nose', left: width / 2, top: height / 4, canvas: dot }],
    });
    const file = { name: 'Test.psd', arrayBuffer: async () => data };
    await e.psdFile.onchange({ target: { files: [file] } });
    return e.filesFeedback.textContent;
  };
  assert.match(await load(1000, 1000), /「Test」を読み込みました.*1000 × 1000.*1750 × 2336/);
  assert.doesNotMatch(await load(875, 1168), /1750 × 2336/);
});

test('The undo shortcut works from sliders and menus but leaves text fields alone', async () => {
  const page = {};
  const { elements: e } = await openEditor({ window: listeners(page) });
  e.filesPage.hidden = e.settingsModal.hidden = true;
  const slider = e.params.children[0].children[1];
  const start = +slider.value;
  const press = (target, shiftKey = false) => {
    let handled = false;
    page.keydown({
      key: 'z', metaKey: true, shiftKey, target,
      preventDefault: () => { handled = true; },
    });
    return handled;
  };
  const drag = () => {
    slider.value = start + 0.3;
    slider.oninput();
  };
  for (const target of [
    { tagName: 'INPUT', type: 'range' },
    { tagName: 'INPUT', type: 'checkbox' },
    { tagName: 'SELECT', type: 'select-one' },
    { tagName: 'BODY' },
  ]) {
    drag();
    assert.ok(press(target), target.type);
    assert.equal(+slider.value, start, target.type);
    assert.ok(press(target, true));
    assert.equal(+slider.value, start + 0.3);
    e.editUndo.onclick();
  }
  drag();
  for (const target of [
    { tagName: 'INPUT', type: 'text' },
    { tagName: 'INPUT', type: 'number' },
    { tagName: 'TEXTAREA', type: 'textarea' },
    { tagName: 'DIV', isContentEditable: true },
  ]) {
    assert.ok(!press(target), target.type);
    assert.equal(+slider.value, start + 0.3);
  }
});

test('The mouse does not keep half a blink or the face of a demo', async () => {
  const { elements: e, tick } = await openEditor();
  e.screen.clientWidth = 0;
  const face = () => e.faceSliders.children.map((row) => +row.children[1].value);
  let now = 0;
  tick(now);
  for (const [button, isCaught] of [
    [e.modeIdle, ([blink]) => blink > 0.4 && blink < 0.9],
    [e.modeAuto, (values) => values.some((value) => value > 0.5)],
  ]) {
    button.onclick();
    for (let i = 0; i < 600 && !isCaught(face()); i++) tick((now += 40));
    assert.ok(isCaught(face()), 'nothing to leave behind');
    e.modeMouse.onclick();
    tick((now += 40));
    assert.deepEqual(new Set(face()), new Set([0]));
  }
  // What was set by hand stays.
  const happyEye = e.poses.children[6].children[1];
  happyEye.value = 0.8;
  happyEye.oninput();
  e.modeMouse.onclick();
  tick((now += 40));
  assert.equal(+happyEye.value, 0.8);
});

test('Mouse follow returns to the front when the pointer leaves the window', async () => {
  const page = {};
  const { elements: e, root, tick } = await openEditor({ window: listeners(page) });
  e.screen.clientWidth = 0;
  e.stage.getBoundingClientRect = () => ({ left: 0, top: 0, width: 640, height: 640 });
  const yaw = () => +e.poses.children[0].children[1].value;
  let now = 0;
  const wait = () => { for (let i = 0; i < 20; i++) tick((now += 100)); };
  tick(now);
  e.modeMouse.onclick();
  page.pointermove({ clientX: 640, clientY: 320 });
  wait();
  assert.ok(yaw() > 20);
  root.mouseleave?.({});
  wait();
  assert.ok(Math.abs(yaw()) < 0.5, `still turned by ${yaw()}`);
  page.pointermove({ clientX: 0, clientY: 320 });
  wait();
  assert.ok(yaw() < -20);
});

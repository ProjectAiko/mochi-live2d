import test from 'node:test';
import assert from 'node:assert/strict';
import { createCanvas, loadImage } from '@napi-rs/canvas';
import { apart, doc, partOf, render, showing, withArms } from './arm-stage.js';
import { TextUrl, createWindow, openEditor } from './open-editor.js';
import { DICT } from '../src/i18n.js';
import { layerMatrix, point } from '../src/skeleton.js';

const near = (place, wanted, slack) => assert.ok(apart(place, wanted) <= slack, `${place} is not near ${wanted}`);

// The editor with the layers at rest. `at` tells where on the screen a place of the stage is, and `drag` moves whatever is there.
async function openLayers() {
  const page = {},
    window = createWindow(page),
    { localStorage } = window,
    { elements: e, tick, downloads } = await openEditor({ devicePixelRatio: 2, window, localStorage, URL: TextUrl });
  e.filesPage.hidden = e.settingsModal.hidden = true;
  e.tabs.children[2].onclick();
  e.layerSnap.checked = false;
  tick(0);
  const { screen } = e;
  Object.assign(screen, { style: {}, getBoundingClientRect: () => ({ left: 100, top: 45 }) });
  const at = ([x, y], type) => ({
    type, pointerId: 7, button: 0, preventDefault() {},
    clientX: 420 + (x - 875) * (628 / 1370),
    clientY: 57 + y * (628 / 1370),
  });
  function drag(from, to, { end = 'pointerup' } = {}) {
    screen.onpointerdown(at(from));
    for (const share of [0.3, 0.7, 1])
      screen.onpointermove(at([0, 1].map((n) => from[n] + share * (to[n] - from[n]))));
    if (end) screen.onpointerup(at(to, end));
  }
  const choose = (id) => {
    e.part.value = id;
    e.part.onchange();
  };
  // Moves the sliders of the selected layer, from the first one on.
  const place = (...values) => values.forEach((value, n) => {
    const input = e.offsets.children[n].children[1];
    input.value = value;
    input.oninput();
  });
  async function layers() {
    e.save.onclick();
    return JSON.parse(await downloads.pop().text()).layers;
  }
  const values = () => e.joint.children.map(({ children }) => [+children[1].value, +children[2].value]);
  // What the screen shows next to a place of the stage, by how many of its pixels it is to the right.
  let time = 0;
  function colorAt([x, y], right = 0) {
    tick(time += 100);
    const scale = (2 * 628) / 1370,
      [left, top] = [640 + (x - 875) * scale, 24 + y * scale].map(Math.round);
    return [...screen.getContext('2d').getImageData(left + right, top, 1, 1).data];
  }
  return { e, page, screen, at, drag, choose, place, layers, values, colorAt, downloads };
}
const isOrange = ([red, green, blue]) => red > 200 && green < 160 && blue < 110;
const found = (id) => render.jointsOf(id, showing([id])).elbow;

test('The elbow of an arm can be dragged as one edit, which undo and Escape take back', async () => {
  const { e, page, screen, at, drag, choose, layers, values } = await openLayers();
  choose('armR');
  const [x, y] = found('armR');
  assert.deepEqual(values(), [x, y].map((value) => [Math.round(value), Math.round(value)]));
  assert.equal(e.findJoint.disabled, true);
  // Holding it is no choice yet.
  drag([x + 5, y - 4], [x + 5, y - 4]);
  assert.deepEqual(await layers(), {});
  // The dot does not jump to where somebody grabs it.
  drag([x + 5, y - 4], [x + 35, y - 44]);
  const { armR } = await layers();
  assert.deepEqual(armR, { x: 0, y: 0, visible: true, elbow: armR.elbow });
  near(armR.elbow, [x + 30, y - 40], 1.5);
  assert.deepEqual(values(), armR.elbow.map((value) => [value, value]));
  assert.equal(e.findJoint.disabled, false);
  e.editUndo.onclick();
  assert.deepEqual(await layers(), {});
  assert.equal(e.editUndo.disabled, true, 'all of it is one edit');
  e.editRedo.onclick();
  assert.deepEqual(await layers(), { armR });
  // A click alone changes nothing.
  screen.onpointerdown(at(armR.elbow));
  screen.onpointerup(at(armR.elbow, 'pointerup'));
  assert.deepEqual(await layers(), { armR });
  drag(armR.elbow, [x - 30, y + 60], { end: 'pointercancel' });
  assert.deepEqual(await layers(), { armR });
  drag(armR.elbow, [x - 30, y + 60], { end: null });
  page.keydown({ key: 'Escape', target: { tagName: 'BODY' }, preventDefault() {}, stopPropagation() {} });
  assert.deepEqual(await layers(), { armR });
  e.findJoint.onclick();
  assert.deepEqual(await layers(), { armR: { x: 0, y: 0, visible: true } });
  assert.equal(e.findJoint.disabled, true);
  assert.deepEqual(values().map(([value]) => value), [x, y].map(Math.round));
});

test('An elbow stays in the picture of its arm, wherever the settings of its layer have put it', async () => {
  const { e, drag, choose, place, layers } = await openLayers();
  choose('armL');
  place(30, -20, 80, 40);
  const part = partOf('armL'),
    patch = (await layers()).armL,
    placed = layerMatrix(part, patch),
    shown = render.jointsOf('armL', showing(['armL'], { armL: patch })).elbow;
  drag(shown, [shown[0] + 40, shown[1] - 25]);
  const { elbow } = (await layers()).armL;
  near(point(placed, ...elbow), [shown[0] + 40, shown[1] - 25], 2);
  assert.deepEqual((await layers()).armL, { ...patch, elbow });
  // Another setting leaves the elbow where it is in the picture.
  place(0);
  assert.deepEqual((await layers()).armL.elbow, elbow);
  // Nobody can lose it outside of the picture.
  const now = point(layerMatrix(part, (await layers()).armL), ...elbow);
  drag(now, [now[0] + 3000, now[1] - 3000]);
  const [x, y] = (await layers()).armL.elbow;
  assert.ok(x >= part.x && x <= part.x + part.width && y >= part.y && y <= part.y + part.height, `${x}, ${y}`);
  e.resetLayer.onclick();
  assert.deepEqual(await layers(), {});
});

test('The sliders and the fields next to them set the elbow as well', async () => {
  const { e, choose, layers, values } = await openLayers();
  choose('armR');
  const [across, down] = e.joint.children.map(({ children }) => children),
    [x, y] = found('armR').map(Math.round),
    part = partOf('armR');
  assert.deepEqual([across, down].map(([, input]) => [input.min, input.max]), [
    [part.x, part.x + part.width], [part.y, part.y + part.height],
  ]);
  across[1].value = x + 12;
  across[1].oninput();
  assert.deepEqual((await layers()).armR.elbow, [x + 12, y]);
  down[2].value = '900';
  down[2].onchange();
  assert.deepEqual((await layers()).armR.elbow, [x + 12, 900]);
  // There is nothing beyond the picture.
  down[2].value = '99999';
  down[2].onchange();
  assert.deepEqual(values()[1], [part.y + part.height, part.y + part.height]);
  down[2].value = '';
  down[2].onchange();
  assert.deepEqual(values()[1], [part.y + part.height, part.y + part.height]);
});

test('Moving a slider of the elbow is one edit, and its name follows the language', async () => {
  const { e, choose, layers } = await openLayers();
  choose('armR');
  const [name, input, field] = e.joint.children[0].children,
    first = +input.value;
  input.onpointerdown();
  for (const more of [3, 8, 20]) {
    input.value = first + more;
    input.oninput();
  }
  input.onchange();
  assert.equal((await layers()).armR.elbow[0], first + 20);
  e.editUndo.onclick();
  assert.deepEqual(await layers(), {});
  for (const lang of ['en', 'ja']) {
    e.langSelect.value = lang;
    e.langSelect.onchange();
    assert.deepEqual([name.textContent, field.title], [DICT[lang]['layer.elbowX'], DICT[lang]['layer.elbowX']]);
  }
});

test('Only an arm has an elbow, and one that is locked or shown as it was drawn keeps it', async () => {
  const { e, drag, choose, layers, colorAt } = await openLayers();
  choose('back');
  assert.equal(e.jointTools.hidden, true);
  choose('armR');
  assert.equal(e.jointTools.hidden, false);
  const [x, y] = found('armR');
  assert.ok(isOrange(colorAt([x, y])));
  e.layerOriginal.checked = true;
  drag([x, y], [x + 40, y]);
  assert.deepEqual(await layers(), {});
  choose('armR');
  assert.ok(!isOrange(colorAt([x, y])), 'the picture as it was drawn has no marks');
  e.layerOriginal.checked = false;
  e.layerLocked.onchange({ target: { checked: true } });
  assert.deepEqual(e.joint.children.map(({ children }) => children[1].disabled), [true, true]);
  drag([x, y], [x + 40, y]);
  choose('armR');
  assert.equal((await layers()).armR.elbow, undefined);
  assert.equal(e.findJoint.disabled, true);
  const [red, , blue] = colorAt([x, y]);
  assert.ok(blue > red, 'nobody can move this dot');
  e.layerLocked.onchange({ target: { checked: false } });
  // Away from the dot, the whole layer moves, and its elbow goes along.
  choose('armR');
  drag([x - 40, y + 120], [x - 20, y + 130]);
  assert.deepEqual((await layers()).armR, { x: 20, y: 10, visible: true });
  // A hidden layer has nothing to grab.
  e.visible.onchange({ target: { checked: false } });
  drag([x + 20, y + 10], [x + 60, y]);
  choose('armR');
  assert.equal((await layers()).armR.elbow, undefined);
});

test('An elbow that somebody has chosen cannot be given up while its layer is locked', async () => {
  const { e, drag, choose, layers } = await openLayers();
  choose('armR');
  const [x, y] = found('armR');
  drag([x, y], [x + 30, y]);
  e.layerLocked.onchange({ target: { checked: true } });
  assert.equal(e.findJoint.disabled, true);
  e.layerLocked.onchange({ target: { checked: false } });
  assert.equal(e.findJoint.disabled, false);
  assert.ok((await layers()).armR.elbow);
});

test('The wrist of a hand can be moved in the same way', async () => {
  const { e, drag, choose, layers, values, colorAt } = await openLayers(),
    wristOf = (patches) => render.jointsOf('armR', showing(['armR', 'handR'], patches)).wrist,
    [x, y] = wristOf();
  choose('armR');
  assert.ok(!isOrange(colorAt([x, y])));
  choose('handR');
  assert.ok(isOrange(colorAt([x, y])));
  assert.deepEqual(values().map(([value]) => value), [x, y].map(Math.round));
  drag([x + 3, y - 2], [x + 15, y + 22]);
  const { armR, handR } = await layers();
  assert.equal(armR, undefined);
  assert.deepEqual(handR, { x: 0, y: 0, visible: true, wrist: handR.wrist });
  near(handR.wrist, [x + 12, y + 24], 1.5);
  near(wristOf({ handR }), handR.wrist, 1e-6);
  for (const lang of ['en', 'ja']) {
    e.langSelect.value = lang;
    e.langSelect.onchange();
    const names = e.joint.children.map(({ children }) => children[0].textContent);
    assert.deepEqual([...names, e.findJoint.textContent, e.jointHint.textContent],
      ['layer.wristX', 'layer.wristY', 'layer.findWrist', 'layer.wristHint'].map((key) => DICT[lang][key]));
    choose('armR');
    assert.deepEqual(
      [e.findJoint, e.jointHint].map((element) => element.textContent),
      ['layer.findElbow', 'layer.elbowHint'].map((key) => DICT[lang][key]));
    choose('handR');
  }
  const [across] = e.joint.children.map(({ children }) => children);
  across[1].value = Math.round(x) + 30;
  across[1].oninput();
  assert.deepEqual((await layers()).handR.wrist, [Math.round(x) + 30, handR.wrist[1]]);
  assert.equal(e.findJoint.disabled, false);
  e.findJoint.onclick();
  assert.deepEqual(await layers(), { handR: { x: 0, y: 0, visible: true } });
  assert.equal(e.findJoint.disabled, true);
  // A sign has no joint of its own. It turns with the hand.
  choose('fist');
  assert.equal(e.jointTools.hidden, true);
});

test('A character may have its hand at its chest, or an arm less', async () => {
  const { e, choose, downloads } = await openLayers(),
    { x, y, part, pictures } = withArms([[-6, -8], [60, 300], [-90, 180]], () => {}, { height: 860 });
  e.backupProject.onclick();
  const backup = JSON.parse(await downloads.pop().text()),
    arms = {
      armR: { x, y, width: part.width, height: part.height, url: pictures.armR.toDataURL('image/png') },
      armL: { missing: true },
    };
  const text = JSON.stringify({ ...backup, name: 'Somebody', parts: backup.parts.map((p) => ({ ...p, ...arms[p.id] })) });
  await e.projectFile.onchange({ target: { files: [Object.assign(new Blob([text]), { name: 'Somebody.mochi.json' })] } });
  choose('armR');
  assert.equal(e.jointTools.hidden, false);
  assert.equal(e.jointHint.textContent, DICT.ja['layer.wholeArm']);
  // It bends as soon as somebody says where.
  const input = e.joint.children[0].children[1];
  input.value = +input.value + 5;
  input.oninput();
  assert.equal(e.jointHint.textContent, DICT.ja['layer.elbowHint']);
  choose('armL');
  assert.equal(e.jointTools.hidden, true);
});

test('The editor shows the joints of an arm, tells how it moves, and an exported picture has no marks', async () => {
  const { e, screen, at, choose, colorAt, downloads } = await openLayers(),
    [x, y] = found('armR');
  choose('back');
  assert.ok(!isOrange(colorAt([x, y])));
  choose('armR');
  // The screen has two pixels for each one of the page, so the dot is 28 of them wide.
  for (const [right, isDot] of [[0, true], [11, true], [-11, true], [20, false], [-20, false]])
    assert.equal(isOrange(colorAt([x, y], right)), isDot, `${colorAt([x, y], right)} is ${right} away from the elbow`);
  assert.equal(e.jointHint.textContent, DICT.ja['layer.elbowHint']);
  // The pointer tells what it would grab.
  const cursorAt = (right) => {
    const event = at([x, y]);
    screen.onpointermove({ ...event, clientX: event.clientX + right });
    return screen.style.cursor;
  };
  assert.deepEqual([0, 12, 16, -12, -16].map(cursorAt), ['grab', 'grab', 'crosshair', 'grab', 'crosshair']);
  // An export is as if nothing was selected.
  e.png.onclick();
  const picture = await loadImage(Buffer.from(await downloads.pop().arrayBuffer())),
    c = createCanvas(doc.w, doc.h).getContext('2d');
  c.drawImage(picture, 0, 0);
  // There is nothing beside the shoulder but the frame.
  const { x: left, y: top } = partOf('armR'),
    { data } = c.getImageData(left - 1, top + 40, 2, 40);
  assert.ok(data.every((value, i) => i % 4 !== 3 || value === 0), 'the frame of the layer is in the picture');
});

test('An elbow goes along when an updated PSD has its arm somewhere else', async () => {
  const { e, choose, drag, place, layers, downloads } = await openLayers();
  e.charGrid.replaceChildren = (...cards) => { e.charGrid.children = cards; };
  e.backupProject.onclick();
  const backup = Object.assign(downloads.pop(), { name: 'Aiko.mochi.json' });
  await e.projectFile.onchange({ target: { files: [backup] } });
  choose('armR');
  const [x, y] = found('armR');
  drag([x, y], [x - 20, y + 30]);
  place(25, -12);
  const { elbow } = (await layers()).armR;
  // The exported PSD has the arm where the offset has moved it.
  await e.exportPsd.onclick();
  const psd = Object.assign(downloads.pop(), { name: 'edited.psd' });
  e.charGrid.children[1].children[1].children[2].children[3].onclick();
  await e.updateCharPsdFile.onchange({ target: { files: [psd] } });
  assert.deepEqual((await layers()).armR, { x: 0, y: 0, visible: true, elbow: [elbow[0] + 25, elbow[1] - 12] });
});

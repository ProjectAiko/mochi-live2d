import test from 'node:test';
import assert from 'node:assert/strict';
import { createCanvas, Image } from '@napi-rs/canvas';
import { initializeCanvas, writePsd } from 'ag-psd';
import { shotsOf, stageCamera } from '../src/camera.js';
import { initialEdits, projectFile, readProject, settingsFile } from '../src/edit-state.js';
import { modelFor } from '../src/character-model.js';
import { characterDocument, documentId, settingsDocument, splitDocument } from '../src/live-protocol.js';
import { neutral } from '../src/motion.js';
import { createOutput } from '../src/output.js';
import { createCharacterStore } from '../src/storage.js';
import { openEditor } from './open-editor.js';
import { aiko, doc, resized } from './other-character.js';

initializeCanvas(createCanvas);
globalThis.Image = Image;
const other = resized(0.6, 500, 300);
const fileOf = ({ parts, textures }) => {
  const children = parts.map(({ id, x, y }) => ({ name: id, left: x, top: y, canvas: textures[id] }));
  const data = writePsd({ width: doc.w, height: doc.h, children });
  return { target: { files: [{ name: 'Small.psd', arrayBuffer: async () => data }] } };
};
const near = (a, b, far = 3) => assert.ok(Math.abs(a - b) <= far, `${a} is not ${b}`);

async function openWith(character) {
  const editor = await openEditor(), { elements: e, downloads } = editor;
  e.charGrid.replaceChildren = (...cards) => { e.charGrid.children = cards; };
  await e.psdFile.onchange(fileOf(character));
  const backup = async () => {
    e.backupProject.onclick();
    const file = downloads.pop();
    return { file, joints: JSON.parse(await file.text()).joints };
  };
  const actions = (i) => e.charGrid.children[i].children[1].children[2].children;
  return { ...editor, e, backup, actions };
}

test('An imported character gets its joints, and keeps them in a backup and in its next version', async () => {
  const { e, backup, actions } = await openWith(other), { file, joints } = await backup();
  near(joints.scale, 0.6, 0.02);
  near(joints.middle, other.joints.middle);
  await e.projectFile.onchange({ target: { files: [Object.assign(file, { name: 'Small.mochi.json' })] } });
  assert.equal(e.charGrid.children.length, 3, e.filesFeedback.textContent);
  assert.deepEqual((await backup()).joints, joints);
  await actions(0)[0].onclick();
  assert.equal((await backup()).joints, undefined, 'Aiko has got the joints of somebody else');
  await actions(1)[0].onclick();
  assert.deepEqual((await backup()).joints, joints);
  // The next version of the file stands somewhere else.
  actions(1)[3].onclick();
  await e.updateCharPsdFile.onchange(fileOf(resized(0.6, 440, 300)));
  near((await backup()).joints.middle, joints.middle - 60);
});

test('The next version of a character swings as its own parts are long', async () => {
  const { height } = other.parts.find(({ id }) => id === 'skirt'), canvas = createCanvas(other.textures.skirt.width, height / 2);
  canvas.getContext('2d').drawImage(other.textures.skirt, 0, 0);
  const short = {
    parts: other.parts.map((part) => (part.id === 'skirt' ? { ...part, height: canvas.height } : part)),
    textures: { ...other.textures, skirt: canvas },
  };
  const { e, actions, downloads } = await openWith(short), groups = async () => {
    e.backupProject.onclick();
    return JSON.parse(await downloads.pop().text()).settings.groups;
  };
  const next = async (character) => {
    actions(1)[3].onclick();
    await e.updateCharPsdFile.onchange(fileOf(character));
    return groups();
  };
  const first = await groups();
  assert.ok(first.skirt[1] > doc.groups.skirt[1] * 1.3, `${first.skirt}`);
  assert.deepEqual(await next(short), first);
  const longer = await next(other);
  assert.ok(longer.skirt[1] < first.skirt[1] / 1.2, `${longer.skirt}`);
});

test('A handle of the grids is grabbed where the character shows it, and follows the pointer', async () => {
  const { e, tick, downloads } = await openWith(other), { screen } = e,
    model = modelFor(doc, other.parts, doc.parts, other.joints);
  screen.getBoundingClientRect = () => ({ left: 0, top: 0 });
  e.tabs.children.find(({ dataset }) => dataset.tab === 'warp').onclick();
  e.warpModes.children.find(({ dataset }) => dataset.warp === 'grid').onclick();
  e.showWarp.checked = true;
  e.warpTarget.value = 'face';
  e.warpTarget.onchange?.();
  e.centerWarp.onclick();
  tick(0);
  tick(20);
  const { scale, tx, ty, originX, originY } = stageCamera(2, 640, 640, neutral, 12, shotsOf(model)), handle = [874, 377.5];
  const at = (move = 0) => {
    const [x, y] = model.frame.head.from(handle[0] + move, handle[1]);
    return { pointerId: 1, button: 0, clientX: tx + (x - originX) * scale, clientY: ty + (y - originY) * scale };
  };
  screen.onpointerdown(at());
  screen.onpointermove(at(25));
  screen.onpointerup(at(25));
  e.save.onclick();
  const { warps } = JSON.parse(await downloads.pop().text());
  near(warps.face.center[4][0], 25, 1);
  near(warps.face.center[4][1], 0, 1);
});

test('The store and the backup keep joints, and a backup with damaged ones is refused', async () => {
  const { joints } = other, store = createCharacterStore({ indexedDB: null }), { id } = await store.save({ name: 'A', joints });
  assert.deepEqual((await store.get(id)).joints, joints);
  assert.equal('joints' in (await store.save({ name: 'B' })), false);
  const model = modelFor(doc, other.parts, doc.parts, joints);
  const parts = other.parts.map((part) => ({ ...part, url: other.textures[part.id].toDataURL('image/png') }));
  const file = projectFile({ ...model, parts }, 'A', initialEdits(model));
  assert.deepEqual(readProject(doc, JSON.stringify(file)).joints, joints);
  assert.equal(readProject(doc, projectFile(doc, 'Aiko', initialEdits(doc))).joints, null);
  assert.throws(() => readProject(doc, { ...file, joints: { ...joints, scale: -1 } }), /edit\.invalid/);
});

test('OBS shows such a character as large as the template and moves it in the same way', async () => {
  const parts = other.parts.map((part) => ({ ...part, url: other.textures[part.id].toDataURL('image/png') })), size = 200;
  const model = modelFor(doc, parts, doc.parts, other.joints),
    art = characterDocument(projectFile(model, 'A', initialEdits(doc)));
  const canvas = createCanvas(size, size), textures = aiko.textures;
  const output = createOutput({ doc, textures, makeCanvas: createCanvas, canvas, view: 'face' });
  let now = 1000;
  const look = () => {
    for (let i = 0; i < 12; i++) {
      now += 50;
      output.receive({ type: 'pose', pose: { ...neutral, yaw: 20 } }, now);
      output.frame(now);
    }
    return canvas.getContext('2d').getImageData(0, 0, size, size).data;
  };
  const before = look();
  for (const text of [art, settingsDocument(documentId(art), settingsFile(doc, initialEdits(doc)))])
    await Promise.all(splitDocument(text, 100000).map((message) => output.receive(message, now)));
  const after = look();
  let different = 0;
  for (let i = 0; i < before.length; i += 4) if ([0, 1, 2].some((n) => Math.abs(before[i + n] - after[i + n]) > 60)) different++;
  assert.ok(different > 0, 'Aiko is still there');
  assert.ok(different / (size * size) < 0.25, `${different} places look different`);
});

test('The view stays with the mouth and the eyes of a character that has only some of their layers', async () => {
  const absent = /^(teeth|tongue|lip|glint.|shut.|lower.)$/,
    { e, tick, downloads } = await openWith({ ...other, parts: other.parts.filter(({ id }) => !absent.test(id)) });
  e.screen.getBoundingClientRect = () => ({ left: 0, top: 0 });
  e.showWarp.checked = true;
  e.rest.onclick();
  e.tabs.children.find(({ dataset }) => dataset.tab === 'warp').onclick();
  for (const [part, when, middle] of [['mouth', 'open', [875, 481]], ['eyeR', 'blink', [803, 397]]]) {
    e.pointTarget.value = part;
    e.pointTarget.onchange();
    tick(20);
    e.pointKeys.children.find(({ dataset }) => dataset.when === when).onclick();
    tick(40);
    await null;
    tick(60);
    // A click in the middle of the stage puts a point there.
    e.pointTools.children.find(({ dataset }) => dataset.tool === 'add').onclick();
    const pointer = { pointerId: 1, button: 0, clientX: 320, clientY: 320 };
    e.screen.onpointerdown(pointer);
    e.screen.onpointerup(pointer);
    e.save.onclick();
    const [place] = JSON.parse(await downloads.pop().text()).shapes[part].points, [x, y] = other.at(middle);
    near(place[0], x, 25);
    near(place[1], y, 25);
  }
});

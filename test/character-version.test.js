import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createCanvas, Image, loadImage } from '@napi-rs/canvas';
import { initializeCanvas, writePsd } from 'ag-psd';
import { initialEdits, projectFile, readProject } from '../src/edit-state.js';
import { DICT, LANGS } from '../src/i18n.js';
import { wasBuiltIn } from '../src/replaced-art.js';
import { TextUrl, createWindow, openEditor } from './open-editor.js';

initializeCanvas(createCanvas);
globalThis.Image = Image;
const doc = JSON.parse(readFileSync('dist/mochi.model.json', 'utf8'));
const psd = (name) => {
  const dot = createCanvas(10, 10);
  dot.getContext('2d').fillRect(0, 0, 10, 10);
  const data = writePsd({ width: 1750, height: 2336, children: [{ name: 'nose', left: 865, top: 440, canvas: dot }] });
  return { target: { files: [{ name, arrayBuffer: async () => data }] } };
};

async function openLibrary() {
  const window = createWindow({}), { elements: e, downloads } = await openEditor({ window, localStorage: window.localStorage, URL: TextUrl });
  e.charGrid.replaceChildren = (...cards) => { e.charGrid.children = cards; };
  e.filesBtn.onclick();
  const body = (at) => e.charGrid.children[at].children[1].children,
    facts = (at) => {
      const words = body(at)[1].children[0].children.map(({ textContent }) => textContent);
      return Object.fromEntries(words.flatMap((word, i) => (i % 2 ? [] : [[word, words[i + 1]]])));
    };
  return { e, downloads, facts, actions: (at) => body(at)[2].children };
}

test('The button for the characters says just that in each language, and the name follows', async () => {
  assert.deepEqual(LANGS.map(({ id }) => DICT[id]['top.files']).sort(), ['Character', 'キャラ', '角色', '角色']);
  const { e } = await openLibrary();
  assert.equal(e.activeCharPill.textContent, '伏見アイコ(Aiko)');
  await e.psdFile.onchange(psd('Kitsune.psd'));
  assert.equal(e.activeCharPill.textContent, 'Kitsune', 'the name of the file');
});

test('Only the page with the characters tells their versions', async () => {
  const { e, facts, actions } = await openLibrary();
  assert.ok(Number.isInteger(doc.version) && doc.version > 1);
  assert.equal(facts(0)['モデルバージョン'], 'V' + doc.version);
  assert.equal(facts(0)['レイヤー数'], '74');

  await e.psdFile.onchange(psd('Kitsune.psd'));
  assert.deepEqual(facts(1), { 'モデルバージョン': 'V1', 'レイヤー数': '1', 'ファイル': 'Kitsune.psd', '容量': facts(1)['容量'] });
  // A PSD that takes the place of the last one makes the next version.
  actions(1)[3].onclick();
  await e.updateCharPsdFile.onchange(psd('Kitsune new.psd'));
  assert.equal(facts(1)['モデルバージョン'], 'V2', e.filesFeedback.textContent);
  assert.equal(facts(1)['ファイル'], 'Kitsune new.psd');
  assert.equal(facts(0)['モデルバージョン'], 'V' + doc.version);
  for (const id of ['activeCharPill', 'exportActiveName']) assert.equal(e[id].textContent, 'Kitsune');
});

test('A backup keeps the version', async () => {
  const { e, downloads, facts } = await openLibrary();
  e.backupProject.onclick();
  const backup = Object.assign(downloads.pop(), { name: 'Aiko.mochi.json' });
  await e.projectFile.onchange({ target: { files: [backup] } });
  assert.equal(facts(1)['モデルバージョン'], 'V' + doc.version, e.filesFeedback.textContent);

  const file = projectFile(doc, 'Aiko', initialEdits(doc), false, 3);
  assert.equal(readProject(doc, file).version, 3);
  // Backups from before there were versions, and damaged ones
  for (const version of [undefined, null, 0, -2, 1.5, '7', Infinity, 1e9])
    assert.equal(readProject(doc, { ...file, version }).version, 1, String(version));
});

test('The irises that Aiko had before are known as hers', async () => {
  const sheet = createCanvas(doc.w, doc.h).getContext('2d'), image = await loadImage('assets/mochi/source/Eye_Iris_LR.png');
  sheet.drawImage(image, (doc.w - image.width) / 2, 0);
  for (const [id, x, y, width, height] of [['irisR', 790, 395, 50, 48], ['irisL', 906, 393, 50, 47]]) {
    const before = createCanvas(width, height);
    before.getContext('2d').putImageData(sheet.getImageData(x, y, width, height), 0, 0);
    const url = 'data:image/png;base64,' + before.toBuffer('image/png').toString('base64');
    assert.ok(wasBuiltIn(id, url), id);
    assert.ok(!wasBuiltIn(id, doc.parts.find((part) => part.id === id).url), `${id}, the one that she has now`);
    // A copy of her from before gets the new ones, and keeps what is its own.
    const file = projectFile(doc, 'Copy', initialEdits(doc), true), own = doc.parts.find((part) => part.id === 'tail').url;
    const parts = file.parts.map((part) => {
      if (part.id === id) return { ...part, x, y, width, height, url };
      return part.id === 'nose' ? { ...part, url: own } : part;
    });
    assert.deepEqual(readProject(doc, { ...file, parts }).updates.map((part) => part.id), ['nose'], id);
  }
});

import test from 'node:test';
import assert from 'node:assert/strict';
import { createCanvas } from '@napi-rs/canvas';
import { initializeCanvas, readPsd, writePsd } from 'ag-psd';
import { TextUrl, createWindow, openEditor } from './open-editor.js';

initializeCanvas(createCanvas);
const square = (left, top, size) => {
  const canvas = createCanvas(size, size);
  canvas.getContext('2d').fillRect(0, 0, size, size);
  return { left, top, canvas };
};
const LAYERS = [
  { name: '輪郭', ...square(700, 300, 350) }, { name: '前髪', ...square(700, 250, 200) }, { name: 'Layer 7', ...square(720, 260, 60) },
  { name: '眉', ...square(760, 340, 40) },
];
const fileOf = (layers, name = 'Friend.psd') => {
  const data = writePsd({ width: 1750, height: 2336, children: layers });
  return { name, arrayBuffer: async () => data };
};
const until = async (isDone) => {
  for (let i = 0; i < 500 && !isDone(); i++) await new Promise((resolve) => setTimeout(resolve, 5));
  assert.ok(isDone(), 'it did not happen');
};

async function openPage(layers = LAYERS, globals = {}) {
  const editor = await openEditor({ ...globals, navigator: { languages: ['zh-TW'] } }), { elements: e } = editor;
  e.partsPage.hidden = true;
  const pick = async (input, list) => {
    const done = input.onchange({ target: { files: [fileOf(list)] } });
    await until(() => !e.partsPage.hidden);
    return done;
  };
  const rows = () => e.partsRows.children.map((row) => {
    const [, words, kind, side] = row.children, [name, how] = words.children;
    return { row, name: name.textContent, how: how.textContent, kind, side };
  });
  const row = (name) => rows().find((one) => one.name === name);
  const exported = async () => {
    await e.exportPsd.onclick();
    const { children } = readPsd(await editor.downloads.pop().arrayBuffer(), { skipLayerImageData: true, skipThumbnail: true });
    return children.map((layer) => layer.name.split(' · ')[0]);
  };
  const importing = pick(e.psdFile, layers);
  await until(() => !e.partsPage.hidden);
  return { ...editor, e, pick, rows, row, exported, importing };
}

test('A file of somebody else shows what was found before it is imported', async () => {
  const { e, rows, row, exported, importing } = await openPage();
  assert.deepEqual(rows().map(({ name }) => name), ['眉', 'Layer 7', '前髪', '輪郭']);
  assert.deepEqual(rows().filter((one) => !one.row.hidden).map(({ name, how }) => [name, how]), [['Layer 7', '依位置猜測']]);
  assert.equal(e.partsToCheck.textContent, '要檢查 1');
  assert.equal(row('Layer 7').kind.value, 'bangs');
  assert.equal(row('眉').side.value, 'R');
  assert.equal(row('輪郭').side.hidden, true);
  assert.match(e.partsLacking.textContent, /脖子/);
  e.partsAll.onclick();
  assert.ok(rows().every((one) => !one.row.hidden));
  e.partsTake.onclick();
  await importing;
  assert.equal(e.partsPage.hidden, true);
  assert.equal(e.partsRows.children.length, 0);
  assert.match(e.filesFeedback.textContent, /已匯入「Friend」/);
  assert.deepEqual(await exported(), ['face', 'browR', 'bangs']);
});

test('Somebody can change a part and its side, and nothing is imported after all if they stop', async () => {
  const { e, row, importing, exported, pick } = await openPage();
  const unsure = row('Layer 7');
  unsure.kind.value = 'white';
  unsure.kind.onchange();
  assert.deepEqual([unsure.side.value, unsure.side.hidden, row('Layer 7').how], ['R', false, '自己選的']);
  assert.equal(e.partsToCheck.textContent, '要檢查 0');
  // It stays where it was, so that nobody loses sight of it.
  assert.equal(unsure.row.hidden, false);
  unsure.side.value = 'L';
  unsure.side.onchange();
  const brow = row('眉');
  brow.kind.value = '';
  brow.kind.onchange();
  assert.equal(brow.row.dataset.state, 'unused');
  e.partsCancel.onclick();
  await importing;
  assert.equal(e.exportActiveName.textContent, '伏見アイコ(Aiko)');

  const again = pick(e.psdFile, LAYERS);
  await until(() => !e.partsPage.hidden);
  row('Layer 7').kind.value = 'white';
  row('Layer 7').kind.onchange();
  e.partsTake.onclick();
  await again;
  assert.deepEqual(await exported(), ['face', 'whiteR', 'browR', 'bangs']);
});

test('The next version of a file remembers what was chosen, and a part that nothing belongs to any longer goes away', async () => {
  const { e, row, importing, exported, pick } = await openPage();
  e.charGrid.replaceChildren = (...cards) => { e.charGrid.children = cards; };
  row('Layer 7').kind.value = 'flower';
  row('Layer 7').kind.onchange();
  e.partsTake.onclick();
  await importing;
  assert.deepEqual(await exported(), ['face', 'browR', 'bangs', 'flower']);
  e.filesBtn.onclick();
  await until(() => e.charGrid.children.length > 1);
  const update = () => {
    e.charGrid.children[1].children[1].children[2].children[3].onclick();
    return pick(e.updateCharPsdFile, LAYERS);
  };
  let done = update();
  await until(() => !e.partsPage.hidden);
  assert.deepEqual([row('Layer 7').kind.value, row('Layer 7').how], ['flower', '自己選的']);
  row('Layer 7').kind.value = 'bangs';
  row('Layer 7').kind.onchange();
  e.partsTake.onclick();
  await done;
  assert.deepEqual(await exported(), ['face', 'browR', 'bangs'], e.filesFeedback.textContent);
});

test('A layer is pointed out on the picture while somebody looks at its row', async () => {
  const { e, row, importing } = await openPage(), stage = e.partsStage, dotAt = (x, y) =>
    stage.getContext('2d').getImageData(Math.round(x * stage.width / 1750), Math.round(y * stage.height / 2336), 1, 1).data[3];
  assert.equal(dotAt(1000, 600), 255);
  row('眉').row.onpointerenter();
  assert.ok(dotAt(1000, 600) < 60 && dotAt(780, 360) === 255);
  e.partsRows.onpointerleave();
  assert.equal(dotAt(1000, 600), 255);
  e.partsClose.onclick();
  await importing;
});

test('Escape does not throw away what somebody has chosen before they have seen where it leads', async () => {
  const keys = {}, { e, row, importing, document } = await openPage(LAYERS, { window: createWindow(keys), URL: TextUrl });
  const escape = () => keys.keydown({ key: 'Escape', target: { tagName: 'BODY' }, preventDefault() {}, stopPropagation() {} });
  row('眉').kind.value = 'white';
  row('眉').kind.onchange();
  escape();
  assert.equal(e.partsPage.hidden, false);
  assert.equal(document.activeElement, e.partsCancel);
  escape();
  assert.equal(e.partsPage.hidden, true);
  await importing;
});

test('An imported character goes back to its own order of the layers', async () => {
  // Here the fringe lies behind the face.
  const [face, fringe, ...others] = LAYERS, { e, exported, importing } = await openPage([fringe, face, ...others]);
  e.partsTake.onclick();
  await importing;
  const before = await exported();
  assert.equal(e.resetLayerOrder.disabled, true);
  e.part.value = 'bangs';
  e.layerDown.onclick();
  assert.equal(e.resetLayerOrder.disabled, false);
  e.resetLayerOrder.onclick();
  assert.deepEqual(await exported(), before);
  assert.equal(e.resetLayerOrder.disabled, true);
});

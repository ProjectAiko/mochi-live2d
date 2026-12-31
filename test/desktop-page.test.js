import test from 'node:test';
import assert from 'node:assert/strict';
import { createCanvas, Image } from '@napi-rs/canvas';
import { initializeCanvas, writePsd } from 'ag-psd';
import { TextUrl, createWindow, openEditor } from './open-editor.js';

// The page inside the desktop program, which gives it `mochiDesktop` and questions that take a while.
initializeCanvas(createCanvas);
globalThis.Image = Image;
const PAGE = 'file:///Users/a/Library/Application%20Support/mochi/obs/index.html';
const settle = () => new Promise((resolve) => setImmediate(resolve));

async function openDesktop(desktop = {}) {
  const window = { ...createWindow({}), mochiDesktop: { page: PAGE, save: async () => true, ...desktop } };
  const editor = await openEditor({ window, localStorage: window.localStorage, URL: TextUrl }),
    { elements: e } = editor;
  e.charGrid.replaceChildren = (...cards) => { e.charGrid.children = cards; };
  return { ...editor, e, window };
}

test('The desktop program saves the files, and the page says so only if it did', async () => {
  const asked = [];
  let answer = async () => true;
  const { e, downloads } = await openDesktop({ save: (blob, name) => { asked.push(name); return answer(); } });

  e.save.onclick();
  await e.exportPsd.onclick();
  assert.deepEqual(asked, ['Mochi.settings.json', '伏見アイコ(Aiko).psd']);
  assert.equal(downloads.length, 0, 'the browser is not asked as well');
  assert.match(e.filesFeedback.textContent, /Aiko\)\.psd/);

  e.filesFeedback.textContent = e.status.textContent = '';
  answer = async () => false;
  await e.exportPsd.onclick();
  assert.equal(e.filesFeedback.textContent + e.status.textContent, '');

  answer = async () => { throw 'No space left on device'; };
  await e.exportPsd.onclick();
  assert.match(e.status.textContent, /保存失敗.*No space left on device/);
  assert.equal(e.filesFeedback.textContent, '');
});

test('A character stays as it is until the question has its answer', async () => {
  const { e, window } = await openDesktop();
  const dot = createCanvas(10, 10);
  dot.getContext('2d').fillRect(0, 0, 10, 10);
  const data = writePsd({ width: 1750, height: 2336, children: [{ name: 'nose', left: 865, top: 440, canvas: dot }] });
  await e.psdFile.onchange({ target: { files: [{ name: 'Test.psd', arrayBuffer: async () => data }] } });
  assert.equal(e.charGrid.children.length, 2);

  const answers = {};
  for (const kind of ['prompt', 'confirm']) window[kind] = () => new Promise((resolve) => (answers[kind] = resolve));
  const press = (word) => e.charGrid.children[1].children[1].children[2].children.find(({ textContent }) => textContent === word).onclick();
  const name = () => e.charGrid.children[1].children[1].children[0].textContent;

  let done = press('名前変更');
  answers.prompt(null);
  await done;
  assert.equal(name(), 'Test');
  done = press('名前変更');
  answers.prompt(' Kitsune ');
  await done;
  assert.equal(name(), 'Kitsune');

  done = press('削除');
  await settle();
  assert.equal(e.charGrid.children.length, 2);
  answers.confirm(false);
  await done;
  assert.equal(e.charGrid.children.length, 2);
  done = press('削除');
  answers.confirm(true);
  await done;
  assert.equal(e.charGrid.children.length, 1);
});

test('OBS gets the address of the copy that it can open', async () => {
  const { e } = await openDesktop();
  assert.equal(e.liveUrl.value, PAGE + '?mochi-output');
  const { elements } = await openEditor({ window: createWindow({}), URL: TextUrl });
  assert.equal(elements.liveUrl.value, 'https://example.com/mochi/?mochi-output');
});

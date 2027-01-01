import test from 'node:test';
import assert from 'node:assert/strict';
import { createCanvas, loadImage } from '@napi-rs/canvas';
import { all, answering, change, isSame, middleOf, openWith, ordering, painting, program, settle, textOf, until } from './ai-desktop.js';
import { pressLayer } from './open-editor.js';

const part = (file, id) => file.parts.find((item) => item.id === id);
const isGreen = async (picture) => { const [r, g, b] = await middleOf(picture); return g > 150 && r < 60 && b < 60; };
const keep = (pixels) => Uint8ClampedArray.from(pixels);

test('A layer that was drawn again makes a copy of the built-in character, which can have its first picture back', async () => {
  const { e, calls, project, show, open, say, answer, press, offers, leaveFor } = await openWith({ ask: ordering('skirt'), draw: painting() });
  await open();
  const original = await project();
  await say('a green skirt');
  assert.match(calls.ask[0].text, /"drawings" holds the layers/);
  const [{ text, pictures }] = calls.draw;
  assert.equal(pictures.length, 2);
  assert.match(text, /^Use the built-in image generation tool exactly once[^]+\ngreen\n/);
  const [shown] = all(answer(), 'ai-thumbs');
  assert.ok(shown.children.every(({ children: [{ src }] }) => src.startsWith('data:image/png')));
  const after = keep(show());
  await press(/変更前/);
  assert.equal(isSame(after, show()), false, 'the stage has it on trial');
  assert.deepEqual((await project()).parts, original.parts);

  await press(/適用/);
  await until(() => /アレンジ/.test(textOf(answer())));
  const copy = await project();
  assert.equal(copy.isAiko, true);
  assert.match(copy.name, /アレンジ$/);
  assert.ok(await isGreen(part(copy, 'skirt').url));
  assert.equal(part(copy, 'face').url, part(original, 'face').url, 'everything else is hers');
  assert.ok(!copy.parts.some(({ missing }) => missing));
  assert.equal(e.liveAiko.hidden, false, 'so are the rules for her pictures');
  assert.equal(offers(/最初の絵に戻す/), true, 'the conversation goes on with the copy');

  // A backup brings the same character back.
  e.projectFile.onchange({ target: { files: [{ name: 'x.mochi.json', text: async () => JSON.stringify(copy) }] } });
  await until(() => /アレンジ/.test(e.filesFeedback.textContent));
  const restored = await project();
  assert.deepEqual(restored.parts, copy.parts);
  assert.deepEqual(restored.settings.layers, copy.settings.layers);
  assert.equal(restored.isAiko, true);

  // Her own picture is still there for it.
  leaveFor('layer');
  e.part.value = 'skirt';
  e.part.onchange();
  assert.equal(e.layerRestore.hidden, false);
  await e.layerRestore.onclick();
  await settle();
  assert.equal(part(await project(), 'skirt').url, part(original, 'skirt').url);
  assert.equal(e.layerRestore.hidden, true);
});

test('"A little darker" starts from the picture that is on trial, and both are taken together', async () => {
  const colors = ['#00c800', '#006400'];
  const { calls, project, open, say, answer, press } = await openWith({ ask: ordering('skirt'), draw: (order) => painting(colors.shift())(order) });
  await open();
  await say('a green skirt');
  await say('a little darker');
  assert.ok(await isGreen(calls.draw[1].pictures[0]), 'the painter gets the green one');
  assert.match(calls.ask[1].text, /\(Drawn again: skirt, "green"\)/);
  await press(/適用/);
  await until(() => /アレンジ/.test(textOf(answer())));
  const [r, g] = await middleOf(part(await project(), 'skirt').url);
  assert.ok(g < 130 && g > 80 && r < 60, String([r, g]));
  assert.match(textOf(answer(0)), /適用しました/);
});

test('The first picture comes back from the conversation, for both sides at once', async () => {
  const { calls, project, open, say, answer, press, offers } = await openWith({ ask: ordering('irisR', 'irisL'), draw: painting() });
  await open();
  const original = await project();
  for (let time = 1; time <= 2; time++) {
    await say('green eyes');
    assert.equal(calls.draw.length, time, 'both on one sheet, so that they look alike');
    await press(/適用/);
    await until(() => /アレンジ|保存しました/.test(textOf(answer())));
  }
  const copy = await project();
  for (const id of ['irisR', 'irisL']) assert.ok(await isGreen(part(copy, id).url), id);
  await press(/最初の絵に戻す/);
  await until(() => /最初の絵に戻しました/.test(textOf(answer())));
  assert.deepEqual((await project()).parts, original.parts);
  assert.equal(offers(/最初の絵に戻す/), false);
});

test('What was drawn for the pictures from before is gone once a file has brought others', async () => {
  let finish = null, isSlow = false;
  const draw = (order) => (isSlow ? new Promise((resolve) => (finish = () => resolve(painting()(order)))) : painting()(order));
  const { e, calls, files, project, open, say, answer, press, offers, leaveFor } = await openWith({ ask: ordering('skirt'), draw });
  await open();
  await say('green');
  await press(/適用/);
  await until(() => /アレンジ/.test(textOf(answer())));
  leaveFor('layer');
  e.part.value = 'tail';
  e.part.onchange();
  pressLayer(e, 'eye');
  await e.exportPsd.onclick();
  const psd = Object.assign(files.at(-1)[1], { name: 'edited.psd' }), before = await project();
  const update = () => {
    e.charGrid.children[1].children[1].children[2].children[3].onclick();
    return e.updateCharPsdFile.onchange({ target: { files: [psd], value: '' } });
  };
  await open();
  await say('once more');
  assert.equal(offers(/適用/), true);
  await update();
  assert.match(e.filesFeedback.textContent, /アレンジ/);
  await open();
  assert.match(textOf(answer()), /この提案は使えなくなりました/, 'it was waiting for the user');
  assert.equal(offers(/適用/), false);
  assert.equal((await project()).settings.layers.tail?.visible, before.settings.layers.tail.visible, 'a hidden layer of hers stays hidden');

  isSlow = true;
  await say('and again', () => !!finish);
  await update();
  assert.deepEqual(calls.stop, [calls.draw.at(-1).number]);
  finish();
  await settle();
  await open();
  assert.match(textOf(answer()), /停止しました/, 'it was still on its way');
  assert.equal(offers(/適用/), false);
});

test('A picture that cannot be used changes nothing', async () => {
  // A sheet of the same shape with one colour all over it.
  const plain = (color, stretch = 1) => async ({ pictures: [sheet] }) => {
    const { width, height } = await loadImage(Buffer.from(sheet, 'base64')), canvas = createCanvas(width * stretch, height), c = canvas.getContext('2d');
    c.fillStyle = color;
    c.fillRect(0, 0, canvas.width, canvas.height);
    return canvas.toBuffer('image/png').toString('base64');
  };
  let next;
  const { open, say, answer, offers } = await openWith({ ask: ordering('skirt'), draw: (order) => next(order) });
  await open();
  for (const [draw, words] of [
    [plain('transparent'), /何も描かれていません/],
    [plain('#fff'), /背景まで/],
    [plain('#fff', 2), /縦横の比率/],
    [() => { throw { kind: 'no-picture', detail: 'limit' }; }, /Codex から絵が届きませんでした。limit/],
  ]) {
    next = draw;
    await say('x');
    assert.match(textOf(answer()), words);
    assert.equal(offers(/適用/), false);
    assert.equal(offers(/もう一度/), true);
  }
});

test('Several layers are drawn one after the other, and stopping keeps the ones that are there', async () => {
  let finish = null;
  const draw = (order) => (finish === null ? (finish = false, painting()(order)) : new Promise((resolve) => (finish = resolve)));
  const ask = answering([change('layer.bangs.x', 30)], [], 'Both.', [{ layer: 'skirt', wish: 'green' }, { layer: 'tail', wish: 'green' }]);
  const { e, calls, project, open, say, answer, press } = await openWith({ ask, draw });
  await open();
  await say('green', () => typeof finish === 'function');
  const states = () => all(answer(), 'ai-steps')[0].children.map(({ dataset }) => dataset.state);
  assert.deepEqual(states(), ['done', 'done', 'now']);
  assert.equal(all(answer(), 'ai-proposal').length, 0, 'nothing to take as long as something is on its way');
  e.aiSend.onclick();
  assert.deepEqual(calls.stop, [calls.draw[1].number]);
  assert.match(textOf(answer()), /停止しました/);
  await press(/適用/);
  await until(() => /アレンジ/.test(textOf(answer())));
  const copy = await project();
  assert.ok(await isGreen(part(copy, 'skirt').url));
  assert.equal(copy.settings.layers.bangs.x, 30);
  assert.ok(!(await isGreen(part(copy, 'tail').url)));
});

test('Every character has a conversation of its own', async () => {
  const { e, open, say, answer, press } = await openWith({ ask: ordering('skirt'), draw: painting() });
  await open();
  await say('a green skirt');
  await press(/適用/);
  await until(() => /アレンジ/.test(textOf(answer())));
  const choose = async (at) => { e.charGrid.children[at].children[1].children[2].children[0].onclick(); await settle(); await open(); };
  await choose(0);
  assert.equal(e.aiTurns.children.length, 0);
  await say('another one');
  await choose(1);
  // Her pictures take a while to load on a busy computer.
  await until(() => /a green skirt/.test(textOf(e.aiTurns.children[0])));
  assert.doesNotMatch(textOf(e.aiTurns), /another one/);
});

test('Without a program that draws nothing is drawn, and the one that answers knows that', async () => {
  const signedOut = program('codex', 'Codex', { state: 'signed-out', draws: true });
  const { e, calls, open, say, answer, offers } = await openWith({ programs: [program('claude', 'Claude Code'), signedOut], ask: ordering('skirt') });
  await open();
  assert.deepEqual(e.aiPainter.children.map(({ textContent }) => textContent), ['Codex · サインインが必要です']);
  await say('a green skirt');
  assert.match(calls.ask[0].text, /"drawings" stays empty/);
  assert.equal(calls.draw.length, 0);
  assert.match(textOf(answer()), /Drawing it\./);
  assert.equal(offers(/適用/), false);
});

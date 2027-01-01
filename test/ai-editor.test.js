import test from 'node:test';
import assert from 'node:assert/strict';
import { loadImage } from '@napi-rs/canvas';
import { all, answering, change, isSame, openWith, program, settle, textOf } from './ai-desktop.js';
import { pressLayer } from './open-editor.js';

const keep = (pixels) => Uint8ClampedArray.from(pixels);

test('The programs are asked about themselves once somebody opens the panel', async () => {
  const { e, calls, open, leaveFor } = await openWith();
  assert.equal(calls.programs, 0);
  leaveFor('face');
  await open();
  assert.equal(calls.programs, 1);
  assert.equal(e.aiStateText.textContent, 'Claude Code · Model 1');
  assert.equal(e.aiState.dataset.state, 'ready');
  assert.equal(e.aiSetup.children.length, 0);
  assert.notEqual(e.aiWho.open, true);
  assert.equal(e.aiBlank.hidden, false);
  assert.equal(e.aiKeys.hidden, true, 'the programs have their own sign-in');
  assert.match(e.aiMoreCost.textContent, /API キーは不要/);
  e.aiClose.onclick();
  assert.deepEqual([e.ai.hidden, e.face.hidden], [true, false], 'what was open before is open again');
  await open();
  assert.equal(calls.programs, 1);
});

test('Whoever has to sign in or install something is told how', async () => {
  const { e, calls, open } = await openWith({ programs: [program('claude', 'Claude Code', { state: 'signed-out', models: [] }), program('codex', 'Codex', { state: 'missing', draws: true, models: [] })] });
  await open();
  assert.equal(e.aiWho.open, true);
  assert.match(e.aiStateText.textContent, /Claude Code · サインインが必要です/);
  assert.equal(e.aiSetup.children.length, 2);
  assert.equal(e.aiSetup.children[1].children[1].textContent, 'install codex');
  await e.aiSetup.children[0].children[1].onclick();
  assert.deepEqual(calls.signIn, ['claude']);
  e.aiWish.value = 'x';
  e.aiWish.oninput();
  assert.equal(e.aiSend.disabled, true);
  e.aiSend.onclick();
  assert.equal(calls.ask.length, 0);
  assert.equal(e.aiWish.value, 'x', 'what was written is not lost');
});

test('Without any program there is nobody to ask', async () => {
  const { e, open } = await openWith({ programs: [program('codex', 'Codex', { state: 'missing', draws: true, models: [] })] });
  await open();
  assert.match(e.aiStateText.textContent, /使える AI がありません/);
  assert.equal(e.aiSetup.children.length, 1);
});

test('A proposal shows on the stage, and the character gets it only with the button', async () => {
  const { e, calls, settings, show, open, say, answer, press, offers } = await openWith({ ask: answering([change('layer.bangs.y', 90), change('physics.bangs.gain', 9), change('nonsense', 1)]) });
  await open();
  const before = await settings();
  await say('lower bangs');
  assert.equal(calls.ask.length, 1);
  const [{ program: asked, model, text, schema, picture }] = calls.ask;
  assert.deepEqual([asked, model, schema.type], ['claude', 'm1', 'object']);
  assert.match(text, /lower bangs$/);
  const seen = await loadImage(Buffer.from(picture, 'base64'));
  assert.deepEqual([seen.width, seen.height], [875, 1168]);

  assert.equal(e.aiWish.value, '');
  assert.equal(e.aiBlank.hidden, true);
  assert.match(textOf(e.aiTurns.children[0]), /lower bangs/);
  const words = textOf(answer());
  assert.match(words, /Claude Code · Model 1\nHere you are\./);
  assert.match(words, /垂直移動 0 → 90 · 振幅 [\d.]+ → 2/);
  assert.match(words, /使えない項目が 1 件/);
  assert.equal(all(answer(), 'ai-changes')[0].children.length, 1, 'a line for everything about the bangs');
  assert.deepEqual(await settings(), before, 'a file has nothing of it');

  const after = keep(show());
  await press(/変更前/);
  assert.equal(isSame(after, show()), false);
  await press(/変更後/);
  await press(/適用/);
  const taken = await settings();
  assert.equal(taken.layers.bangs.y, 90);
  assert.equal(taken.groups.bangs[0], 2);
  assert.match(textOf(answer()), /適用しました。/);
  assert.equal(offers(/適用/), false);
  e.editUndo.onclick();
  assert.deepEqual(await settings(), before);
});

test('The stage has nothing of a proposal while another tab is open, and another change does not get lost', async () => {
  const { e, settings, show, open, say, press, leaveFor } = await openWith({ ask: answering([change('layer.bangs.x', 120)]) });
  await open();
  await say('bangs');
  const on = keep(show());
  leaveFor('layer');
  assert.equal(isSame(on, show()), false);
  e.part.value = 'skirt';
  e.part.onchange();
  pressLayer(e, 'lock');
  await open();
  await press(/適用/);
  const { layers } = await settings();
  assert.equal(layers.skirt.locked, true);
  assert.equal(layers.bangs.x, 120);
});

test('"A little more" goes on from what is on trial, and each step can be left alone', async () => {
  const { calls, settings, open, say, answer, press, offers } = await openWith({ ask: answering([change('set.eyeR.scale', 1.1), change('set.eyeL.scale', 1.1)], [], 'Larger eyes.') });
  await open();
  const before = await settings();
  await say('larger eyes');
  assert.match(textOf(answer()), /拡大縮小 ×1\.1/);
  await say('a little more');
  assert.match(calls.ask[1].text, /User: larger eyes\nYou: Larger eyes\.\n\(The user sees this on the character/);
  assert.match(calls.ask[1].text, /^irisR: .+scale 1\.1/m, 'the AI sees what the user sees');
  assert.match(textOf(answer(0)), /まだ適用していません/);
  assert.equal(offers(/適用/, 0), false);

  await say('even more');
  await press(/やめる/);
  assert.match(textOf(answer()), /やめました/);
  assert.equal(offers(/適用/, 1), true, 'the step before is the latest again');
  await press(/適用/, 1);
  const { layers } = await settings();
  assert.equal(layers.irisR.scale, 1.21);
  for (const at of [0, 1]) assert.match(textOf(answer(at)), /適用しました/);
  await say('thanks');
  assert.match(calls.ask[3].text, /User: a little more\nYou: Larger eyes\.\n\(The user took this/);
  assert.match(calls.ask[3].text, /User: even more\nYou: Larger eyes\.\n\(The user did not take/);
  assert.notDeepEqual(await settings(), before);
});

test('A new face is on the character before it is among the others', async () => {
  const faces = [['Smirk', 'mouthForm'], ['Wink', 'winkR']].map(([name, control]) => ({ name, values: [{ control, value: 1 }, { control: 'blink', value: 1 }] }));
  const { settings, show, open, say, answer, press } = await openWith({ ask: answering([], faces) });
  await open();
  await say('a smirk and a wink');
  assert.match(textOf(answer()), /表情「Smirk」を追加/);
  const first = keep(show());
  await press(/Wink/);
  const second = keep(show());
  assert.equal(isSame(first, second), false, 'one at a time');
  await press(/変更前/);
  assert.equal(isSame(second, show()), false);
  await press(/適用/);
  assert.deepEqual((await settings()).expressions.map(({ name }) => name), ['Smirk', 'Wink']);
});

test('The next wish about a new face changes that one', async () => {
  const smirk = (value) => answering([], [{ name: 'Smirk', values: [{ control: 'mouthForm', value }] }]), answers = [smirk(0.5), smirk(0.9)];
  const { calls, settings, open, say, answer, press } = await openWith({ ask: () => answers.shift()() });
  await open();
  await say('a smirk');
  await say('a little more');
  assert.match(calls.ask[1].text, /"Smirk": mouthForm 0\.5/);
  assert.match(textOf(answer()), /表情「Smirk」を変更/);
  await press(/適用/);
  assert.deepEqual((await settings()).expressions.map(({ name, values }) => [name, values]), [['Smirk', { mouthForm: 0.9 }]]);
});

test('Problems have words, and the same wish can be sent once more', async () => {
  let respond;
  const { e, calls, open, say, answer, press, offers } = await openWith({ ask: () => respond() });
  await open();
  for (const [reply, words, isAgain] of [
    [() => { throw { kind: 'no-answer', detail: 'usage limit reached' }; }, /Claude Code が答えませんでした。usage limit reached/, true],
    [() => 'I am sorry.', /読み取れませんでした/, true],
    [answering([], [], 'I cannot do that.'), /I cannot do that\./, false],
    [answering([], [], ''), /変えるものはありませんでした/, false],
  ]) {
    respond = reply;
    await say('x');
    assert.match(textOf(answer()), words);
    assert.equal(offers(/適用/), false);
    assert.equal(offers(/もう一度/), isAgain);
  }
  respond = answering([change('layer.bangs.x', 3)]);
  await press(/もう一度/, 0);
  assert.equal(e.aiTurns.children.length, 10);
  assert.match(calls.ask.at(-1).text, /\nx$/);
  assert.equal(offers(/適用/), true);
});

test('A question that was stopped has no answer', async () => {
  let finish;
  const { e, calls, settings, open, say, answer, offers } = await openWith({ ask: () => new Promise((resolve) => (finish = resolve)) });
  await open();
  const before = await settings();
  await say('x', () => !!finish);
  assert.equal(e.aiSend.textContent, '■');
  assert.match(textOf(answer()), /考えています/);
  e.aiSend.onclick();
  assert.deepEqual(calls.stop, [calls.ask.at(-1).number]);
  finish(answering([change('layer.bangs.x', 3)])());
  await settle();
  assert.match(textOf(answer()), /停止しました/);
  assert.equal(offers(/適用/), false);
  assert.equal(e.aiSend.textContent, '↑');
  assert.deepEqual(await settings(), before);
});

test('A wish can be about a layer that somebody has pointed at', async () => {
  const { e, document: page, calls, open, say, leaveFor } = await openWith({ ask: answering([]) });
  leaveFor('layer');
  e.part.value = 'skirt';
  e.part.onchange();
  assert.equal(e.layerArt.hidden, false);
  e.layerDraw.onclick();
  await settle();
  assert.equal(e.ai.hidden, false);
  assert.equal(e.aiAbout.hidden, false);
  assert.equal(page.activeElement, e.aiWish);
  const name = e.aiAboutName.textContent;
  assert.match(e.aiWish.placeholder, new RegExp(name));
  await say('make it longer');
  assert.match(calls.ask[0].text, /The user has pointed at this layer.+: skirt\n/);
  assert.equal(textOf(e.aiTurns.children[0]), `${name}\nmake it longer`);
  assert.equal(e.aiAbout.hidden, true, 'the next one is about everything again');
  await say('and softer');
  assert.doesNotMatch(calls.ask[1].text, /has pointed at/);

  leaveFor('layer');
  e.layerDraw.onclick();
  e.aiAboutClear.onclick();
  assert.equal(e.aiAbout.hidden, true);
});

test('Enter sends, unless it makes a new line or ends a word that is being composed', async () => {
  const { e, calls, open } = await openWith({ ask: answering([]) });
  await open();
  const press = (more) => {
    let isPrevented = false;
    e.aiWish.onkeydown({ key: 'Enter', preventDefault: () => (isPrevented = true), ...more });
    return isPrevented;
  };
  e.aiWish.value = ' hair ';
  e.aiWish.oninput();
  for (const more of [{ shiftKey: true }, { isComposing: true }, { keyCode: 229 }, { key: 'a' }]) assert.equal(press(more), false);
  assert.equal(calls.ask.length, 0);
  assert.equal(press(), true);
  await settle();
  assert.match(calls.ask[0].text, /\nhair$/);
  press();
  await settle();
  assert.equal(calls.ask.length, 1, 'an empty wish is none');
});

test('A new conversation knows nothing of the one before', async () => {
  const { e, calls, settings, open, say } = await openWith({ ask: answering([change('layer.bangs.x', 30)]) });
  await open();
  assert.equal(e.aiClear.hidden, true);
  e.aiIdeas.children[0].onclick();
  const idea = e.aiWish.value;
  assert.ok(idea);
  const before = await settings();
  await say('first');
  assert.equal(e.aiClear.hidden, false);
  e.aiClear.onclick();
  assert.equal(e.aiTurns.children.length, 0);
  assert.equal(e.aiBlank.hidden, false);
  assert.deepEqual(await settings(), before);
  await say('second');
  assert.doesNotMatch(calls.ask[1].text, /first|What was said before/);
});

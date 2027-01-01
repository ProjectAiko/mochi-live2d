import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createChat } from '../src/ai-chat.js';
import { initialEdits } from '../src/edit-state.js';

const doc = JSON.parse(readFileSync('dist/mochi.model.json', 'utf8'));
const settle = async () => { for (let i = 0; i < 10; i++) await new Promise((resolve) => setImmediate(resolve)); };
const later = () => { let resolve; return { promise: new Promise((done) => (resolve = done)), resolve: (value) => resolve(value) }; };
const moving = (x) => JSON.stringify({ reply: 'Moved.', changes: [{ field: 'layer.bangs.x', value: x }], faces: [], drawings: [] });

// A conversation without a page around it. `ask` is the AI, and `restorePictures` takes as long as a test wants.
function begin({ ask, restorePictures = async () => null } = {}) {
  const page = { character: 'a', state: initialEdits(doc), isHeld: false, asked: [], stopped: 0 };
  const chat = createChat({
    source: { ask: async (question) => { page.asked.push(question.text); return ask(question); }, stop: async () => { page.stopped++; }, howToDraw: 'somebody draws' },
    browser: { setInterval: () => 1, clearInterval() {}, performance },
    programs: { asked: { id: 'p', name: 'Program', sees: false, model: null }, painter: null, isReady: (program) => !!program },
    editor: {
      character: () => page.character, lang: () => 'en', look: () => ({ model: doc, state: page.state, textures: {} }),
      isHeld: () => page.isHeld, restorePictures,
      take(next) { page.state = next; return true; },
    },
    makeCanvas: () => assert.fail('nothing is drawn here'), onChange() {}, onTick() {},
  });
  const say = async (wish) => { chat.send({ wish, about: [] }); await settle(); };
  return { chat, page, say, outcomes: () => chat.view.turns.map(({ outcome }) => outcome) };
}

test('Whoever chooses another character while something is saved does not take the conversation along', async () => {
  const saving = later(), { chat, page, say } = begin({ ask: () => moving(5), restorePictures: () => saving.promise });
  await say('to the right');
  const restored = chat.restore(['skirt']);
  page.character = 'b';
  assert.equal(chat.follow(), true);
  assert.deepEqual([chat.view.turns, chat.proposal], [[], null]);
  saving.resolve(null);
  assert.deepEqual(await restored, { isRestored: false, problem: null });
  chat.take();
  await settle();
  assert.equal(page.state.layers.bangs, undefined);
  page.character = 'a';
  chat.follow();
  assert.deepEqual(chat.view.turns.map(({ wish, outcome }) => [wish, outcome]), [['to the right', 'gone']]);
});

test('What the next answer builds on can neither be taken nor left until it is there', async () => {
  const answers = [Promise.resolve(moving(5)), later()], { chat, page, say, outcomes } = begin({ ask: () => { const next = answers.shift(); return next.promise ?? next; } });
  const [, second] = answers;
  await say('to the right');
  assert.equal(chat.view.isLocked, false);
  await say('further');
  assert.equal(chat.view.isLocked, true);
  chat.leave();
  chat.take();
  await settle();
  assert.deepEqual(outcomes(), ['pending', null]);
  second.resolve(moving(9));
  await settle();
  assert.deepEqual([outcomes(), chat.view.isLocked], [['pending', 'pending'], false]);
  await chat.take();
  assert.deepEqual([outcomes(), page.state.layers.bangs.x], [['taken', 'taken'], 9]);
});

test('A picture does not come back while the AI is at work, and the AI goes on', async () => {
  const answer = later(), { chat, page, say, outcomes } = begin({ ask: () => answer.promise, restorePictures: () => assert.fail('not now') });
  await say('to the right');
  assert.equal((await chat.restore(['skirt'])).isRestored, false);
  assert.equal(page.stopped, 0);
  answer.resolve(moving(5));
  await settle();
  assert.deepEqual(outcomes(), ['pending']);
});

test('Nothing is taken while somebody still holds a layer', async () => {
  const { chat, page, say, outcomes } = begin({ ask: () => moving(5) });
  await say('to the right');
  page.isHeld = true;
  await chat.take();
  assert.deepEqual(outcomes(), ['pending']);
  page.isHeld = false;
  await chat.take();
  assert.deepEqual(outcomes(), ['taken']);
});

test('A long conversation forgets what is settled first, and never what is still on trial', async () => {
  let x = 0;
  const { chat, say, outcomes } = begin({ ask: () => moving(++x) });
  await say('first');
  await say('second');
  chat.leave();
  for (let i = 0; i < 40; i++) await say('more ' + i);
  assert.equal(outcomes().length, 41);
  assert.equal(chat.view.turns[0].wish, 'first');
  assert.ok(outcomes().every((outcome) => outcome === 'pending'));
  await chat.take();
  await say('once more');
  assert.equal(outcomes().length, 40);
});

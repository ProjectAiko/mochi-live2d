import test from 'node:test';
import assert from 'node:assert/strict';
import { createConnection } from '../src/chat-connection.js';
import { readAddress } from '../src/chat-services.js';
import { createChatSettings } from '../src/chat-settings.js';
import { completion, createNetwork, json } from './chat-stream.js';

// The AI of the settings, with a network that a test answers for.
function openConnection(answer, choice = {}, { key, address = 'http://localhost:11434/v1' } = {}) {
  const saved = {},
    settings = createChatSettings({
      getItem: (name) => saved[name] ?? null, setItem: (name, text) => (saved[name] = text), removeItem: (name) => delete saved[name],
    }),
    network = createNetwork(answer),
    place = { address };
  let changes = 0;
  settings.change({ service: 'own', ...choice });
  if (key) settings.setKey(settings.now.service, key);
  const connection = createConnection({
    settings, browser: network, address: () => readAddress(place.address), onChange: () => changes++,
  });
  return {
    connection, settings, place, requests: network.requests,
    paths: () => network.requests.map(({ url }) => new URL(url).pathname),
    ask: (more) => connection.ask({ system: 'You are Aiko.', messages: [{ role: 'user', text: '你好' }], onText() {}, ...more }),
    get changes() {
      return changes;
    },
  };
}
const list = (...ids) => json({ data: ids.map((id, i) => ({ id, created: 100 - i })) });
const idsOf = (models) => models.map(({ id }) => id);
const isList = ({ url }) => url.endsWith('/models');

test('The usual model of a service answers without a look at what else there is', async () => {
  const { connection, ask, paths, requests } = openConnection(() => completion(['好。']), { service: 'openai' }, { key: 'sk-1' });
  assert.deepEqual([connection.model.id, idsOf(connection.menu)], ['chat-latest', ['chat-latest']]);
  assert.equal(await ask(), 'done');
  assert.deepEqual(paths(), ['/v1/chat/completions']);
  assert.equal(requests[0].body.model, 'chat-latest');
});

test('The menu has the usual model, everything that the service offers and what was chosen before', async () => {
  const answer = () => list('gpt-6', 'chat-latest', 'tts-9'),
    { connection, settings } = openConnection(answer, { service: 'openai', models: { openai: 'my-own' } }, { key: 'sk-1' });
  assert.deepEqual([connection.count, connection.isChecking], [null, false]);
  const checked = connection.check();
  assert.equal(connection.isChecking, true);
  await checked;
  assert.deepEqual(idsOf(connection.menu), ['chat-latest', 'gpt-6', 'my-own']);
  assert.deepEqual([connection.count, connection.isChecking, connection.model.id], [3, false, 'my-own']);
  settings.change({ models: { openai: 'gpt-6' } });
  assert.equal(connection.model.id, 'gpt-6');
});

test('A service without a key is not asked at all', async () => {
  const { connection, ask, requests } = openConnection(() => list(), { service: 'claude' });
  await connection.check();
  assert.equal(connection.problem.reason, 'no-key');
  await assert.rejects(ask(), { reason: 'no-key' });
  assert.equal(requests.length, 0);
});

test('A program at home answers with its first model, and is only asked for it once', async () => {
  const answer = (request) => (isList(request) ? list('qwen', 'llama') : completion(['好。'])),
    { connection, ask, paths, requests } = openConnection(answer);
  assert.equal(connection.model, null);
  const checked = connection.check();
  assert.equal(await ask(), 'done');
  await checked;
  assert.deepEqual(paths(), ['/v1/models', '/v1/chat/completions']);
  assert.equal(requests[1].body.model, 'qwen');
  assert.equal(requests[1].headers.authorization, undefined);
});

test('A model that is gone from the own computer is replaced', async () => {
  const { connection } = openConnection(() => list('qwen'), { models: { own: 'llama' } });
  assert.equal(connection.model.id, 'llama', 'nobody knows better yet');
  await connection.check();
  assert.deepEqual([connection.model.id, idsOf(connection.menu)], ['qwen', ['qwen']]);
});

test('A program without a model says so, and is asked again for the next question', async () => {
  const offered = [],
    { connection, ask } = openConnection((request) => (isList(request) ? list(...offered) : completion(['好。'])));
  await connection.check();
  assert.deepEqual([connection.count, connection.problem], [0, null]);
  await assert.rejects(ask(), { reason: 'no-models' });
  offered.push('qwen');
  assert.equal(await ask(), 'done');
});

test('Only the last choice counts while an earlier one is still being checked', async () => {
  const waiting = [],
    { connection, settings, requests } = openConnection(
      () => new Promise((resolve) => waiting.push(resolve)), { service: 'openai' }, { key: 'sk-old' },
    ),
    first = connection.check();
  settings.setKey('openai', 'sk-new');
  const second = connection.check();
  assert.equal(requests[0].options.signal.aborted, true);
  waiting[0](json({ error: { message: 'no' } }, 401));
  await new Promise((resolve) => setImmediate(resolve));
  assert.deepEqual([connection.isChecking, connection.problem], [true, null]);
  waiting[1](list('gpt-6'));
  await Promise.all([first, second]);
  assert.deepEqual([connection.problem, connection.count], [null, 2]);
  assert.equal(requests[1].headers.authorization, 'Bearer sk-new');
});

test('A question waits for the program that was chosen last', async () => {
  const waiting = [],
    { connection, ask, requests } = openConnection((request) =>
      isList(request) ? new Promise((resolve) => waiting.push(resolve)) : completion(['好。']));
  connection.check();
  const asked = ask();
  connection.check();
  waiting[0](list('old'));
  waiting[1](list('new'));
  assert.equal(await asked, 'done');
  assert.equal(requests.at(-1).body.model, 'new');
});

test('A question that waits goes to the service that is chosen by then', async () => {
  const waiting = [],
    answer = ({ url }) => (url.startsWith('http://localhost') ? new Promise((resolve) => waiting.push(resolve)) : completion(['好。'])),
    { connection, settings, ask, requests } = openConnection(answer);
  connection.check();
  const asked = ask();
  settings.setKey('openai', 'sk-1');
  settings.change({ service: 'openai' });
  connection.reset();
  waiting[0](list('qwen'));
  assert.equal(await asked, 'done');
  assert.deepEqual([requests.length, requests[1].url], [2, 'https://api.openai.com/v1/chat/completions']);
  assert.equal(requests[1].body.model, 'chat-latest');
});

test('Whoever was asked last is known, even if somebody else is chosen by then', async () => {
  let fail;
  const { connection, settings, ask } = openConnection(
    () => new Promise((resolve) => (fail = () => resolve(json({}, 401)))), { service: 'openai' }, { key: 'sk-1' },
  );
  const asked = ask();
  settings.change({ service: 'claude' });
  await new Promise((resolve) => setImmediate(resolve));
  fail();
  await assert.rejects(asked, { reason: 'bad-key' });
  assert.deepEqual([connection.asked.service, connection.asked.model], ['openai', 'chat-latest']);
  assert.equal(connection.chosen.service, 'claude');
});

test('What is known about a service is forgotten with it', async () => {
  const { connection, settings } = openConnection(() => list('qwen'));
  await connection.check();
  settings.change({ service: 'gemini' });
  connection.reset();
  assert.deepEqual([connection.count, idsOf(connection.menu)], [null, ['gemini-flash-latest']]);
  // A check that nobody waits for any more ends quietly.
  const checked = connection.check();
  connection.reset();
  await checked;
  assert.deepEqual([connection.isChecking, connection.problem], [false, null]);
});

test('An address that is none is a problem of its own', async () => {
  const { connection, ask, place, requests } = openConnection(() => list('qwen'));
  place.address = 'my computer';
  await connection.check();
  assert.equal(connection.problem.reason, 'bad-address');
  await assert.rejects(ask(), { reason: 'bad-address' });
  assert.equal(requests.length, 0);
});

test('An answer shows that a service is there again', async () => {
  let isThere = false;
  const { connection, ask } = openConnection((request) => {
    if (!isThere) throw new TypeError('Failed to fetch');
    return isList(request) ? list('qwen', 'llama') : completion(['好。']);
  }, { models: { own: 'llama' } });
  await connection.check();
  assert.equal(connection.problem.reason, 'offline');
  await assert.rejects(ask(), { reason: 'offline' });
  isThere = true;
  assert.equal(await ask(), 'done');
  await new Promise((resolve) => setImmediate(resolve));
  await new Promise((resolve) => setImmediate(resolve));
  assert.deepEqual([connection.problem, connection.count], [null, 2]);
});

test('The page hears of everything that changes', async () => {
  const page = openConnection(() => list('qwen'));
  const checked = page.connection.check();
  assert.equal(page.changes, 1);
  await checked;
  assert.equal(page.changes, 2);
});

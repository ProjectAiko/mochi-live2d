import test from 'node:test';
import assert from 'node:assert/strict';
import { createJapaneseMaker } from '../src/japanese-maker.js';
import { createVoiceWorkers } from './fake-chibi.js';

const ways = { voice: 'mio', speed: 1.2 };

// A maker whose time only goes on when a test says so.
function openMaker(heard = {}, look = () => 0, page = {}) {
  const browser = createVoiceWorkers(heard),
    timers = new Map(),
    states = [];
  let now = 0,
    ids = 0;
  const clock = {
    setTimeout: (act, ms) => (timers.set(++ids, { act, at: now + ms / 1000 }), ids),
    clearTimeout: (id) => void timers.delete(id),
  };
  const maker = createJapaneseMaker(
    { onChange: () => states.push([maker.state, maker.progress, look(maker)]) },
    { program: () => 'the program', browser: { ...browser.globals, ...clock, ...page } },
  );
  return {
    ...browser, maker, states, heard,
    pass(seconds) {
      now += seconds;
      for (const [id, { act, at }] of [...timers]) if (at <= now && timers.delete(id)) act();
    },
  };
}

test('The voice is only downloaded when somebody wants to hear it, and tells how far it is', async () => {
  const { maker, workers, states, settle } = openMaker();
  assert.deepEqual([maker.state, workers.length], ['off', 0]);
  maker.start();
  maker.start();
  assert.deepEqual([maker.state, workers.length, workers[0].program], ['loading', 1, 'the program']);
  await settle();
  assert.equal(maker.state, 'ready');
  const shares = states.map(([, progress]) => progress);
  assert.deepEqual(shares, [...shares].sort((a, b) => a - b), 'it never goes back');
  assert.deepEqual([shares[0], shares.at(-1)], [0, 1]);
});

test('A line comes back as a sound with all of its phones', async () => {
  const { maker, heard, settle } = openMaker();
  const { made } = maker.make('はい', ways);
  await settle();
  const { samples, rate, phones, frameMs } = await made;
  assert.deepEqual(heard.lines, [{ text: 'はい', ...ways }]);
  assert.deepEqual([samples.length, rate, frameMs], [3200, 8000, 10]);
  assert.deepEqual(phones, [['<bos>', 10], ['a', 10], ['a', 10], ['<eos>', 10]]);
});

test('Lines that are asked for at the same time do not get mixed up', async () => {
  const { maker, workers, settle } = openMaker();
  const lines = ['あ', 'いい', 'ううう'].map((text) => maker.make(text, ways).made);
  await settle();
  assert.deepEqual((await Promise.all(lines)).map(({ phones }) => phones.length - 2), [1, 2, 3]);
  assert.equal(workers.length, 1);
});

test('A line that nobody waits for any more is not made, and one that is made already is thrown away', async () => {
  const { maker, workers, heard, settle } = openMaker();
  maker.make('あ', ways).forget();
  const { made } = maker.make('い', ways);
  await settle();
  await made;
  assert.deepEqual([maker.state, heard.lines.map(({ text }) => text)], ['ready', ['い']], 'the download goes on');
  const late = maker.make('う', ways);
  late.made.then(() => assert.fail('nobody waits for this'));
  late.forget();
  await settle();
  assert.deepEqual([maker.state, workers.length], ['ready', 1]);
});

test('A line without Japanese fails on its own', async () => {
  const { maker, settle } = openMaker();
  const failed = assert.rejects(maker.make('안녕', ways).made, /unreadable/),
    { made } = maker.make('あ', ways);
  await settle();
  await failed;
  assert.equal((await made).rate, 8000);
  assert.equal(maker.state, 'ready');
});

test('A download that fails can be tried again', async () => {
  const { maker, workers, heard, settle } = openMaker({ isOffline: true });
  const failed = assert.rejects(maker.make('あ', ways).made, /not-loaded/);
  await settle();
  await failed;
  assert.deepEqual([maker.state, maker.reason, workers[0].isStopped], ['failed', 'offline', true]);
  heard.isOffline = false;
  const { made } = maker.make('あ', ways);
  await settle();
  assert.equal((await made).rate, 8000);
  assert.deepEqual([maker.state, maker.reason, workers.length], ['ready', '', 2]);
});

test('A download that does not get any further counts as failed', async () => {
  const { maker, workers, settle, pass } = openMaker({ loading: new Promise(() => {}) });
  const failed = assert.rejects(maker.make('あ', ways).made, /not-loaded/);
  pass(20);
  await settle();
  pass(20);
  assert.equal(maker.state, 'loading', 'it has just got further');
  pass(20);
  await failed;
  assert.deepEqual([maker.state, maker.reason, workers[0].isStopped], ['failed', 'timeout', true]);
});

test('A voice that is ready may rest for as long as it wants', async () => {
  const { maker, settle, pass } = openMaker();
  maker.start();
  await settle();
  pass(1000);
  assert.equal(maker.state, 'ready');
});

test('A worker that breaks takes its lines along and tells why, but the next ones get a new worker', async () => {
  const { maker, workers, settle } = openMaker();
  maker.start();
  await settle();
  const failed = assert.rejects(maker.make('あ', ways).made, /out of memory/);
  workers[0].onerror({ message: 'out of memory' });
  await failed;
  assert.deepEqual([maker.state, maker.reason], ['failed', 'out of memory']);
  const broken = assert.rejects(maker.make('あ!', ways).made, /unreachable/);
  await settle();
  await broken;
  const { made } = maker.make('い', ways);
  await settle();
  assert.equal((await made).rate, 8000);
  assert.deepEqual([maker.state, workers.map(({ isStopped }) => isStopped)], ['ready', [true, true, false]]);
});

test('It tells whether the voice comes from the network, and only while it does', async () => {
  for (const isKept of [false, true]) {
    const { maker, states, settle } = openMaker({ isKept }, (maker) => maker.isNew);
    maker.start();
    await settle();
    assert.deepEqual([maker.state, states.some(([, , isNew]) => isNew), maker.isNew], ['ready', !isKept, false]);
  }
});

test('A page that cannot check what it downloads does not even begin, and says so', async () => {
  const { maker, workers } = openMaker({}, () => 0, { isSecureContext: false });
  await assert.rejects(maker.make('あ', ways).made, /insecure/);
  assert.deepEqual([maker.state, workers.length], ['off', 0]);
});

test('A browser without workers says that it cannot do it', async () => {
  const states = [],
    maker = createJapaneseMaker({ onChange: () => states.push(maker.state) }, { program: () => '', browser: { clearTimeout() {} } });
  await assert.rejects(maker.make('あ', ways).made, /not-loaded/);
  assert.deepEqual([maker.state, states], ['failed', ['failed']]);
});

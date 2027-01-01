import test from 'node:test';
import assert from 'node:assert/strict';
import { createJob } from '../src/ai-job.js';
import { createPrograms } from '../src/ai-programs.js';

const program = (id, state, more) => ({ id, name: id, state, models: [{ id: 'a', label: 'A' }, { id: 'b', label: 'B' }], usual: 'b', ...more });
function createStorage(saved = {}) {
  return { saved, getItem: (key) => saved[key] ?? null, setItem: (key, text) => void (saved[key] = text) };
}

test('The first program that is ready is asked, until somebody chooses another one', async () => {
  const storage = createStorage(), source = { programs: async () => [program('claude', 'missing'), program('codex', 'ready', { draws: true }), program('other', 'ready')] };
  const programs = createPrograms({ source, storage, onChange() {} });
  assert.equal(programs.asked, null);
  await programs.look();
  assert.deepEqual([programs.asked.id, programs.asked.model.id, programs.painter.id], ['codex', 'b', 'codex']);
  programs.chooseProgram('other');
  programs.chooseModel('a');

  const later = createPrograms({ source, storage, onChange() {} });
  await later.look();
  assert.deepEqual([later.asked.id, later.asked.model.id], ['other', 'a']);
  later.chooseProgram('codex');
  assert.equal(later.asked.model.id, 'b', 'each program has a model of its own');
});

test('A program that is gone, a broken choice and a storage that is closed do no harm', async () => {
  for (const text of ['{', 'null', '{"program":{},"models":{"codex":5}}', '{"program":"gone","models":{"codex":"gone"}}']) {
    const programs = createPrograms({ source: { programs: async () => [program('codex', 'ready')] }, storage: createStorage({ 'mochi-ai-v1': text }), onChange() {} });
    await programs.look();
    assert.deepEqual([programs.asked.id, programs.asked.model.id], ['codex', 'b'], text);
  }
  const closed = { getItem() { throw Error('closed'); }, setItem() { throw Error('closed'); } };
  const programs = createPrograms({ source: { programs: async () => [program('codex', 'ready')] }, storage: closed, onChange() {} });
  await programs.look();
  programs.chooseModel('a');
  assert.equal(programs.asked.model.id, 'a');
  const failing = createPrograms({ source: { programs: async () => { throw { kind: 'not-started', detail: 'x' }; } }, storage: closed, onChange() {} });
  await failing.look();
  assert.deepEqual([failing.problem.kind, failing.isLooking, failing.asked], ['not-started', false, null]);
});

test('The one that answers also draws if it can, unless somebody chooses another one', async () => {
  const storage = createStorage(), states = { claude: 'ready', openai: 'no-key', gemini: 'ready' },
    source = { programs: async () => Object.entries(states).map(([id, state]) => program(id, state, { draws: id !== 'claude' })) },
    programs = createPrograms({ source, storage, onChange() {} });
  await programs.look();
  assert.deepEqual([programs.asked.id, programs.painter.id], ['claude', 'gemini'], 'the one that is ready');
  states.openai = 'ready';
  await programs.look();
  programs.chooseProgram('gemini');
  assert.equal(programs.painter.id, 'gemini');
  programs.choosePainter('openai');
  assert.equal(programs.painter.id, 'openai');
  const later = createPrograms({ source, storage, onChange() {} });
  await later.look();
  assert.equal(later.painter.id, 'openai');
});

test('Whoever changes a key while the services are asked gets the answer for the new one', async () => {
  const answers = [], source = { programs: () => new Promise((resolve) => answers.push(resolve)) },
    programs = createPrograms({ source, storage: createStorage(), onChange() {} }), looking = programs.look();
  programs.look();
  answers[0]([program('old', 'ready')]);
  await new Promise((resolve) => setImmediate(resolve));
  assert.equal(programs.isLooking, true);
  answers[1]([program('new', 'ready')]);
  await looking;
  assert.deepEqual([programs.asked.id, programs.isLooking, answers.length], ['new', false, 2]);
});

test('A job counts the seconds, and its answer comes to nothing once it was stopped', async () => {
  const clocks = new Map(), stopped = [];
  let changes = 0, answer;
  const browser = { setInterval: (fn) => { clocks.set(fn, fn); return fn; }, clearInterval: (fn) => clocks.delete(fn) };
  const job = createJob({ stop: async (number) => { stopped.push(number); throw Error('gone already'); }, browser, onChange: () => changes++ });
  let first;
  const waiting = job.run((number) => { first = number; return new Promise((resolve) => (answer = resolve)); });
  assert.equal(await job.run(async () => 1), null, 'one at a time');
  for (const tick of clocks.values()) tick();
  assert.deepEqual([job.isBusy, job.seconds], [true, 1]);
  job.stop();
  answer('late');
  assert.equal(await waiting, null);
  assert.deepEqual([stopped, clocks.size, job.isBusy], [[first], 0, false]);
  assert.deepEqual(await job.run(async (number) => number - first), { result: 1 });
  assert.deepEqual(await job.run(async () => { throw 'no'; }), { problem: 'no' });
  assert.equal(clocks.size, 0);
  assert.ok(changes > 3);
});

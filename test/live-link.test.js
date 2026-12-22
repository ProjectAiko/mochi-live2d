import test from 'node:test';
import assert from 'node:assert/strict';
import { createLiveLink } from '../src/live-link.js';
import { createAssembler, documentId } from '../src/live-protocol.js';

const turn = () => new Promise((resolve) => setImmediate(resolve));

// An output that keeps what it was told. `hold` makes it answer only on release().
function fakeOutput({ hold = false } = {}) {
  const assemble = createAssembler();
  const pending = [];
  const output = {
    messages: [],
    documents: [],
    send(message) {
      output.messages.push(message);
      if (message.type === 'part') {
        const text = assemble(message);
        if (text !== null) output.documents.push(text);
      }
      if (hold) return new Promise((resolve, reject) => pending.push({ resolve, reject }));
    },
    of: (type) => output.messages.filter((m) => m.type === type),
    async release(count = pending.length) {
      for (const { resolve } of pending.splice(0, count)) resolve();
      await turn();
    },
    async fail() {
      for (const { reject } of pending.splice(0)) reject(new Error('closed'));
      await turn();
    },
  };
  return output;
}

const ART = JSON.stringify({ art: 'あ'.repeat(500000) });

test('A new output gets the options, then the artwork, then its settings', async () => {
  const link = createLiveLink();
  link.setOptions({ view: 'face', low: true });
  link.setDocument('character', ART);
  link.setDocument('settings', '{"a":1}');
  const output = fakeOutput();
  link.add(output);
  assert.equal(link.size, 1);
  await turn();
  assert.deepEqual(output.messages[0], { type: 'options', view: 'face', low: true });
  assert.deepEqual(output.documents, [ART, '{"a":1}']);
  assert.ok(output.of('part').length > 2, 'large artwork is split');

  // Nothing is sent twice, except to a page that starts over.
  link.setDocument('character', ART);
  link.repeat();
  await turn();
  assert.equal(output.documents.length, 2);
  link.add(output);
  await turn();
  assert.equal(output.documents.length, 4);
});

test('It is known when everything has arrived', async () => {
  const link = createLiveLink();
  await link.arrival();
  const output = fakeOutput({ hold: true });
  link.add(output);
  link.setDocument('character', ART);
  link.setDocument('settings', '{"a":1}');
  let arrived = false;
  const arrival = link.arrival().then(() => (arrived = true));
  while (output.documents.length < 2) {
    assert.equal(arrived, false);
    await output.release();
  }
  await output.release();
  await arrival;

  // A connection that breaks does not leave anyone waiting.
  link.setDocument('settings', '{"a":2}');
  const second = link.arrival();
  await output.fail();
  await second;
});

test('Only outputs that cannot be transparent hear about the backdrop', () => {
  const link = createLiveLink();
  link.setOptions({ view: 'bust', background: 'green' });
  const inside = Object.assign(fakeOutput(), { transparent: true }),
    outside = fakeOutput();
  link.add(inside);
  link.add(outside);
  assert.deepEqual(inside.messages, [{ type: 'options', view: 'bust' }]);
  assert.deepEqual(outside.messages, [{ type: 'options', view: 'bust', background: 'green' }]);
  link.setOptions({ background: 'blue' });
  assert.equal(outside.messages.at(-1).background, 'blue');
  assert.ok(!('background' in inside.messages.at(-1)));
});

test('Only a choice of the streamer changes the view, because a hotkey may have set another', () => {
  const link = createLiveLink();
  link.setOptions({ view: 'bust', low: false });
  const output = fakeOutput();
  link.add(output);
  link.repeat();
  link.setOptions({ low: true });
  assert.deepEqual(output.of('options'), [
    { type: 'options', view: 'bust', low: false },
    { type: 'options', low: false },
    { type: 'options', low: true },
  ]);
  // Picking the same view again is a choice as well.
  link.setOptions({ view: 'bust' });
  assert.equal(output.of('options').at(-1).view, 'bust');
});

test('Quick edits do not pile up behind a slow output', async () => {
  const link = createLiveLink();
  const output = fakeOutput({ hold: true });
  link.setDocument('character', ART);
  link.setDocument('settings', '{"n":0}');
  link.add(output);
  await output.release(2);
  for (let n = 1; n <= 20; n++) link.setDocument('settings', JSON.stringify({ n }));
  for (let i = 0; i < 12; i++) await output.release();
  // Edits never interrupt the artwork, and only the newest ones follow it.
  assert.deepEqual(output.documents, [ART, '{"n":20}']);

  // Other artwork replaces an upload that is still under way.
  link.setDocument('character', ART + ' ');
  await output.release(1);
  link.setDocument('character', '{"small":1}');
  for (let i = 0; i < 12; i++) await output.release();
  assert.deepEqual(output.documents.slice(2), ['{"small":1}']);

  // The built-in character has no artwork to send.
  link.setDocument('character', null);
  link.setDocument('settings', '{"n":21}');
  for (let i = 0; i < 4; i++) await output.release();
  assert.deepEqual(output.documents.slice(3), ['{"n":21}']);
});

test('Poses keep to a pace, skip slow outputs and rest when nothing moves', async () => {
  const link = createLiveLink();
  const fast = fakeOutput(),
    slow = fakeOutput({ hold: true });
  link.add(fast);
  link.add(slow);
  await slow.release();
  // Returns how many poses the output got.
  const run = async (output, from, seconds, rate, move) => {
    const before = output.of('pose').length;
    for (let i = 0; i < seconds * rate; i++) {
      link.pose({ yaw: move ? i / 10 : 5, blink: 0 }, from + (i * 1000) / rate);
      await turn();
    }
    return output.of('pose').length - before;
  };
  const sixty = await run(fast, 0, 1, 60, true);
  assert.ok(sixty >= 58 && sixty <= 60, String(sixty));
  assert.deepEqual(fast.of('pose')[10].pose, { yaw: 1 });
  assert.equal(slow.of('pose').length, 4, 'an output that is behind gets no more poses');
  await slow.release();
  assert.equal(await run(slow, 1100, 0.05, 60, true), 3);
  await slow.release();

  const fromFastDisplay = await run(fast, 2000, 1, 120, true);
  assert.ok(fromFastDisplay >= 55 && fromFastDisplay <= 65, String(fromFastDisplay));
  link.setOptions({ low: true });
  const thirty = await run(fast, 4000, 1, 60, true);
  assert.ok(thirty >= 28 && thirty <= 32, String(thirty));
  const still = await run(fast, 6000, 2, 60, false);
  assert.ok(still >= 4 && still <= 6, String(still));
});

test('Commands reach every output, and a lost connection stays quiet', async () => {
  const link = createLiveLink();
  const first = fakeOutput(),
    second = fakeOutput({ hold: true });
  link.setDocument('settings', '{"n":1}');
  link.add(first);
  link.add(second);
  link.command({ type: 'stop' });
  assert.equal(first.of('stop').length, 1);
  assert.equal(second.of('stop').length, 1);
  await second.fail();
  link.remove(second);
  link.command({ type: 'stop' });
  assert.equal(second.of('stop').length, 1);
  assert.equal(link.size, 1);

  // After a failure the settings are offered again with the next repeat.
  link.add(second);
  await second.fail();
  second.documents.length = 0;
  link.repeat();
  for (let i = 0; i < 4; i++) await second.release();
  assert.deepEqual(second.documents, ['{"n":1}']);
  assert.equal(documentId('{"n":1}'), second.of('part').at(-1).id);
});

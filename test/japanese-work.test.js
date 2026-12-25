import test from 'node:test';
import assert from 'node:assert/strict';
import { createJapaneseWork } from '../src/japanese-work.js';
import { createChibi } from './fake-chibi.js';

const ways = { voice: 'mio', speed: 1.2 };

async function openWork(heard = {}) {
  const sent = [],
    work = createJapaneseWork(createChibi(heard), (message, moved) => sent.push({ ...message, moved }));
  await work.load();
  return { work, sent, heard, shares: sent.flatMap(({ progress }) => progress ?? []) };
}

test('It downloads three files, and tells how far it is by their sizes', async () => {
  const { sent, shares, heard } = await openWork();
  assert.deepEqual(heard.files.map(({ name, cache }) => [name, cache]), [
    ['chibi-yomi', true], ['chibi-yomi:words', true], ['chibi-tts', true],
  ]);
  assert.deepEqual(heard.opened, ['chibi-yomi', 'chibi-yomi:words', 'chibi-tts']);
  assert.deepEqual(shares.slice(0, 3), [0.3, 0.35, 0.5]);
  assert.deepEqual([shares.at(-1), sent.at(-1).isReady], [1, true]);
});

// Loads files that a network brings in hundreds of small pieces.
async function loadInPieces({ hasRoom }) {
  const sent = [];
  const fetchModel = async (name, { cache, progress }) => {
    for (let i = 0; i <= 500; i++) progress(i / 500);
    if (cache && !hasRoom) throw new Error('no room');
    return name;
  };
  await createJapaneseWork({ ...createChibi(), fetchModel }, ({ progress }) => sent.push(progress)).load();
  return sent.filter((share) => share !== undefined);
}

test('It does not tell the same percentage twice', async () => {
  const shares = await loadInPieces({ hasRoom: true });
  assert.equal(shares.length, 100);
  assert.deepEqual(shares, [...new Set(shares)].sort((a, b) => a - b));
});

test('Files that have to come once more tell how far they are again, so that nobody thinks they are stuck', async () => {
  const shares = await loadInPieces({ hasRoom: false }),
    whole = shares.indexOf(1);
  assert.ok(shares[whole + 1] < 0.9, String(shares[whole + 1]));
  assert.ok(shares.length - whole > 50, String(shares.length - whole));
  assert.equal(shares.at(-1), 1);
});

test('It tells whether the files come from the network or have been kept', async () => {
  const news = ({ sent }) => new Set(sent.filter(({ progress }) => progress).map(({ isNew }) => isNew));
  assert.deepEqual(news(await openWork()), new Set([true]));
  assert.deepEqual(news(await openWork({ isKept: true })), new Set([false]));
});

test('A browser that has no room for the files uses them all the same', async () => {
  const { sent, heard } = await openWork({ isFull: true });
  assert.deepEqual(heard.files.filter(({ cache }) => !cache).length, 3);
  assert.equal(sent.at(-1).isReady, true);
});

test('It tells why a download fails', async () => {
  const { sent } = await openWork({ isOffline: true });
  assert.deepEqual(sent.map(({ error }) => error), ['offline']);
});

test('A line becomes a sound with all of its phones, and the sound is moved instead of copied', async () => {
  const { work, sent, heard } = await openWork();
  work.make({ id: 7, text: 'はい', ...ways });
  const { id, made, moved } = sent.at(-1);
  assert.deepEqual(heard.lines, [{ text: 'はい', ...ways }]);
  assert.deepEqual([id, made.samples.length, made.rate, made.frameMs], [7, 3200, 8000, 10]);
  assert.deepEqual(made.phones, [['<bos>', 10], ['a', 10], ['a', 10], ['<eos>', 10]]);
  assert.deepEqual(moved, [made.samples.buffer]);
});

test('A line that it cannot read only fails itself, and a broken program fails everything', async () => {
  const { work, sent } = await openWork();
  work.make({ id: 1, text: '안녕', ...ways });
  assert.deepEqual([sent.at(-1).id, sent.at(-1).made, sent.at(-1).error], [1, undefined, undefined]);
  work.make({ id: 2, text: 'あ', ...ways });
  assert.equal(sent.at(-1).id, 2);
  work.make({ id: 3, text: 'あ!', ...ways });
  assert.deepEqual([sent.at(-1).id, sent.at(-1).error], [undefined, 'unreachable']);
});

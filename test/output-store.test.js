import test from 'node:test';
import assert from 'node:assert/strict';
import { createOutputStore } from '../src/output-store.js';

// As much of IndexedDB as the memory needs. The writes of a transaction count
// once it is complete, and none of them if it is aborted.
function fakeIndexedDB({ limit = Infinity } = {}) {
  const saved = new Map();
  let transactions = 0;
  const later = (fn) => setImmediate(fn);
  function transaction() {
    transactions++;
    const written = new Map();
    const act = {
      objectStore: () => ({
        get: (key) => ({ result: saved.get(key) }),
        put: (text, key) => void written.set(key, text),
      }),
    };
    later(() => {
      if ([...written.values()].some((text) => text.length > limit)) {
        act.error = new Error('QuotaExceededError');
        return act.onabort();
      }
      written.forEach((text, key) => saved.set(key, text));
      act.oncomplete();
    });
    return act;
  }
  return {
    saved,
    transactions: () => transactions,
    open() {
      const request = { result: { createObjectStore() {}, transaction } };
      later(() => {
        request.onupgradeneeded();
        request.onsuccess();
      });
      return request;
    },
  };
}

test('The memory reads and writes documents that belong together at the same time', async () => {
  const idb = fakeIndexedDB();
  const store = createOutputStore(idb);
  assert.deepEqual(await store.load(), { options: undefined, character: undefined, settings: undefined });
  const before = idb.transactions();
  await store.save({ character: 'art', settings: 'edits' });
  assert.equal(idb.transactions(), before + 1);
  await store.save({ options: '{}' });
  assert.deepEqual(await createOutputStore(idb).load(), { options: '{}', character: 'art', settings: 'edits' });
});

test('Artwork that is too large for the storage does not leave its settings behind', async () => {
  const idb = fakeIndexedDB({ limit: 5 });
  const store = createOutputStore(idb);
  await store.save({ character: 'art', settings: 'edits' });
  await assert.rejects(store.save({ character: 'larger art', settings: 'other' }), /Quota/);
  assert.deepEqual([...idb.saved], [['character', 'art'], ['settings', 'edits']]);
});

test('A browser without storage only costs the memory', async () => {
  const broken = {
    open() {
      const request = { error: new Error('denied') };
      setImmediate(() => request.onerror());
      return request;
    },
  };
  const store = createOutputStore(broken);
  await assert.rejects(store.load(), /denied/);
  await assert.rejects(store.save({ options: '{}' }), /denied/);
});

import test from 'node:test';
import assert from 'node:assert/strict';
import {
  BUILTIN_CHARACTER_ID,
  isBuiltInCharacter,
  createCharacterStore,
} from '../src/storage.js';

test('Character store saves, updates, lists and removes custom characters', async () => {
  const store = createCharacterStore({ indexedDB: null });
  assert.deepEqual(await store.list(), []);

  const created = await store.save({
    name: 'Miko',
    sourceFile: 'Miko.psd',
    updatedCount: 2,
    thumbnail: 'data:image/png;base64,AAA',
    partOverrides: {
      earR: { x: 10, y: 20, width: 50, height: 60, url: 'data:image/png;base64,BBB' },
    },
  });
  assert.ok(created.id && !isBuiltInCharacter(created.id));
  assert.equal(created.name, 'Miko');
  assert.equal(created.version, 1);
  assert.ok((await store.totalBytes()) > 0);

  const updated = await store.update(created.id, {
    name: 'Miko v2',
    version: 2,
    partOverrides: {
      earL: { x: 900, y: 20, width: 50, height: 60, url: 'data:image/png;base64,CCC' },
    },
  });
  assert.equal(updated.name, 'Miko v2');
  assert.equal(updated.version, 2);
  assert.ok(updated.partOverrides.earR && updated.partOverrides.earL);

  const list = await store.list();
  assert.equal(list.length, 1);
  assert.equal(list[0].name, 'Miko v2');

  await store.remove(created.id);
  assert.deepEqual(await store.list(), []);
  assert.equal(await store.totalBytes(), 0);
});

test('Built-in default character Aiko cannot be saved, modified or deleted', async () => {
  const store = createCharacterStore({ indexedDB: null });

  await assert.rejects(
    () => store.save({ id: BUILTIN_CHARACTER_ID, name: 'Hacked Aiko' }),
    /error\.readonly/,
  );
  await assert.rejects(
    () => store.save({ id: 'AIKO', name: 'Upper Aiko' }),
    /error\.readonly/,
  );
  await assert.rejects(
    () => store.save({ name: 'Fake Builtin', builtIn: true }),
    /error\.readonly/,
  );
  await assert.rejects(
    () => store.update(BUILTIN_CHARACTER_ID, { name: 'Renamed Aiko' }),
    /error\.readonly/,
  );
  await assert.rejects(
    () => store.remove(BUILTIN_CHARACTER_ID),
    /error\.delete/,
  );
  assert.deepEqual(await store.list(), []);
});

test('Unavailable IndexedDB exposes session-only storage', async () => {
  const store = createCharacterStore({
    get indexedDB() { throw Error('Access denied'); },
  });
  assert.equal(await store.isPersistent(), false);
  const row = await store.save({ name: 'Temporary' });
  assert.equal((await store.get(row.id)).name, 'Temporary');
});

test('Saving waits for the transaction and rejects a rollback after put success', async () => {
  const db = {
    transaction() {
      const tx = {
        objectStore: () => ({
          put() {
            const request = { result: 'id' };
            queueMicrotask(() => {
              request.onsuccess?.();
              tx.error = Error('Quota exceeded');
              tx.onabort?.();
            });
            return request;
          },
        }),
      };
      return tx;
    },
  };
  const indexedDB = {
    open() {
      const req = { result: db };
      queueMicrotask(() => req.onsuccess());
      return req;
    },
  };
  const store = createCharacterStore({ indexedDB });
  assert.equal(await store.isPersistent(), true);
  await assert.rejects(store.save({ name: 'Uncommitted' }), /Quota exceeded/);
});

test('Parts can be taken from a character, and what is known about its layers is kept', async () => {
  const store = createCharacterStore({ indexedDB: null }), part = { x: 0, y: 0, width: 1, height: 1, url: 'data:' };
  const layerParts = [{ path: 'hair', part: 'bangs', side: null, isChosen: true }];
  const { id } = await store.save({ name: 'A', partOverrides: { bangs: part, flower: part }, layerParts, borrowed: { round: 'cavity' }, layerOrder: ['face', 'bangs'] });
  assert.deepEqual((await store.get(id)).layerParts, layerParts);
  assert.deepEqual((await store.get(id)).borrowed, { round: 'cavity' });
  assert.deepEqual((await store.get(id)).layerOrder, ['face', 'bangs']);
  await store.update(id, { partOverrides: { nose: part }, removed: ['flower'] });
  const { partOverrides, removed } = await store.get(id);
  assert.deepEqual(Object.keys(partOverrides), ['bangs', 'nose']);
  assert.equal(removed, undefined);
});

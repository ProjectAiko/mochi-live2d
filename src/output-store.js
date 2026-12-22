// Keeps the last character and settings inside OBS, so that a scene looks right
// before the editor is opened. Separate from the characters of the editor.
const DB_NAME = 'mochi-live2d-output';
const STORE_NAME = 'documents';
const KEYS = ['options', 'character', 'settings'];

function open(idb) {
  return new Promise((resolve, reject) => {
    const request = idb.open(DB_NAME, 1);
    request.onupgradeneeded = () => request.result.createObjectStore(STORE_NAME);
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });
}

// Artwork and settings are of no use without each other, so all of them are read
// and written in one transaction.
export function createOutputStore(idb = globalThis.indexedDB) {
  let opened;
  async function run(mode, act) {
    opened ??= open(idb);
    const db = await opened;
    return new Promise((resolve, reject) => {
      const transaction = db.transaction(STORE_NAME, mode);
      const requests = act(transaction.objectStore(STORE_NAME));
      transaction.oncomplete = () => resolve(requests);
      transaction.onabort = () => reject(transaction.error);
    });
  }
  return {
    async load() {
      const requests = await run('readonly', (documents) => KEYS.map((key) => documents.get(key)));
      return Object.fromEntries(KEYS.map((key, i) => [key, requests[i].result]));
    },
    async save(texts) {
      await run('readwrite', (documents) =>
        Object.entries(texts).map(([key, text]) => documents.put(text, key)),
      );
    },
  };
}

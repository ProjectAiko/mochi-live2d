export const BUILTIN_CHARACTER_ID = 'aiko';
export const BUILTIN_CHARACTER_NAME = '伏見アイコ(Aiko)';
export const ACTIVE_CHAR_KEY = 'mochi-active-char-v1';

const DB_NAME = 'mochi-live2d-storage';
const DB_VERSION = 1;
const STORE_NAME = 'characters';

export function isBuiltInCharacter(id) {
  return String(id || '').toLowerCase() === BUILTIN_CHARACTER_ID;
}

const LATEST = 9999;
/** The version of a character as a whole number. Records and backups from before there were versions have none. */
export const readVersion = (version) => (Number.isInteger(version) && version >= 1 && version <= LATEST ? version : 1);

export function estimateCharacterBytes(record) {
  if (!record) return 0;
  let bytes = (record.thumbnail?.length || 0) + (record.name?.length || 0) * 2;
  if (record.partOverrides && typeof record.partOverrides === 'object') {
    for (const part of Object.values(record.partOverrides)) {
      bytes += (part?.url?.length || 0) + 64;
    }
  }
  for (const part of Object.values(record.earlier ?? {})) bytes += part?.url?.length || 0;
  return bytes;
}

function openIdb(idb) {
  return new Promise((resolve, reject) => {
    const req = idb.open(DB_NAME, DB_VERSION);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains(STORE_NAME)) {
        db.createObjectStore(STORE_NAME, { keyPath: 'id' });
      }
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error || new Error('error.storage'));
  });
}

function txRequest(db, mode, fn) {
  return new Promise((resolve, reject) => {
    const tx = db.transaction(STORE_NAME, mode);
    const store = tx.objectStore(STORE_NAME);
    const req = fn(store);
    // A put may still roll back after request success (for example, quota).
    tx.oncomplete = () => resolve(req.result);
    tx.onabort = () => reject(tx.error || new Error('error.storage'));
    req.onerror = () => reject(req.error || new Error('error.storage'));
  });
}

export function createCharacterStore(options = {}) {
  const mem = new Map();
  let dbPromise = null;

  async function getDb() {
    // Reading indexedDB itself may throw in restricted browser contexts.
    dbPromise ??= Promise.resolve()
      .then(() => {
        const idb = 'indexedDB' in options ? options.indexedDB : globalThis.indexedDB;
        return idb ? openIdb(idb) : null;
      })
      .catch(() => null);
    return dbPromise;
  }

  async function list() {
    const db = await getDb();
    const rows = db
      ? await txRequest(db, 'readonly', (s) => s.getAll())
      : [...mem.values()].map((r) => structuredClone(r));
    return rows
      .filter((r) => r && !isBuiltInCharacter(r.id) && !r.builtIn)
      .sort((a, b) => (a.createdAt || 0) - (b.createdAt || 0));
  }

  async function get(id) {
    if (isBuiltInCharacter(id)) return null;
    const db = await getDb();
    const row = db
      ? await txRequest(db, 'readonly', (s) => s.get(id))
      : mem.get(id)
        ? structuredClone(mem.get(id))
        : null;
    return row || null;
  }

  async function save(record) {
    if (!record || typeof record !== 'object') {
      throw new Error('edit.invalid');
    }
    if (isBuiltInCharacter(record.id) || record.builtIn) {
      throw new Error('error.readonly');
    }
    const now = Date.now();
    const id =
      record.id ||
      'char_' + now.toString(36) + '_' + Math.random().toString(36).slice(2, 7);
    if (isBuiltInCharacter(id)) {
      throw new Error('error.readonly');
    }
    const clean = {
      id,
      name: String(record.name || '名称未設定').trim() || '名称未設定',
      builtIn: false,
      sourceFile: String(record.sourceFile || ''),
      version: readVersion(record.version),
      updatedCount: Number(record.updatedCount || 0),
      thumbnail: String(record.thumbnail || ''),
      partOverrides: record.partOverrides ? structuredClone(record.partOverrides) : {},
      hideMissing: record.hideMissing === true,
      ...(record.layerParts && { layerParts: structuredClone(record.layerParts) }),
      ...(record.borrowed && { borrowed: { ...record.borrowed } }),
      ...(record.layerOrder && { layerOrder: [...record.layerOrder] }),
      ...(record.joints && { joints: structuredClone(record.joints) }),
      ...(record.isAiko && { isAiko: true }),
      ...(record.earlier && { earlier: structuredClone(record.earlier) }),
      createdAt: record.createdAt || now,
      updatedAt: now,
    };
    clean.sizeBytes = estimateCharacterBytes(clean);
    const db = await getDb();
    if (db) {
      await txRequest(db, 'readwrite', (s) => s.put(clean));
    } else {
      mem.set(clean.id, structuredClone(clean));
    }
    return clean;
  }

  /** `removed` are the parts that the character does not have any longer. */
  async function update(id, { removed = [], ...patch }) {
    if (isBuiltInCharacter(id)) {
      throw new Error('error.readonly');
    }
    const existing = await get(id);
    if (!existing) {
      throw new Error('error.missing');
    }
    const next = {
      ...existing,
      ...patch,
      id: existing.id,
      builtIn: false,
      createdAt: existing.createdAt,
      updatedAt: Date.now(),
    };
    if (patch.name !== undefined) {
      next.name = String(patch.name).trim() || existing.name;
    }
    if (patch.partOverrides || removed.length) {
      const all = { ...existing.partOverrides, ...structuredClone(patch.partOverrides ?? {}) };
      next.partOverrides = Object.fromEntries(Object.entries(all).filter(([part]) => !removed.includes(part)));
    }
    next.sizeBytes = estimateCharacterBytes(next);
    const db = await getDb();
    if (db) {
      await txRequest(db, 'readwrite', (s) => s.put(next));
    } else {
      mem.set(next.id, structuredClone(next));
    }
    return next;
  }

  async function remove(id) {
    if (isBuiltInCharacter(id)) {
      throw new Error('error.delete');
    }
    const db = await getDb();
    if (db) {
      await txRequest(db, 'readwrite', (s) => s.delete(id));
    } else {
      mem.delete(id);
    }
    return true;
  }

  async function totalBytes() {
    const items = await list();
    return items.reduce((sum, item) => sum + (item.sizeBytes || estimateCharacterBytes(item)), 0);
  }

  const isPersistent = async () => !!(await getDb());
  return { list, get, save, update, remove, totalBytes, isPersistent };
}

import type { Save, SaveV1, Storage } from './service';

const DB = 'basketbam-gm';
const STORE = 'saves';
const KEY = 'main';

function open(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open(DB, 1);
    req.onupgradeneeded = () => req.result.createObjectStore(STORE);
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

function run<T>(mode: IDBTransactionMode, fn: (s: IDBObjectStore) => IDBRequest<T>): Promise<T> {
  return open().then(
    (db) =>
      new Promise<T>((resolve, reject) => {
        const tx = db.transaction(STORE, mode);
        const req = fn(tx.objectStore(STORE));
        tx.oncomplete = () => {
          db.close();
          resolve(req.result);
        };
        tx.onerror = () => reject(tx.error);
      }),
  );
}

/** Saves the whole game in the browser (IndexedDB holds a few MB easily). */
export const indexedDbStorage: Storage = {
  async load() {
    const v = await run<Save | SaveV1 | undefined>('readonly', (s) => s.get(KEY) as IDBRequest<Save | SaveV1 | undefined>);
    return v && (v.v === 1 || v.v === 2) ? v : null;
  },
  async save(save) {
    await run('readwrite', (s) => s.put(save, KEY));
  },
  async clear() {
    await run('readwrite', (s) => s.delete(KEY));
  },
};

export function memoryStorage(): Storage {
  let data: Save | SaveV1 | null = null;
  return {
    async load() {
      return data ? structuredClone(data) : null;
    },
    async save(s) {
      data = structuredClone(s);
    },
    async clear() {
      data = null;
    },
  };
}

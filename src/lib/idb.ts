/**
 * Tiny promise wrapper over IndexedDB (one object store per "table").
 * Used for offline report drafts and the offline submit queue (C3). Falls
 * back to localStorage when IndexedDB is unavailable (private mode etc.).
 */
const DB_NAME = 'civiceye';
const DB_VERSION = 1;
const STORES = ['drafts', 'outbox'] as const;
export type StoreName = (typeof STORES)[number];

let dbp: Promise<IDBDatabase | null> | null = null;
function db(): Promise<IDBDatabase | null> {
  if (dbp) return dbp;
  dbp = new Promise((resolve) => {
    try {
      if (typeof indexedDB === 'undefined') return resolve(null);
      const req = indexedDB.open(DB_NAME, DB_VERSION);
      req.onupgradeneeded = () => {
        for (const s of STORES) if (!req.result.objectStoreNames.contains(s)) req.result.createObjectStore(s);
      };
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => resolve(null);
    } catch {
      resolve(null);
    }
  });
  return dbp;
}

const lsKey = (store: StoreName, key: string) => `civiceye:${store}:${key}`;

export async function idbGet<T>(store: StoreName, key: string): Promise<T | undefined> {
  const d = await db();
  if (!d) {
    const raw = localStorage.getItem(lsKey(store, key));
    return raw ? (JSON.parse(raw) as T) : undefined;
  }
  return new Promise((resolve) => {
    const req = d.transaction(store, 'readonly').objectStore(store).get(key);
    req.onsuccess = () => resolve(req.result as T | undefined);
    req.onerror = () => resolve(undefined);
  });
}

export async function idbSet<T>(store: StoreName, key: string, value: T): Promise<void> {
  const d = await db();
  if (!d) {
    try {
      localStorage.setItem(lsKey(store, key), JSON.stringify(value));
    } catch {
      /* quota */
    }
    return;
  }
  return new Promise((resolve) => {
    const tx = d.transaction(store, 'readwrite');
    tx.objectStore(store).put(value, key);
    tx.oncomplete = () => resolve();
    tx.onerror = () => resolve();
  });
}

export async function idbDel(store: StoreName, key: string): Promise<void> {
  const d = await db();
  if (!d) {
    localStorage.removeItem(lsKey(store, key));
    return;
  }
  return new Promise((resolve) => {
    const tx = d.transaction(store, 'readwrite');
    tx.objectStore(store).delete(key);
    tx.oncomplete = () => resolve();
    tx.onerror = () => resolve();
  });
}

export async function idbAll<T>(store: StoreName): Promise<Array<{ key: string; value: T }>> {
  const d = await db();
  if (!d) {
    const out: Array<{ key: string; value: T }> = [];
    const prefix = `civiceye:${store}:`;
    for (let i = 0; i < localStorage.length; i++) {
      const k = localStorage.key(i);
      if (k && k.startsWith(prefix)) out.push({ key: k.slice(prefix.length), value: JSON.parse(localStorage.getItem(k) || 'null') });
    }
    return out;
  }
  return new Promise((resolve) => {
    const out: Array<{ key: string; value: T }> = [];
    const req = d.transaction(store, 'readonly').objectStore(store).openCursor();
    req.onsuccess = () => {
      const c = req.result;
      if (!c) return resolve(out);
      out.push({ key: String(c.key), value: c.value as T });
      c.continue();
    };
    req.onerror = () => resolve(out);
  });
}

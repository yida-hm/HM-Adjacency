import type { Underlay } from '../model/types';

/**
 * The autosave's underlays, kept in this browser's IndexedDB: the rest of the project autosaves to localStorage,
 * which is too small for a drawing. Nothing leaves the computer. If IndexedDB isn't available the underlays are
 * still in the project file when it's saved.
 */

const DB = 'hm-adjacency';
const STORE = 'files';
const KEY = 'autosave-underlays';

function open(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open(DB, 1);
    req.onupgradeneeded = () => { if (!req.result.objectStoreNames.contains(STORE)) req.result.createObjectStore(STORE); };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

export async function saveUnderlays(underlays: Underlay[] | undefined): Promise<void> {
  try {
    const db = await open();
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(STORE, 'readwrite');
      if (underlays?.length) tx.objectStore(STORE).put(underlays, KEY); else tx.objectStore(STORE).delete(KEY);
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
    });
    db.close();
  } catch { /* not kept between visits in this browser; saving the project still keeps them */ }
}

export async function loadUnderlays(): Promise<Underlay[] | undefined> {
  try {
    const db = await open();
    const out = await new Promise<Underlay[] | undefined>((resolve, reject) => {
      const req = db.transaction(STORE, 'readonly').objectStore(STORE).get(KEY);
      req.onsuccess = () => resolve(Array.isArray(req.result) ? req.result : undefined);
      req.onerror = () => reject(req.error);
    });
    db.close();
    return out;
  } catch { return undefined; }
}

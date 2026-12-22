// Lykkja — the pattern library, kept in this browser (IndexedDB).
const DB = 'lykkja', STORE = 'patterns';
let dbp;
function db() {
  if (!dbp) dbp = new Promise((res, rej) => {
    const q = indexedDB.open(DB, 1);
    q.onupgradeneeded = () => q.result.createObjectStore(STORE, { keyPath: 'id' });
    q.onsuccess = () => res(q.result);
    q.onerror = () => rej(q.error);
  });
  return dbp;
}
async function tx(mode, fn) {
  const d = await db();
  return new Promise((res, rej) => {
    const t = d.transaction(STORE, mode);
    const s = t.objectStore(STORE);
    const out = fn(s);
    t.oncomplete = () => res(out && 'result' in out ? out.result : undefined);
    t.onerror = t.onabort = () => rej(t.error || new Error('not saved'));
  });
}
export const save = rec => tx('readwrite', s => s.put(rec));
export const load = id => tx('readonly', s => s.get(id));
export const remove = id => tx('readwrite', s => s.delete(id));
export const all = () => tx('readonly', s => s.getAll());

// Ask the browser to keep this storage (not cleared under pressure).
export async function persist() {
  try { return navigator.storage && navigator.storage.persist ? await navigator.storage.persist() : false; } catch { return false; }
}

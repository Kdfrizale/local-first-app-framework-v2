// Small promise wrapper over IndexedDB.

export function request(req) {
  return new Promise((resolve, reject) => {
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

export function openDatabase(name) {
  const req = indexedDB.open(name, 1);
  req.onupgradeneeded = () => {
    const db = req.result;
    db.createObjectStore('records', { keyPath: ['c', 'id'] }).createIndex('shard', 'shard');
    db.createObjectStore('dirty', { keyPath: 'shard' });
    db.createObjectStore('meta');
  };
  return request(req);
}

/**
 * Run `work` in one transaction and resolve only after it has committed.
 * `work` may await IndexedDB requests but nothing else, or the transaction closes.
 */
export async function transaction(db, names, mode, work) {
  const tx = db.transaction(names, mode, mode === 'readwrite' ? { durability: 'strict' } : undefined);
  const done = new Promise((resolve, reject) => {
    tx.oncomplete = resolve;
    tx.onabort = () => reject(tx.error ?? new Error('Transaction aborted'));
  });
  let result;
  try {
    result = await work(Object.fromEntries(names.map((n) => [n, tx.objectStore(n)])));
  } catch (error) {
    try { tx.abort(); } catch { /* already finished */ }
    done.catch(() => {});
    throw error;
  }
  await done;
  return result;
}

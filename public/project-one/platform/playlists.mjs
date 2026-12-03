let database;
async function open() {
  database ??= new Promise((ok, bad) => {
    const req = indexedDB.open('sysone-private-playlists', 1);
    req.onupgradeneeded = () =>
      req.result
        .createObjectStore('lists', { keyPath: ['account', 'name'] })
        .createIndex('byAccount', 'account');
    req.onsuccess = () => ok(req.result);
    req.onerror = () => bad(req.error);
  });
  return database;
}
async function operation(mode, fn) {
  const db = await open();
  return new Promise((ok, bad) => {
    const tx = db.transaction('lists', mode),
      req = fn(tx.objectStore('lists'));
    tx.oncomplete = () => ok(req.result);
    tx.onabort = () => bad(tx.error);
    tx.onerror = () => bad(tx.error);
  });
}
export const savedLists = (account) =>
  operation('readonly', (s) => s.index('byAccount').getAllKeys(account));
export const readList = (account, name) =>
  operation('readonly', (s) => s.get([account, name]));
export const storeList = (account, name, tracks) =>
  operation('readwrite', (s) => s.put({ account, name, tracks }));
export const deleteList = (account, name) =>
  operation('readwrite', (s) => s.delete([account, name]));

// On-device storage. Two IndexedDB stores: books (keyed by id) and settings (key/value).
const NAME = 'moonshelf';
const VERSION = 1;
let opening;

function open() {
  opening ??= new Promise((resolve, reject) => {
    const req = indexedDB.open(NAME, VERSION);
    req.onupgradeneeded = (e) => {
      // Add one block per schema version. Never edit a block that has shipped.
      if (e.oldVersion < 1) {
        req.result.createObjectStore('books', { keyPath: 'id' });
        req.result.createObjectStore('settings');
      }
    };
    req.onsuccess = () => {
      req.result.onclose = () => { opening = undefined; };
      resolve(req.result);
    };
    req.onerror = () => { opening = undefined; reject(req.error); };
  });
  return opening;
}

async function run(store, mode, work) {
  const db = await open();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(store, mode);
    const req = work(tx.objectStore(store));
    tx.oncomplete = () => resolve(req?.result);
    tx.onerror = tx.onabort = () => reject(tx.error);
  });
}

export const allBooks = () => run('books', 'readonly', (s) => s.getAll());
export const putBook = (book) => run('books', 'readwrite', (s) => s.put(book));
export const putBooks = (books) => run('books', 'readwrite', (s) => { books.forEach((b) => s.put(b)); });
export const deleteBook = (id) => run('books', 'readwrite', (s) => s.delete(id));
export const getSetting = (key) => run('settings', 'readonly', (s) => s.get(key));
export const setSetting = (key, value) => run('settings', 'readwrite', (s) => s.put(value, key));

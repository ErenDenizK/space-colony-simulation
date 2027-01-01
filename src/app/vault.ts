/**
 * The place in the browser for what is too large for its `localStorage`, which ends at about five
 * million characters. It holds one thing. Everything in it may be refused, and then it throws.
 */

const NAME = 'own-colony';
const SHELF = 'state';
const ONLY = 'last';

export interface Vault<T> {
  read(): Promise<T | null>;
  /**
   * Puts something else there, with no other window in between. `next` gets what is there and returns
   * what should be, null for nothing, or undefined to leave it as it is.
   */
  change(next: (there: T | null) => T | null | undefined): Promise<void>;
}

const failed = (error: DOMException | null): Error =>
  error ?? new Error('The browser has given up on its database.');

/** A browser that has not opened its database after so many milliseconds may never do it. */
const LONGEST_OPENING = 8000;

function open(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const request = indexedDB.open(NAME, 1);
    let isLate = false;
    const limit = setTimeout(() => {
      isLate = true;
      reject(failed(null));
    }, LONGEST_OPENING);
    request.onupgradeneeded = () => void request.result.createObjectStore(SHELF);
    request.onsuccess = () => {
      clearTimeout(limit);
      if (isLate) request.result.close();
      else resolve(request.result);
    };
    request.onerror = () => {
      clearTimeout(limit);
      reject(failed(request.error));
    };
  });
}

/**
 * Opens the database, does one thing, and closes it again. Some browsers lose a connection that a
 * sleeping page has kept open.
 */
async function once(mode: IDBTransactionMode, act: (shelf: IDBObjectStore) => void): Promise<void> {
  const database = await open();
  try {
    await new Promise<void>((resolve, reject) => {
      const all = database.transaction(SHELF, mode);
      all.oncomplete = () => resolve();
      all.onabort = () => reject(failed(all.error));
      act(all.objectStore(SHELF));
    });
  } finally {
    database.close();
  }
}

/** The vault of this browser. */
export function vaultHere<T>(): Vault<T> {
  return {
    async read() {
      let there: T | null = null;
      await once('readonly', (shelf) => {
        const request = shelf.get(ONLY) as IDBRequest<T | undefined>;
        request.onsuccess = () => (there = request.result ?? null);
      });
      return there;
    },
    change: (next) =>
      once('readwrite', (shelf) => {
        const request = shelf.get(ONLY) as IDBRequest<T | undefined>;
        request.onsuccess = () => {
          const wanted = next(request.result ?? null);
          if (wanted === null) shelf.delete(ONLY);
          else if (wanted !== undefined) shelf.put(wanted, ONLY);
        };
      }),
  };
}

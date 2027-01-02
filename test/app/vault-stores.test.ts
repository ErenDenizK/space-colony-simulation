/** The vault of a browser, with as much of a database behind it as it asks for. */
import { afterEach, expect, it, vi } from 'vitest';
import { vaultHere } from '../../src/app/vault.ts';

/** As much of a browser's database as the vault asks for. */
function database() {
  const shelves = new Map<string, Map<string, unknown>>();
  const later = (act: () => void): void => void setTimeout(act);
  const transaction = (name: string, mode: string) => {
    const shelf = shelves.get(name)!;
    const all = { oncomplete: () => {}, onabort: () => {}, error: null, objectStore: () => store };
    const writes = (act: () => void) => {
      if (mode !== 'readwrite') throw new Error('ReadOnlyError');
      act();
    };
    const store = {
      get: (key: string) => {
        const request = { result: structuredClone(shelf.get(key)), onsuccess: () => {} };
        later(() => {
          request.onsuccess();
          later(() => all.oncomplete());
        });
        return request;
      },
      put: (value: unknown, key: string) => writes(() => shelf.set(key, structuredClone(value))),
      delete: (key: string) => writes(() => shelf.delete(key)),
    };
    return all;
  };
  const open = () => {
    const result = {
      createObjectStore: (name: string) => void shelves.set(name, new Map()),
      transaction,
      close: () => {},
    };
    const request = { result, onupgradeneeded: () => {}, onsuccess: () => {} };
    later(() => {
      if (!shelves.size) request.onupgradeneeded();
      request.onsuccess();
    });
    return request;
  };
  return { open };
}

afterEach(() => vi.unstubAllGlobals());

it('keeps what was put there, leaves it alone, and lets it go', async () => {
  vi.stubGlobal('indexedDB', database());
  const colony = { id: 'a', day: 7, bytes: new Uint8Array([1, 2, 3]) };
  expect(await vaultHere().read()).toBeNull();
  await vaultHere().change(() => colony);
  expect(await vaultHere().read()).toEqual(colony);
  await vaultHere<typeof colony>().change((there) => {
    expect(there).toEqual(colony);
    return undefined;
  });
  expect(await vaultHere().read()).toEqual(colony);
  await vaultHere().change(() => null);
  expect(await vaultHere().read()).toBeNull();
});

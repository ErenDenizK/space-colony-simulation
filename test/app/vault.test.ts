import { afterEach, describe, expect, it, vi } from 'vitest';
import { vaultHere } from '../../src/app/vault.ts';

describe('the vault of a browser', () => {
  afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllGlobals();
  });

  it('gives up on one that never opens, and closes it if it opens after all', async () => {
    vi.useFakeTimers();
    const request = { result: { close: vi.fn() }, onsuccess: () => {} };
    vi.stubGlobal('indexedDB', { open: () => request });
    const reading = expect(vaultHere().read()).rejects.toThrow('given up');
    await vi.advanceTimersByTimeAsync(8000);
    await reading;
    request.onsuccess();
    expect(request.result.close).toHaveBeenCalled();
  });
});

import { describe, expect, it } from 'vitest';
import { copyLink } from '../../src/app/link.ts';

describe('the link to a colony', () => {
  it('is copied, and says so', async () => {
    const copied: string[] = [];
    const clipboard = {
      writeText: (text: string) => {
        copied.push(text);
        return Promise.resolve();
      },
    };
    expect(await copyLink('https://a/?planet=mars&seed=3', clipboard)).toContain('is copied');
    expect(copied).toEqual(['https://a/?planet=mars&seed=3']);
  });

  it('says what to do where the browser refuses', async () => {
    const clipboard = { writeText: () => Promise.reject(new Error('no')) };
    expect(await copyLink('https://a/', clipboard)).toContain('Copy the address');
    // `null` stands in for a page without a clipboard, because `undefined` takes the usual one.
    expect(await copyLink('https://a/', null as never)).toContain('Copy the address');
  });
});

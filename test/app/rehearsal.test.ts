/** What the opening draws once behind its still picture, so that no first use of it stops the page. */

import { readdirSync, readFileSync } from 'node:fs';
import { describe, expect, it, vi } from 'vitest';
import { rehearse } from '../../src/app/edges/rehearsal.ts';

const styles = 'src/app/edges/css/';
const read = (file: string): string => readFileSync(file, 'utf8');

/** Ways of drawing for which a browser needs programs of their own: seen through, cut soft, or blurred. */
const OWN_WAY = /^\s*(backdrop-filter|filter|mask|mask-image):(?! none)/m;

/** What is only drawn like something that has been rehearsed. */
const ALIKE: Record<string, string> = {
  '.news > :not(.bar)': 'cut soft like a long list, by two of the same gradients',
  '.story-page .scroll': 'cut soft like a long list',
  '.border span': 'the same glass as every pane',
  '.filming .border': 'thins away like the names over the system',
};

describe('the rehearsal of the glass', () => {
  it('knows every way of drawing that needs programs of its own', () => {
    const rehearsal = read('src/app/edges/rehearsal.ts');
    const isRehearsed = (selector: string): boolean =>
      [...selector.replace(/:not\([^)]*\)/g, '').matchAll(/\.([\w-]+)/g)].every(([, name]) =>
        // `Pane` gives these two to everything that it holds.
        [...['pane', 'pane-content'], ...rehearsal.split(/[^\w-]+/)].includes(name!),
      );
    const unknown = readdirSync(styles).flatMap((file) =>
      [...read(styles + file).matchAll(/([^{}]+)\{([^{}]*)\}/g)]
        .filter(([, , rule]) => OWN_WAY.test(rule!))
        .map(([, selector]) => selector!.replace(/\/\*[^]*?\*\//g, '').trim())
        .filter((selector) => !(selector in ALIKE) && !isRehearsed(selector)),
    );
    expect(unknown).toEqual([]);
  });

  it('lets nobody wait for a picture that never comes', async () => {
    vi.useFakeTimers();
    const picture = { src: 'maren.webp', decode: () => new Promise(() => {}) };
    let isOver = false;
    void rehearse(picture as unknown as HTMLImageElement).then(() => (isOver = true));
    await vi.advanceTimersByTimeAsync(10_000);
    vi.useRealTimers();
    expect(isOver).toBe(true);
  });
});

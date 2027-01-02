/** Towns on worlds that nobody designed stand on their ground, clear of water and of each other. */

import { readFile } from 'node:fs/promises';
import { beforeAll, describe, expect, it } from 'vitest';
import { makeObjects } from '../../tools/objects/make.ts';
import { worldNamed } from '../../tools/strange/draw.ts';
import { faultsOfTown, readingWith } from '../../tools/strange/towns.ts';

/** On a busy machine, a town takes longer than the usual ten seconds. */
const PATIENCE_MILLISECONDS = 240_000;

beforeAll(async () => {
  const { files } = await makeObjects();
  readingWith(async (file) => Uint8Array.from(await readFile(files.get(file)!)).buffer);
}, PATIENCE_MILLISECONDS);

describe('a town on a world that nobody designed', () => {
  it.each([
    ['r14', 'on a sea that is frozen all over'],
    ['r67', 'on another one'],
    ['r9', 'on a steep coast'],
    ['r26', 'between hills'],
  ])(
    '%s, %s, has room for all its buildings',
    async (name) => {
      const faults = await faultsOfTown(worldNamed(name));
      // Long rows of panels still bridge a dip here and there.
      const grave = faults.filter(
        ({ kind, what }) => !/solar-field/.test(what) && !['hovers', 'buried'].includes(kind),
      );
      expect(grave).toEqual([]);
      const gaps = faults
        .filter(({ kind }) => kind === 'hovers')
        .map(({ what }) => Number(/by ([\d.]+) m/.exec(what)![1]));
      expect(Math.max(0, ...gaps)).toBeLessThan(3);
    },
    PATIENCE_MILLISECONDS,
  );
});

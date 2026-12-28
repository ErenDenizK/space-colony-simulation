/** What three.js would ask the card for in the middle of a picture, and is told ahead instead. */

import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { dirname, join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { rememberUnpacking } from '../../src/view/unpacking.ts';

/** Names stand for numbers, so that a test can read which ones were told. */
const gl = new Proxy({}, { get: (_, name) => name }) as WebGL2RenderingContext;

describe('how the card reads images from memory', () => {
  it('is told to three.js as far as it would ask for it', () => {
    const told = new Map<unknown, number>();
    rememberUnpacking(gl, { pixelStorei: (name, value) => void told.set(name, value) });
    // Another version of three.js may ask for more, and then that picture would stand still again.
    const three = join(dirname(createRequire(import.meta.url).resolve('three')), 'three.module.js');
    const asked = [
      ...readFileSync(three, 'utf8').matchAll(/state\.getParameter\( _gl\.(UNPACK_\w+) \)/g),
    ].map(([, name]) => name!);
    expect(asked.length).toBeGreaterThan(0);
    expect([...told.keys()].sort()).toEqual([...new Set(asked)].sort());
    expect([...told.values()].every((value) => value === 0)).toBe(true);
  });
});

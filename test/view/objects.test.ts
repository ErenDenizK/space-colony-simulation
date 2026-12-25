/** The designed objects as the page gets them. */

import manifest from 'virtual:objects';
import { describe, expect, it } from 'vitest';
import { CATALOG } from '../../src/view/objects/catalog.ts';
import { MAX_LAMPS } from '../../src/view/objects/model.ts';

describe('every designed object', () => {
  it.each(Object.keys(manifest))('is complete: %s', (id) => {
    const entry = manifest[id]!;
    expect(entry.lamps.length).toBeLessThanOrEqual(MAX_LAMPS);
    for (const { room } of entry.windows) {
      const lit = entry.lamps.some((lamp) => lamp.room === room) || room === entry.outside;
      expect(lit).toBe(true);
    }
    // Every version is plainer than the one before, and the page can always draw something.
    entry.levels.forEach((level, i) => {
      if (i > 0) expect(level.error).toBeGreaterThan(entry.levels[i - 1]!.error);
      expect(level.length).toBeGreaterThan(0);
    });
    // Whoever sits on a bench may let the feet hang.
    expect(entry.low[1]).toBeLessThanOrEqual(id.startsWith('sitter') ? 0.3 : 0.01);
  });
});

describe('the catalog', () => {
  it.each(Object.entries(CATALOG))(
    'has a model for each version: %s',
    (_, { variants, create }) => {
      for (let variant = 0; variant < variants; variant += 1) {
        const model = create(variant);
        expect(model.width).toBeGreaterThan(0);
        expect(model.levels.length).toBeGreaterThan(0);
      }
    },
  );

  it('has a room with places for people behind the first window of a house', () => {
    for (let variant = 0; variant < CATALOG.house.variants; variant += 1) {
      const house = CATALOG.house.create(variant);
      expect(house.windows.length).toBeGreaterThan(0);
      expect(house.stands.length).toBeGreaterThanOrEqual(2);
    }
  });
});

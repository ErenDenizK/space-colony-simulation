/** The ship that people live in at first, as the page gets it: in pieces that belong together. */

import manifest from 'virtual:objects';
import { describe, expect, it } from 'vitest';
import { CATALOG, objectModel } from '../../src/view/objects/catalog.ts';
import {
  bedsOf,
  SHIP_OBJECTS,
  SHIP_SIZES,
  shipPieces,
  type ShipKind,
} from '../../src/view/objects/home-ship.ts';

const CABIN_PEOPLE = 5;

describe('the pieces of the ship', () => {
  it.each(Object.entries(SHIP_OBJECTS))('are all made: %s', (kind, ids) => {
    expect(CATALOG[kind as ShipKind].variants).toBe(ids.length);
    for (const id of ids) expect(manifest[id], id).toBeDefined();
  });

  it.each(SHIP_SIZES)('make a ship for %s with one door and a lamp for each cabin', (size) => {
    const models = shipPieces(size).map(({ kind, variant }) => objectModel(kind, variant));
    // The wings of the largest ship have a door of their own.
    expect(models.filter(({ door }) => door)).toHaveLength(size === 200 ? 2 : 1);
    if (size === 12) return;
    const cabins = shipPieces(size).filter(({ kind }) => kind === 'home-ship-cabins');
    const lamps = cabins.flatMap(({ kind, variant }) => objectModel(kind, variant).lamps);
    expect(lamps.length * CABIN_PEOPLE).toBe(bedsOf(size));
  });

  it('show a window for every lamp of a cabin, also once the cloth is old', () => {
    for (const id of SHIP_OBJECTS['home-ship-cabins']) {
      const { lamps, windows } = manifest[id]!;
      lamps.forEach(({ room }, slot) => {
        expect(room).toBe(slot);
        expect(windows.some((window) => window.room === room)).toBe(true);
      });
    }
  });

  it('stay where they are when they change', () => {
    const [full, empty] = [shipPieces(80), shipPieces(80, { unloaded: 1, worn: true })];
    expect(empty.map(({ kind, at }) => [kind, at])).toEqual(full.map(({ kind, at }) => [kind, at]));
    expect(empty.map(({ variant }) => variant)).not.toEqual(full.map(({ variant }) => variant));
    // Nothing is drawn for a load that is gone from below the smallest ship.
    expect(shipPieces(12, { unloaded: 1 }).map(({ kind }) => kind)).toEqual(['home-ship']);
  });
});

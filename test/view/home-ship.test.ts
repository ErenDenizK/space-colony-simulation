/** The ship that people live in at first, as the page gets it: in pieces that belong together. */

import manifest from 'virtual:objects';
import { describe, expect, it } from 'vitest';
import { peopleIn, windowsByCabin } from '../../objects/src/objects/home-ship/plan.ts';
import { deriveFooting } from '../../src/core/planet/footing.ts';
import { derivePlanet } from '../../src/core/planet/physics.ts';
import { PRESETS } from '../../src/core/planet/presets.ts';
import { blastsOf, shipWays } from '../../src/view/landing.ts';
import { CATALOG, objectModel } from '../../src/view/objects/catalog.ts';
import {
  bedsOf,
  isCabins,
  SHIP_OBJECTS,
  SHIP_SIZES,
  shipPieces,
  type ShipKind,
  type ShipSize,
} from '../../src/view/objects/home-ship.ts';
import { RAISED_ROW, raisedRow } from '../../src/view/raised.ts';
import type { Placement } from '../../src/view/settlement.ts';
import { settlingOf } from '../../src/view/settling.ts';
import { stretchesOf } from '../../src/view/ways.ts';

const { parameters } = PRESETS.find(({ id }) => id === 'mars')!;
const mars = deriveFooting(parameters, derivePlanet(parameters));

/** A ship in a town, as whoever places it writes it down. */
const standing = (size: ShipSize, [x, z] = [40, -10], heading = 0.7): Placement[] =>
  shipPieces(size).map(({ kind, variant, at: [right, up, ahead], heading: own }) => ({
    ...{ kind, variant, structure: null, scale: 1, up, y: up, heading: heading + own },
    x: x! + Math.cos(heading) * right + Math.sin(heading) * ahead,
    z: z! + Math.cos(heading) * ahead - Math.sin(heading) * right,
  }));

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
    expect(lamps.length * peopleIn('five')).toBe(bedsOf(size));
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

  it('know how much light each of their windows lets out', () => {
    const { variants } = CATALOG['home-ship-cabins'];
    for (let variant = 0; variant < variants; variant += 1) {
      const model = objectModel('home-ship-cabins', variant);
      expect(isCabins(model) && model.through).toHaveLength(model.windows.length);
    }
    // The windows of a model come cabin by cabin, in the order of the plan.
    const narrow = objectModel('home-ship-cabins', 1);
    const planned = windowsByCabin('narrow').flatMap((all, cabin) => all.map(() => cabin));
    expect(narrow.windows.map(({ room }) => room)).toEqual(planned);
    if (isCabins(narrow)) expect(Math.min(...narrow.through)).toBeCloseTo(1 / 3);
    expect(isCabins(objectModel('home-ship', 2))).toBe(false);
  });

  it('stay where they are when they change', () => {
    const [full, empty] = [shipPieces(80), shipPieces(80, { unloaded: 1, worn: true })];
    expect(empty.map(({ kind, at }) => [kind, at])).toEqual(full.map(({ kind, at }) => [kind, at]));
    expect(empty.map(({ variant }) => variant)).not.toEqual(full.map(({ variant }) => variant));
    // Nothing is drawn for a load that is gone from below the smallest ship.
    expect(shipPieces(12, { unloaded: 1 }).map(({ kind }) => kind)).toEqual(['home-ship']);
  });
});

describe('a ship in the town', () => {
  it('tells the shaders how high its upper pieces stand, and in which row of the lights', () => {
    for (const row of [0, 7, 1_023])
      for (const up of [0, 1.4, 9.7, 15.1]) {
        const packed = Math.fround(raisedRow(row, up));
        expect(Math.round(packed)).toBe(row);
        expect((packed - row) * RAISED_ROW).toBeCloseTo(up, 1);
      }
  });

  it('touches the ground with its hull alone', () => {
    const ship = standing(80);
    const settling = settlingOf(
      ship,
      () => ({ risen: 1, years: 1, neglect: 0, slope: [0, 0] }),
      mars,
    );
    expect(settling.pads).toHaveLength(1);
    expect(settling.doorsteps).toHaveLength(1);
    expect(settling.fresh).toHaveLength(ship.length);
  });

  it.each(SHIP_SIZES)('has blown a bowl into the ground below each engine: %s', (size) => {
    const ship = standing(size);
    const blasts = (years: number): ReturnType<typeof blastsOf> =>
      ship.flatMap((p) => blastsOf(p, years, mars));
    expect(blasts(0)).toHaveLength({ 12: 3, 36: 4, 80: 4, 200: 8 }[size]);
    for (const { x, z, halfWidth } of blasts(0)) {
      expect(Math.hypot(x - 40, z + 10)).toBeLessThan(size === 200 ? 36 : 14);
      // No two of them run into each other so far that one hole comes of it.
      const near = blasts(0).filter((one) => Math.hypot(one.x - x, one.z - z) < 1.5 * halfWidth);
      expect(near).toHaveLength(1);
    }
    // They lie sheltered below the ship, so they outlast its first years, and not a lifetime.
    for (const { left, soot = 0 } of blasts(3)) expect(Math.min(left, soot)).toBeGreaterThan(0.3);
    for (const { left, soot = 0 } of blasts(80)) expect(Math.max(left, soot)).toBeLessThan(0.1);
  });

  it.each(SHIP_SIZES)('has ways from its doors that fade out in the open: %s', (size) => {
    const ship = standing(size);
    const ways = shipWays(ship);
    const hulls = ship.flatMap(({ kind }, row) => (kind === 'home-ship' ? [row] : []));
    expect(new Set(ways.flatMap(({ ends }) => ends))).toEqual(new Set(hulls));
    const stretches = stretchesOf(ways, () => 1);
    for (const { from, to } of stretches)
      expect(Math.hypot(from[0] - to[0], from[1] - to[1])).toBeLessThan(3);
    // Whoever goes on goes another way, so the last steps are hardly trodden.
    const loads = ways.filter(({ ends }) => ends[0] === hulls[0]).map(({ used }) => used);
    expect(Math.min(...loads) / Math.max(...loads)).toBeLessThan(0.4);
    // Nobody walks before the ship is there.
    expect(stretchesOf(ways, () => 0)).toHaveLength(0);
  });
});

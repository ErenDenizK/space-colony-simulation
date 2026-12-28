/** The designed objects as the page gets them. */

import manifest from 'virtual:objects';
import { describe, expect, it } from 'vitest';
import { CATALOG, objectModel, type ObjectKind } from '../../src/view/objects/catalog.ts';
import { HOUSES } from '../../src/view/objects/homes.ts';
import { MAX_LAMPS } from '../../src/view/objects/model.ts';
import { RESIDENTS } from '../../src/view/objects/people.ts';
import { isTorn } from '../../src/view/objects/torn.ts';

/** Halls that people go into. */
const HALLS = [
  'water-plant',
  'oxygen-plant',
  'foundry',
  'workshop',
  'electronics-works',
  'staffed-electronics-works',
  'clinic',
  'school',
] as const satisfies readonly ObjectKind[];

const SMALL_AND_SEATED = `resident-${RESIDENTS.findIndex(
  ({ build, seated }) => build === 'small child' && seated,
)}`;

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
    // Whoever sits on a bench may let the feet hang, and so does a small child on any seat.
    const hangs = id.startsWith('sitter') || id === SMALL_AND_SEATED;
    // A bridge between two rafts lies on their decks, above the water.
    const isBridge = id.startsWith('raft-link');
    expect(entry.low[1]).toBeLessThanOrEqual(isBridge ? 0.6 : hangs ? 0.3 : 0.01);
  });
});

describe('the plainest meshes', () => {
  it('lie in one small file, so that nothing is ever missing', () => {
    const last = Object.keys(manifest).map((id) =>
      manifest[id]!.levels.findLast((level) => !isTorn(id, level))!,
    );
    expect(new Set(last.map(({ file }) => file)).size).toBe(1);
    // One after the other, without a gap.
    let next = 0;
    for (const { start, length } of last) {
      expect(start).toBe(next);
      next += length;
    }
    expect(next).toBeLessThan(600_000);
  });
});

describe('what moves', () => {
  const moving = Object.entries(manifest).filter(([, { joints }]) => joints);

  it.each(moving)('has motions that can be played: %s', (_, { joints, levels }) => {
    const { count, motions, file, bones } = joints!;
    expect(count).toBeGreaterThan(0);
    expect(count).toBeLessThanOrEqual(64);
    expect(levels.some((level) => level.file === file)).toBe(true);
    if (bones) expect(new Set(bones).size).toBe(count);
    let next = 0;
    for (const { first, moments, seconds } of Object.values(motions)) {
      expect(first).toBe(next);
      expect(seconds).toBeGreaterThan(0);
      next += moments + 1;
    }
  });

  it('has the motions that the town asks for', () => {
    const motionsOf = (kind: ObjectKind): string[] =>
      Object.keys(objectModel(kind).joints?.motions ?? {});
    expect(motionsOf('wind-turbine')).toContain('turn');
    expect(motionsOf('walker')).toEqual(expect.arrayContaining(['walk', 'stand']));
    expect(objectModel('walker').joints!.motions.walk!.meters).toBeGreaterThan(0.5);
    for (const kind of HALLS)
      for (let variant = 0; variant < CATALOG[kind].variants; variant += 1) {
        const { door, joints } = objectModel(kind, variant);
        expect(joints!.motions[door!.motion!]!.loops).toBe(false);
      }
  });
});

describe('homes with walls of thin rows', () => {
  const errorsOf = (variant: number): number[] =>
    objectModel('house', variant).levels.map(({ error }) => error);

  it('skip the mesh whose walls let the rooms shine through, and no other one', () => {
    HOUSES.forEach((id, variant) => {
      const all = manifest[id]!.levels.map(({ error }) => error);
      const isRows = id.startsWith('home-hull-');
      expect(all).toContain(0.5);
      expect(errorsOf(variant)).toEqual(isRows ? all.filter((error) => error !== 0.5) : all);
    });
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

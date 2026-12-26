import { describe, expect, it } from 'vitest';
import { recipes } from '../recipes/grown-crate';
import { grownOn, grownWorld } from '../src/homes/grown';

const YEAR = 365;
const from = (day: number, house: number | null = 7) => ({ day, house });

describe('how a house from the ship grows', () => {
  it('by the years that people lived in it, not by the date', () => {
    const family = Array.from({ length: 5 }, () => ({ homes: [from(0)], end: null }));
    const [first, second] = grownOn(7, family, 40 * YEAR);
    expect(first! / YEAR).toBeCloseTo(18 / 5);
    expect(second! / YEAR).toBeCloseTo(75 / 5);
    // One person needs five times as long.
    expect(grownOn(7, family.slice(1, 2), 40 * YEAR)).toEqual([18 * YEAR, null]);
  });

  it('not while it stands empty, and not after its people are gone', () => {
    const moved = { homes: [from(0), from(10 * YEAR, 3)], end: null };
    const heir = { homes: [from(30 * YEAR)], end: null };
    expect(grownOn(7, [moved], 40 * YEAR)).toEqual([null, null]);
    expect(grownOn(7, [moved, heir], 60 * YEAR)).toEqual([38 * YEAR, null]);
    const dead = { homes: [from(0)], end: { day: 12 * YEAR } };
    expect(grownOn(7, [dead], 40 * YEAR)).toEqual([null, null]);
    expect(grownOn(7, [], 40 * YEAR)).toEqual([null, null]);
  });

  it('with soil, ice, a wide roof, or cloth, as its world has it', () => {
    const mars = {
      ...{ gravity: 3.7, outsideBar: 0.006, kelvin: 210, milliSievertPerYear: 230 },
      ...{ floats: false, icy: false, dry: false },
    };
    expect(grownWorld(mars)).toBe('soil');
    expect(grownWorld({ ...mars, icy: true })).toBe('ice');
    expect(grownWorld({ ...mars, outsideBar: 0.9, icy: true })).toBe('windy');
    expect(grownWorld({ ...mars, outsideBar: 0.6, floats: true })).toBe('afloat');
    expect(new Set(recipes.map(({ id }) => id)).size).toBe(48);
  });
});

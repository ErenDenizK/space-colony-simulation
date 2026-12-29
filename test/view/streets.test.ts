import { describe, expect, it } from 'vitest';
import { changedBetween, touches } from '../../src/view/ground-map.ts';
import type { Placement } from '../../src/view/settlement.ts';
import { Streets } from '../../src/view/streets.ts';
import { nameOf } from '../../src/view/ways.ts';
import type { WornPath } from '../../src/view/paths.ts';

const house = (x: number, z: number): Placement => ({
  ...{ kind: 'house', variant: 0, x, y: 0, z, heading: 0, scale: 1, structure: 0 },
});
const homes = [house(0, 0), house(60, 0)];
const path = (...points: [number, number][]): WornPath => ({
  ...{ placement: 0, points: Float32Array.from(points.flat()), width: 1 },
});
const straight = [path([0, 4], [30, 4], [60, 4])];
const bent = [path([0, 4], [30, 14], [60, 4])];
const stand = (): number => 1;

/** How many people go over each piece that is shown, by its name. */
const loadsOf = (stretches: ReturnType<Streets['at']>): Map<string, number> =>
  new Map((stretches ?? []).map((one) => [nameOf(one), one.load]));

describe('a street that bends', () => {
  it('is there at once if nobody has seen it before, and else within a minute', () => {
    const streets = new Streets();
    streets.lay(homes, straight, stand);
    const old = loadsOf(streets.at(null));
    expect(old.size).toBeGreaterThan(0);
    expect(streets.at(5)).toBeNull();

    streets.lay(homes, bent, stand);
    // Nothing changes in the picture in which the town gets another plan.
    expect(streets.at(10)).toBeNull();
    const half = loadsOf(streets.at(40));
    for (const [name, load] of old) expect(half.get(name) ?? load).toBeLessThanOrEqual(load);
    expect(half.size).toBeGreaterThan(old.size);
    const now = loadsOf(streets.at(71));
    const wanted = new Streets();
    wanted.lay(homes, bent, stand);
    expect(now).toEqual(loadsOf(wanted.at(null)));
  });

  it('goes on from where it is if the town changes again before it is done', () => {
    const streets = new Streets();
    streets.lay(homes, straight, stand);
    const old = loadsOf(streets.at(null));
    streets.lay(homes, bent, stand);
    streets.at(0);
    const half = loadsOf(streets.at(30));
    streets.lay(homes, straight, stand);
    streets.at(30);
    const next = loadsOf(streets.at(33.1));
    for (const [name, load] of half) expect(Math.abs(next.get(name)! - load)).toBeLessThan(0.1);
    expect(loadsOf(streets.at(91))).toEqual(old);
  });

  it('takes its prints along', () => {
    const streets = new Streets();
    const shares = (): number[] => streets.inUse(stand).map(({ used }) => used);
    streets.lay(homes, straight, stand);
    streets.at(null);
    const before = shares();
    expect(new Set(before)).toEqual(new Set([1]));
    streets.lay(homes, bent, stand);
    streets.at(0);
    expect(shares().filter((used) => used === 1)).toHaveLength(before.length);
    streets.at(30);
    expect(new Set(shares())).toEqual(new Set([0.5]));
    streets.at(61);
    expect(shares()).toEqual(before);
  });
});

describe('the ground that is drawn anew', () => {
  const row = (x: number): number[] => [x, 0, x + 5, 0, 1, 1, 0, 0.37, 0, 0, 0, 0];
  const isDrawn = (areas: ReturnType<typeof changedBetween>, x: number): boolean =>
    areas.some((area) => touches(area, x, 0, 1));

  it('is only that around a piece of a street that has changed', () => {
    const town = [0, 100, 200, 300].map(row);
    expect(changedBetween(town, [...town], null)).toEqual([]);
    const areas = changedBetween(town, [...town.slice(0, 1), row(150), ...town.slice(1)], null);
    expect(isDrawn(areas, 152)).toBe(true);
    for (const x of [2, 102, 202, 302]) expect(isDrawn(areas, x)).toBe(false);
  });

  it('is also that where a piece has been', () => {
    const areas = changedBetween([0, 100, 200].map(row), [0, 200].map(row), null);
    expect(isDrawn(areas, 102)).toBe(true);
    expect(isDrawn(areas, 202)).toBe(false);
  });
});

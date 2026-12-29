import { describe, expect, it } from 'vitest';
import { objectModel } from '../../src/view/objects/catalog.ts';
import { Plot } from '../../src/view/plot.ts';
import type { Placement } from '../../src/view/settlement.ts';

const school: Placement = {
  ...{ kind: 'school', variant: 0, structure: 1 },
  ...{ x: 10, y: 0, z: -4, heading: 0.4, scale: 1 },
};
const { width, depth } = objectModel('school', 0);
const plot = new Plot(school);

/** A place beside the middle of the school, in meters to its right and ahead. */
const at = (right: number, ahead: number): [number, number] => [
  school.x + Math.cos(school.heading) * right + Math.sin(school.heading) * ahead,
  school.z - Math.sin(school.heading) * right + Math.cos(school.heading) * ahead,
];
/** A street with a corner every few meters. */
const street = (from: [number, number], to: [number, number]): [number, number][] =>
  Array.from({ length: 21 }, (_, i) => [
    from[0] + ((to[0] - from[0]) * i) / 20,
    from[1] + ((to[1] - from[1]) * i) / 20,
  ]);
/** Whether any part of a way lies on the plot. */
const crosses = (way: readonly (readonly [number, number])[]): boolean =>
  way.slice(1).some(([x, z], i) => {
    const [fromX, fromZ] = way[i]!;
    return Array.from({ length: 50 }, (_, k) => k / 49).some((share) =>
      plot.holds([fromX + share * (x - fromX), fromZ + share * (z - fromZ)], 0.35),
    );
  });

describe('a street where somebody builds', () => {
  const across = street(at(1, -30), at(1, 30));

  it('goes around the building, and stays where it was everywhere else', () => {
    expect(crosses(across)).toBe(true);
    const bent = plot.passedBy(across);
    expect(crosses(bent)).toBe(false);
    const outside = across.filter((place) => !plot.holds(place));
    expect(bent.filter((place) => outside.includes(place as [number, number]))).toEqual(outside);
  });

  it('takes the shorter side, in both directions', () => {
    const length = (way: readonly (readonly [number, number])[]): number =>
      way.slice(1).reduce((sum, [x, z], i) => sum + Math.hypot(x - way[i]![0], z - way[i]![1]), 0);
    const bent = plot.passedBy(across);
    const back = plot.passedBy(across.toReversed());
    expect(length(bent) - length(across)).toBeLessThan(width);
    expect(length(back)).toBeCloseTo(length(bent), 6);
  });

  it('stays as it is when it only passes, or leads to the door', () => {
    const beside = street(at(-30, depth / 2 + 1), at(30, depth / 2 + 1));
    expect(plot.passedBy(beside)).toEqual(beside);
    const toTheDoor = street(at(0, 30), at(0, 0));
    expect(plot.passedBy(toTheDoor)).toEqual(toTheDoor);
  });

  it('shares its corners along the edge with other streets', () => {
    const corners = (way: readonly (readonly [number, number])[]): Set<string> =>
      new Set(plot.passedBy(way).map(([x, z]) => `${x.toFixed(6)} ${z.toFixed(6)}`));
    const [one, other] = [corners(across), corners(street(at(2, -30), at(1.5, 30)))];
    expect([...one].filter((corner) => other.has(corner)).length).toBeGreaterThan(5);
  });
});

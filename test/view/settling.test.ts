import { describe, expect, it } from 'vitest';
import { deriveFooting, type Footing } from '../../src/core/planet/footing.ts';
import { generatePlanet } from '../../src/core/planet/generate.ts';
import { derivePlanet } from '../../src/core/planet/physics.ts';
import { PRESETS } from '../../src/core/planet/presets.ts';
import { objectModel } from '../../src/view/objects/catalog.ts';
import type { Placement } from '../../src/view/settlement.ts';
import { driftAfter, padLift, settlingOf, stoneInWind, treadOf } from '../../src/view/settling.ts';

const footings = [...PRESETS, ...Array.from({ length: 200 }, (_, i) => generatePlanet(i + 1))].map(
  ({ id, parameters }) => ({ id, footing: deriveFooting(parameters, derivePlanet(parameters)) }),
);
const home: Placement = {
  ...{ kind: 'house', variant: 0, x: 40, y: 0, z: -25, heading: 0.7, scale: 1 },
  structure: 0,
};
const always = { risen: 1, neglect: 0, slope: [0, 0] } as const;
const settled = (footing: Footing, neglect: number): ReturnType<typeof settlingOf> =>
  settlingOf([home], () => ({ risen: 1, years: 30, neglect, slope: [0.1, 0] }), footing);

describe('what settles around things', () => {
  it('is never a drift where no wind moves the ground', () => {
    const calm = footings.filter(({ footing }) => footing.windReach <= 0.25);
    expect(calm.length).toBeGreaterThan(5);
    for (const { id, footing } of calm)
      for (const { grown, buried } of settled(footing, 1).obstacles)
        expect([grown, buried], id).toEqual([0, 0]);
  });

  it('is heaped by people only where the wind brings nothing', () => {
    for (const { id, footing } of footings) {
      const { banked } = settled(footing, 0).obstacles[0]!;
      if (footing.windReach === 0) expect(banked, id).toBeGreaterThan(0.6);
      if (driftAfter(Infinity, footing) === 1) expect(banked, id).toBe(0);
    }
  });

  it('lies around a stone on all sides without air, and in the lee where the wind blows', () => {
    const stone: Placement = { ...home, kind: 'boulder', structure: null };
    for (const { id, footing } of footings) {
      const [lies] = settlingOf([stone], () => ({ ...always, years: Infinity }), footing).obstacles;
      expect(stoneInWind(stone, objectModel('boulder', 0), footing), id).toEqual(lies);
      if (footing.windReach > 0) expect(lies!.banked, id).toBe(0);
      else expect([lies!.banked > 0, lies!.grown], id).toEqual([true, 0]);
    }
  });

  it('leaves no deep trench with a high rim where wind fills it', () => {
    for (const { id, footing } of footings) {
      const { depth, rim } = treadOf(footing);
      expect(depth, id).toBeGreaterThan(0);
      // Before a window, a wall higher than a hand is long looks like a ditch.
      if (driftAfter(Infinity, footing) === 1) expect(depth + rim, id).toBeLessThan(0.19);
      expect(depth + rim, id).toBeLessThan(0.52);
    }
  });

  it('knows every door, and how much people still use it', () => {
    const { footing } = footings[0]!;
    expect(settled(footing, 0).doorsteps.map(({ used }) => used)).toEqual([1]);
    expect(settled(footing, 1).doorsteps.map(({ used }) => used)).toEqual([0]);
  });

  it('puts a thing on a slope on level ground that ends in a bank', () => {
    const { pads } = settled(footings[0]!.footing, 0);
    // The ground rises by 0.1 along x, so all below the house comes to the height of its middle.
    expect(padLift(pads, home.x + 3, home.z)).toBeCloseTo(-0.3, 5);
    expect(padLift(pads, home.x - 3, home.z)).toBeCloseTo(0.3, 5);
    expect(padLift(pads, home.x + 25, home.z)).toBe(0);
  });
});

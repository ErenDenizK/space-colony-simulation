import { BoxGeometry, BufferGeometry, Float32BufferAttribute, Uint8BufferAttribute } from 'three';
import { describe, expect, it } from 'vitest';
import { deriveFooting, type Footing } from '../../src/core/planet/footing.ts';
import { generatePlanet } from '../../src/core/planet/generate.ts';
import { derivePlanet } from '../../src/core/planet/physics.ts';
import { PRESETS } from '../../src/core/planet/presets.ts';
import { footOf, wallEndsOf } from '../../src/view/foot.ts';
import { objectModel } from '../../src/view/objects/catalog.ts';
import { FINISH, type ObjectModel } from '../../src/view/objects/model.ts';
import type { Placement } from '../../src/view/settlement.ts';
import {
  driftAfter,
  padLift,
  settlingOf,
  stoneInWind,
  tracesAfter,
  treadOf,
} from '../../src/view/settling.ts';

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

  it('levels the ground of two neighbors on a slope without adding them up', () => {
    const { footing } = footings[0]!;
    const [s, c] = [Math.sin(home.heading), Math.cos(home.heading)];
    const { depth } = objectModel('house', 0);
    // One stands a meter behind the other, and the ground rises from one to the other.
    const next: Placement = {
      ...home,
      structure: 1,
      x: home.x + s * (depth + 1),
      z: home.z + c * (depth + 1),
    };
    const slope = [0.3 * s, 0.3 * c] as const;
    const { pads } = settlingOf(
      [home, next],
      () => ({ risen: 1, years: 30, neglect: 0, slope }),
      footing,
    );
    for (const { x, z } of [home, next])
      for (const ahead of [-0.45, 0, 0.45]) {
        const [dx, dz] = [s * ahead * depth, c * ahead * depth];
        const ground = slope[0] * dx + slope[1] * dz + padLift(pads, x + dx, z + dz);
        expect(Math.abs(ground - pads[0]!.sunk)).toBeLessThan(0.25);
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

  it('is trodden more where prints last longer', () => {
    const { footing } = footings[0]!;
    const walks = [0.05, 0.5, 5, 50, 5000].map(
      (printDays) => treadOf({ ...footing, printDays }).walks,
    );
    expect(walks).toEqual([...walks].sort((a, b) => a - b));
    // After that, new feet wipe out old prints, however calm the world is.
    expect(walks[3]).toBe(walks[4]);
  });

  it('loses prints first, then the bowls before the steps, and then the ways', () => {
    for (const { id, footing } of footings) {
      let before = tracesAfter(-5, footing);
      expect(before, id).toEqual({ prints: 1, bowl: 1, way: 1 });
      for (let years = 0.25; years < 200; years += 0.25) {
        const now = tracesAfter(years, footing);
        expect(now.bowl, id).toBeLessThanOrEqual(now.way);
        // Nothing jumps from one time to the next at which the ground is drawn.
        for (const what of ['bowl', 'way'] as const) {
          expect(now[what], id).toBeLessThanOrEqual(before[what]);
          expect(before[what] - now[what], id).toBeLessThan(0.15);
        }
        before = now;
      }
    }
    // Where a print outlasts a century, so does the town's net of ways.
    const calm = footings.filter(({ footing }) => footing.printDays > 1e6);
    expect(calm.length).toBeGreaterThan(0);
    for (const { id, footing } of calm)
      expect(tracesAfter(100, footing).bowl, id).toBeGreaterThan(0.95);
  });

  it('knows every door, and how much people still use it', () => {
    const { footing } = footings[0]!;
    expect(settled(footing, 0).doorsteps.map(({ used }) => used)).toEqual([1]);
    expect(settled(footing, 1).doorsteps.map(({ used }) => used)).toEqual([0]);
  });

  it('puts a thing on a slope on level ground that ends in a bank', () => {
    const { pads } = settled(footings[0]!.footing, 0);
    // The ground rises by 0.1 along x, so all below the house comes to the height of its middle, and
    // the house has sunk into that a little.
    const sunk = padLift(pads, home.x, home.z);
    expect(sunk).toBeGreaterThan(0.01);
    expect(sunk).toBeLessThan(0.15);
    expect(padLift(pads, home.x + 3, home.z)).toBeCloseTo(sunk - 0.3, 5);
    expect(padLift(pads, home.x - 3, home.z)).toBeCloseTo(sunk + 0.3, 5);
    expect(padLift(pads, home.x + 25, home.z)).toBe(0);
  });
});

describe('a wall that runs out into the ground', () => {
  /** A block of 6 m by 4 m, with a wall of earth before it that falls to the ground at x = 6. */
  const model = (finish: number): ObjectModel => {
    const block = new BoxGeometry(6, 3, 4).translate(0, 1.5, 0).toNonIndexed();
    const wall = [-3, 0, 2, 6, 0, 2, -3, 2.5, 2];
    const position = [...block.getAttribute('position').array, ...wall];
    const count = position.length / 3;
    const paint = Array.from({ length: count }, (_, i) => [0, 0, 0, i < count - 3 ? 0 : finish]);
    const geometry = new BufferGeometry()
      .setAttribute('position', new Float32BufferAttribute(position, 3))
      .setAttribute('paint', new Uint8BufferAttribute(paint.flat(), 4, true))
      .setIndex(Array.from({ length: count }, (_, i) => i));
    return { width: 12, depth: 4, height: 3, levels: [{ mesh: { geometry } }] } as never;
  };

  it('has an end that sand can find, if it is made of earth', () => {
    const earth = model(FINISH.earth);
    expect(footOf(earth)!.across[1]).toBeLessThan(5);
    expect(wallEndsOf(earth)).toEqual([[6, 2]]);
    expect(wallEndsOf(model(FINISH.solid))).toEqual([]);
  });
});

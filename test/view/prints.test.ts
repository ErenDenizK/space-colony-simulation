/** The prints of boots and wheels on the ground near the eye. */

import { describe, expect, it } from 'vitest';
import type { Footing } from '../../src/core/planet/footing.ts';
import { RandomStream } from '../../src/core/random.ts';
import { doorstepOf } from '../../src/view/doors.ts';
import {
  changedWalks,
  printsOf,
  walksOf,
  type KnownTracks,
  type Walk,
} from '../../src/view/prints.ts';
import type { Placement } from '../../src/view/settlement.ts';

const footing: Footing = {
  loose: 1,
  frozen: 0,
  wet: 0,
  liquid: null,
  snow: 0,
  crusted: 0,
  sinkMillimeters: 14,
  printDays: 4000,
  windReach: 1,
  rippleMeters: 0.1,
  grainMillimeters: 0.1,
  holdsEdges: 0.5,
  clings: 0.5,
};

/** Ways through a town: some pass the tile, some end in it, and some never come close. */
function walks(): Walk[] {
  const random = new RandomStream('ways');
  return Array.from({ length: 60 }, (_, i) => ({
    key: `${i}`,
    points: Array.from({ length: 2 + (i % 4) }, (): [number, number] => [
      random.between(-300, 300),
      random.between(-300, 300),
    ]),
    walkers: 1 + (i % 9),
    spread: random.between(0.35, 1.2),
    rover: i % 5 === 0,
    faded: 0,
  }));
}

describe('prints in a tile', () => {
  it('are the same as if those of the whole town had been worked out', () => {
    const everything = printsOf(walks(), footing, { x: 0, y: 0, z: 1000 });
    for (const tile of [
      { x: 20, y: -30, z: 62 },
      { x: -110, y: 85, z: 12 },
    ]) {
      const near = printsOf(walks(), footing, tile);
      const [spots, presses]: number[][] = [[], []];
      for (let i = 0; i < everything.spots.length; i += 4) {
        const [x, z] = [everything.spots[i]!, everything.spots[i + 1]!];
        if (Math.max(Math.abs(x - tile.x), Math.abs(z - tile.y)) > tile.z + 1) continue;
        spots!.push(...everything.spots.slice(i, i + 4));
        presses!.push(...everything.presses.slice(i, i + 4));
      }
      expect(near.spots.length).toBeGreaterThan(400);
      expect(near.spots).toEqual(spots);
      expect(near.presses).toEqual(presses);
    }
  });

  it('stay as they are when others move in', () => {
    const tile = { x: 20, y: -30, z: 62 };
    const [first, ...others] = walks();
    const before = printsOf(others, footing, tile);
    const after = printsOf([first!, ...others], footing, tile);
    // Boots come after all wheels, so what is new lies in between.
    const presses = new Set(after.presses);
    expect(before.presses.filter((one) => !presses.has(one))).toEqual([]);
  });

  it('are the same whether or not the tracks of earlier walks are kept', () => {
    const tile = { x: 20, y: -30, z: 62 };
    const [first, second, third, ...others] = walks();
    const known: KnownTracks = new Map();
    printsOf([first!, second!, ...others], footing, tile, known);
    const now = [{ ...second!, walkers: second!.walkers + 2 }, third!, ...others];
    expect(printsOf(now, footing, tile, known)).toEqual(printsOf(now, footing, tile));
    expect(known.has(first!.key)).toBe(false);
  });

  it('differ from each other, left and right, and deeper under a load', () => {
    const { presses, spots } = printsOf(
      walks().filter(({ rover }) => !rover),
      footing,
      { x: 0, y: 0, z: 60 },
    );
    const feet = presses.filter((_, i) => i % 4 === 0);
    const depths = presses.filter((_, i) => i % 4 === 1);
    const lengths = spots.filter((_, i) => i % 4 === 3).map((half) => 2 * half);
    const left = feet.filter((foot) => foot > 0).length / feet.length;
    expect(left).toBeGreaterThan(0.45);
    expect(left).toBeLessThan(0.55);
    expect(feet.filter((foot) => Math.abs(foot) > 1).length).toBeGreaterThan(0.02 * feet.length);
    // A boot is about 30 cm long.
    expect(Math.min(...lengths)).toBeGreaterThan(0.24);
    expect(Math.max(...lengths)).toBeLessThan(0.36);
    expect(Math.max(...depths)).toBeGreaterThan(1.8 * Math.min(...depths));
  });

  it('gather on the ways and before the doors', () => {
    const home: Placement = {
      ...{ kind: 'house', variant: 0, x: 0, y: 0, z: 0, heading: 0.4, scale: 1 },
      structure: 0,
    };
    const door = doorstepOf(home)!;
    const points = Array.from({ length: 12 }, (_, i): [number, number] => [
      door.x + 4 * i * Math.sin(0.4),
      door.z + 4 * i * Math.cos(0.4),
    ]);
    const way = { ends: [0], points, used: 1, half: 0.3, loads: 0, gate: null };
    const count = (printDays: number, used: number): number[] => {
      const calm = { ...footing, printDays };
      const all = walksOf([{ what: home, used }], [{ what: way, used }], calm);
      const { spots } = printsOf(all, calm, { x: door.x, y: door.z, z: 25 });
      const near = [0, 0, 0];
      for (let i = 0; i < spots.length; i += 4) {
        const [x, z] = [spots[i]! - door.x, spots[i + 1]! - door.z];
        const along = x * Math.sin(0.4) + z * Math.cos(0.4);
        const aside = Math.abs(x * Math.cos(0.4) - z * Math.sin(0.4));
        if (Math.hypot(x, z) < 1.5) near[0]! += 1;
        if (along > 0 && aside < 1.5) near[1]! += 1;
        near[2]! += 1;
      }
      return near;
    };
    const [atDoor, onWay, all] = count(1000, 1) as [number, number, number];
    expect(onWay / all).toBeGreaterThan(0.5);
    // The ground before the door is 7 square meters of the 2500 in the tile.
    expect(atDoor / all).toBeGreaterThan(0.1);
    // Where rain wipes the ground every few hours, only the last walks are left.
    expect(count(0.05, 1)[2]).toBeLessThan(all / 3);
    expect(count(1000, 0)[2]).toBe(0);
  });

  it('are worked out again only for walks that have changed', () => {
    const before = walks();
    expect(changedWalks(before, walks())).toEqual([]);
    const now = walks().slice(1);
    now[5] = { ...now[5]!, walkers: 30 };
    const keys = changedWalks(before, now).map(({ key }) => key);
    expect(keys.sort()).toEqual(['0', '6', '6']);
  });
});

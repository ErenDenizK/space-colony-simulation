/** The prints of boots and wheels on the ground near the eye. */

import { describe, expect, it } from 'vitest';
import type { Footing } from '../../src/core/planet/footing.ts';
import { RandomStream } from '../../src/core/random.ts';
import { changedWalks, printsOf, type Walk } from '../../src/view/floor.ts';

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
  }));
}

describe('prints in a tile', () => {
  it('are the same as if those of the whole town had been worked out', () => {
    const everything = printsOf(walks(), footing, 0.9, { x: 0, y: 0, z: 1000 });
    for (const tile of [
      { x: 20, y: -30, z: 62 },
      { x: -110, y: 85, z: 12 },
    ]) {
      const near = printsOf(walks(), footing, 0.9, tile);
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
    const before = printsOf(others, footing, 0.9, tile);
    const after = printsOf([first!, ...others], footing, 0.9, tile);
    // Boots come after all wheels, so what is new lies in between.
    const presses = new Set(after.presses);
    expect(before.presses.filter((one) => !presses.has(one))).toEqual([]);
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

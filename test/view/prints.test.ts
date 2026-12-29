/** The prints of boots and wheels on the ground near the eye. */

import { describe, expect, it } from 'vitest';
import type { Footing } from '../../src/core/planet/footing.ts';
import { RandomStream } from '../../src/core/random.ts';
import { doorstepOf } from '../../src/view/doors.ts';
import { Tracks, walksOf, type Tile, type Walk } from '../../src/view/prints.ts';
import type { Placement } from '../../src/view/settlement.ts';
import { atOnce } from '../../src/view/work.ts';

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

function tracksFor(all: readonly Walk[], ...tiles: readonly Tile[]): Tracks {
  const tracks = new Tracks();
  tracks.setWalks(all, footing);
  for (const tile of tiles) atOnce(tracks.find(tile));
  return tracks;
}

/** The prints of each square that a tile touches. */
const listed = (tracks: Tracks, tile: Tile): { spots: Float32Array; presses: Float32Array }[] =>
  tracks.over(tile).map(({ spots, presses }) => ({ spots, presses }));

/** All prints within a tile. */
function printsOf(walks: readonly Walk[], ground: Footing, tile: Tile): Record<string, number[]> {
  const tracks = new Tracks();
  tracks.setWalks(walks, ground);
  atOnce(tracks.find(tile));
  const [spots, presses]: number[][] = [[], []];
  for (const square of tracks.over(tile))
    for (let i = 0; i < square.spots.length; i += 4) {
      const [x, z] = [square.spots[i]!, square.spots[i + 1]!];
      if (Math.max(Math.abs(x - tile.x), Math.abs(z - tile.y)) > tile.z) continue;
      spots!.push(...square.spots.slice(i, i + 4));
      presses!.push(...square.presses.slice(i, i + 4));
    }
  return { spots: spots!, presses: presses! };
}

describe('prints in a tile', () => {
  const tile = { x: 20, y: -30, z: 62 };

  it('are the same as if those of the whole town had been worked out', () => {
    const everything = tracksFor(walks(), { x: 0, y: 0, z: 1000 });
    for (const one of [tile, { x: -110, y: 85, z: 12 }]) {
      const near = listed(tracksFor(walks(), one), one);
      expect(near.reduce((sum, { spots }) => sum + spots.length, 0)).toBeGreaterThan(400);
      expect(near).toEqual(listed(everything, one));
    }
  });

  it('lie in their squares, and a younger one over an older one', () => {
    for (const { spots, tracks } of tracksFor(walks(), tile).over(tile)) {
      const [i, k] = [spots[0]!, spots[1]!].map((at) => Math.floor(at / 16));
      for (let at = 0; at < spots.length; at += 4) {
        expect(Math.floor(spots[at]! / 16)).toBe(i);
        expect(Math.floor(spots[at + 1]! / 16)).toBe(k);
      }
      const ages = tracks.map(({ age }) => age);
      expect(ages).toEqual(ages.toSorted((a, b) => b - a));
    }
  });

  it('stay as they are when others move in', () => {
    const [first, ...others] = walks();
    const before = printsOf(others, footing, tile);
    const after = new Set(printsOf([first!, ...others], footing, tile).presses);
    expect(before.presses!.filter((one) => !after.has(one))).toEqual([]);
  });

  it('are the same whether or not those of earlier walks and places are kept', () => {
    const beside = { x: 34, y: -24, z: 62 };
    const [first, second, third, ...others] = walks();
    const tracks = tracksFor([first!, second!, ...others], tile, { ...tile, z: 12 });
    const now = [{ ...second!, walkers: second!.walkers + 2 }, third!, ...others];
    tracks.setWalks(now, footing);
    for (const one of [tile, beside]) {
      atOnce(tracks.find(one));
      expect(listed(tracks, one)).toEqual(listed(tracksFor(now, one), one));
    }
  });

  it('are not looked for where nothing has changed', () => {
    const tracks = tracksFor(walks(), tile);
    const before = tracks.over(tile);
    tracks.setWalks(walks(), footing);
    expect(tracks.isWhole(tile)).toBe(true);
    expect([...tracks.find(tile)]).toEqual([]);
    const after = tracks.over(tile);
    expect(after).toHaveLength(before.length);
    expect(after.every((square, i) => square === before[i])).toBe(true);
    // One more far away, and only the squares there are others.
    const point = { ...walks()[0]!, key: 'new', points: [[70, 20] as const], rover: false };
    tracks.setWalks([...walks(), point], footing);
    expect(tracks.isWhole(tile)).toBe(false);
    atOnce(tracks.find(tile));
    const others = tracks.over(tile).filter((square) => !before.includes(square));
    expect(others.length).toBeGreaterThan(0);
    expect(others.length).toBeLessThan(5);
    expect(tracks.takeDropped()).toHaveLength(others.length);
  });

  it('stay as they were until all of the new ones are there', () => {
    const tracks = tracksFor(walks(), tile);
    const before = listed(tracks, tile);
    const now = walks().map((walk) => ({ ...walk, walkers: walk.walkers + 1 }));
    tracks.setWalks(now, footing);
    expect(tracks.isWhole(tile)).toBe(false);
    const search = tracks.find(tile);
    search.next();
    expect(listed(tracks, tile)).toEqual(before);
    // Others come while somebody still looks.
    tracks.setWalks(now.slice(1), footing);
    atOnce(search);
    atOnce(tracks.find(tile));
    expect(tracks.isWhole(tile)).toBe(true);
    expect(listed(tracks, tile)).toEqual(listed(tracksFor(now.slice(1), tile), tile));
  });

  it('differ from each other, left and right, and deeper under a load', () => {
    const { presses, spots } = printsOf(
      walks().filter(({ rover }) => !rover),
      footing,
      { x: 0, y: 0, z: 60 },
    );
    const feet = presses!.filter((_, i) => i % 4 === 0);
    const depths = presses!.filter((_, i) => i % 4 === 1);
    const lengths = spots!.filter((_, i) => i % 4 === 3).map((half) => 2 * half);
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
      const { spots = [] } = printsOf(all, calm, { x: door.x, y: door.z, z: 25 });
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

  it('tell which walks have changed, as they were and as they are', () => {
    const tracks = new Tracks();
    expect(tracks.setWalks(walks(), footing)).toBeNull();
    expect(tracks.setWalks(walks(), footing)).toEqual([]);
    const now = walks().slice(1);
    now[5] = { ...now[5]!, walkers: 30 };
    const keys = tracks.setWalks(now, footing)!.map(({ key }) => key);
    expect(keys.sort()).toEqual(['0', '6', '6']);
    expect(tracks.setWalks(now, { ...footing })).toBeNull();
  });
});

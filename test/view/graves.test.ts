import { describe, expect, it } from 'vitest';
import { layStones, Leaning, standAmong } from '../../src/view/graves.ts';
import { seenFrom, type Lookout } from '../../src/view/lookout.ts';

const lookout: Lookout = { x: 10, y: 0, z: -40, heading: 0.6, middle: { x: 130, y: 0, z: 130 } };
const stones = Array.from({ length: 240 }, (_, i) => ({
  day: 300 + i * 40,
  size: i % 9 ? 1 : 0.6,
}));
/** Houses in rows across the whole view, from the edge of the town on. */
const homes = Array.from({ length: 90 }, (_, i) => {
  const [right, ahead] = [(i % 10) * 26 - 117, 62 + Math.floor(i / 10) * 30];
  return {
    x: lookout.x + Math.sin(0.6) * ahead - Math.cos(0.6) * right,
    z: lookout.z + Math.cos(0.6) * ahead + Math.sin(0.6) * right,
  };
});
const outside = (x: number, z: number, radius: number): boolean =>
  homes.every((home) => Math.hypot(home.x - x, home.z - z) > radius + 5);

describe('the field of stones', () => {
  it('lies in sight of the heap, in front of an open town', () => {
    const placed = layStones(
      stones,
      lookout,
      1,
      () => true,
      () => 0,
      'test',
    );
    expect(placed).toHaveLength(stones.length);
    for (const { x, z } of placed) {
      const [dx, dz] = [x - lookout.x, z - lookout.z];
      const ahead = dx * Math.sin(0.6) + dz * Math.cos(0.6);
      expect(ahead).toBeGreaterThan(seenFrom(lookout, 1));
      expect(ahead).toBeLessThan(140);
    }
  });

  it('never leaves two stones in one place, or one at a door', () => {
    const placed = layStones(stones, lookout, 1, outside, () => 0, 'test');
    expect(placed.length).toBeGreaterThan(100);
    placed.forEach((a, i) => {
      expect(outside(a.x, a.z, 5)).toBe(true);
      for (const b of placed.slice(i + 1))
        expect(Math.hypot(a.x - b.x, a.z - b.z)).toBeGreaterThan(1.5);
    });
  });

  it('keeps out of the reach of a storm, as long as there is other room', () => {
    /** Low ground in front of the heap, where the field would lie otherwise. */
    const seaward = (far: number) => (x: number, z: number) =>
      (x - lookout.x) * Math.sin(0.6) + (z - lookout.z) * Math.cos(0.6) < far;
    const field = (count: number, flooded?: (x: number, z: number) => boolean) =>
      layStones(
        stones.slice(0, count),
        lookout,
        1,
        () => true,
        () => 0,
        'test',
        240,
        flooded,
      );
    const near = field(240).map(
      ({ x, z }) => (x - lookout.x) * Math.sin(0.6) + (z - lookout.z) * Math.cos(0.6),
    );
    const shore = (Math.min(...near) + Math.max(...near)) / 2;
    const isLow = seaward(shore);
    const dry = field(240, isLow);
    expect(dry).toHaveLength(240);
    expect(dry.filter(({ x, z }) => seaward(shore - 0.2)(x, z))).toEqual([]);
    // Where everything lies low, the dead are buried all the same, and a stone keeps its place for good.
    expect(field(240, () => true)).toHaveLength(240);
    expect(field(20, isLow)).toEqual(dry.slice(0, 20));
  });

  it('leans further with every quake, and never upright again', () => {
    const placed = layStones(
      stones,
      lookout,
      1,
      () => true,
      () => 0,
      'test',
    );
    const quakes = Array.from({ length: 12 }, (_, i) => ({
      day: 700 * i + 350,
      weight: 1 + (i % 2),
    }));
    const leaning = new Leaning(placed, quakes, 3.7, 'test');
    placed.forEach(({ roll = 0, from = 0 }, i) => {
      let before = Math.abs(roll);
      for (let day = 0; day < 10_000; day += 170) {
        const lean = Math.abs(roll + leaning.at(i, day));
        expect(lean).toBeGreaterThanOrEqual(before - 1e-9);
        if (day < from) expect(lean).toBeCloseTo(Math.abs(roll), 9);
        before = lean;
      }
      expect(before).toBeLessThanOrEqual(0.2001);
    });
    expect(Math.abs(placed[0]!.roll! + leaning.at(0, 10_000))).toBeGreaterThan(0.19);
  });

  it('is not there where the ground does not carry it', () => {
    expect(
      layStones(
        stones,
        lookout,
        1,
        () => false,
        () => 0,
        'test',
      ),
    ).toEqual([]);
  });

  it('has a place to stand from which one sees stones and the town behind them', () => {
    const town = homes.map(({ x, z }) => ({ x, y: 4, z }));
    const flat = (): number => 0;
    const placed = layStones(stones, lookout, 1, outside, flat, 'test');
    // A bank of soil hides the town from whoever stands before the first row.
    const bank = (x: number, z: number): number => {
      const ahead =
        (x - lookout.x) * Math.sin(lookout.heading) + (z - lookout.z) * Math.cos(lookout.heading);
      return 6 * Math.exp(-(((ahead - 50) / 8) ** 2));
    };
    for (const ground of [flat, bank]) {
      const { eye, target } = standAmong(placed, town, lookout, 1, ground)!;
      const away = placed.map((stone) => Math.hypot(stone.x - eye[0], stone.z - eye[2]));
      expect(Math.min(...away)).toBeGreaterThan(2);
      expect(Math.min(...away)).toBeLessThan(4);
      const toTown = [target[0] - eye[0], target[2] - eye[2]] as const;
      const before = placed.filter(
        ({ x, z }) => (x - eye[0]) * toTown[0] + (z - eye[2]) * toTown[1] > 0,
      );
      expect(before.length).toBeGreaterThan(10);
    }
    expect(standAmong(placed.slice(0, 2), town, lookout, 1, flat)).toBeNull();
  });
});

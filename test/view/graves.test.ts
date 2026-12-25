import { describe, expect, it } from 'vitest';
import { layStones } from '../../src/view/graves.ts';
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
});

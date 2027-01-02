/** The map of what stands in the water around a town. */

import { describe, expect, it } from 'vitest';
import type { Placement } from '../../src/view/settlement.ts';
import { STANDING_FAR, STANDING_HALF } from '../../src/view/shaders/sea-standing.ts';
import type { Lay } from '../../src/view/shore.ts';
import {
  drawStanding,
  offSide,
  STANDING_SIZE,
  standingIn,
  type Standing,
} from '../../src/view/sea-standing.ts';
import type { WorldData } from '../../src/view/world.ts';

const SEA_RADIUS = 6e6;
/** A world whose ground lies so many meters above the sea everywhere. */
function worldWith(above: number, sea = true): WorldData {
  const size = 8;
  const values = new Float32Array(size * size * 4);
  for (let i = 0; i < values.length; i += 4) values[i + 1] = above / (1 + Math.abs(above) / 3);
  const lay: Lay = { values, size, half: 1000, beach: 0.05, plane: [0, 0], beyond: [0, 0] };
  const world = { lay, sea: sea ? { heading: 0 } : null, seaRadius: SEA_RADIUS };
  return { ...world, frame: { distance: SEA_RADIUS } } as unknown as WorldData;
}
const placement = (kind: Placement['kind'], more: Partial<Placement>): Placement => ({
  ...{ kind, variant: 0, structure: null, x: 0, y: 0, z: 0, heading: 0, scale: 1 },
  ...more,
});
const standing = (more: Partial<Standing>): Standing => ({
  ...{ x: 0, z: 0, heading: 0, half: [1, 1], isBox: false, met: 1 },
  ...more,
});
const readAt = (values: Float32Array, x: number, z: number): number[] => {
  const on = (at: number): number =>
    Math.floor(((at + STANDING_HALF) / (2 * STANDING_HALF)) * STANDING_SIZE);
  const from = (on(z) * STANDING_SIZE + on(x)) * 4;
  return [...values.subarray(from, from + 4)];
};

describe('the distance to a side', () => {
  it('is that of a circle around a stone', () => {
    const stone = standing({ x: 10, z: -4, half: [2, 2] });
    expect(offSide(stone, 15, -4)[0]).toBeCloseTo(3);
    expect(offSide(stone, 13, 0)[0]).toBeCloseTo(3);
    expect(offSide(stone, 10, -4)[0]).toBeCloseTo(-2);
  });

  it('follows the heading of a box', () => {
    const bar = standing({ half: [4, 1], isBox: true, heading: Math.PI / 2 });
    // Turned by a quarter, it is long along z.
    expect(offSide(bar, 0, 6)[0]).toBeCloseTo(2);
    expect(offSide(bar, 3, 0)[0]).toBeCloseTo(2);
    expect(offSide(bar, 4, 8)[0]).toBeCloseTo(5);
    const slanted = standing({ half: [1, 5], isBox: true, heading: Math.PI / 4 });
    const bow = 7 / Math.SQRT2;
    expect(offSide(slanted, bow, bow)[0]).toBeCloseTo(2);
    expect(offSide(slanted, bow, -bow)[0]).toBeCloseTo(6);
  });

  it('comes with the way out', () => {
    const slanted = standing({ half: [1, 5], isBox: true, heading: Math.PI / 4 });
    const [, x, z] = offSide(slanted, 6, 6);
    expect(x).toBeCloseTo(Math.SQRT1_2);
    expect(z).toBeCloseTo(Math.SQRT1_2);
    const [, back, aside] = offSide(slanted, 2, -2);
    expect(back).toBeCloseTo(Math.SQRT1_2);
    expect(aside).toBeCloseTo(-Math.SQRT1_2);
  });
});

describe('the map', () => {
  it('holds distance, size, and the way out, and says "far" everywhere else', () => {
    const values = drawStanding([standing({ x: 20.25, z: 30.25, half: [2, 2] })]);
    const [off, size, x, z] = readAt(values, 25.25, 30.25);
    expect(off).toBeCloseTo(3);
    expect(size).toBeCloseTo(2);
    expect(x).toBeCloseTo(1);
    expect(z).toBeCloseTo(0);
    expect(readAt(values, -100, -100)).toEqual([STANDING_FAR, 0, 0, 0]);
  });

  it('goes by the nearer of two things', () => {
    const values = drawStanding([standing({ x: 0.25, z: 0.25 }), standing({ x: 6.25, z: 0.25 })]);
    expect(readAt(values, 2.25, 0.25)[2]).toBeCloseTo(1);
    expect(readAt(values, 4.25, 0.25)[2]).toBeCloseTo(-1);
    expect(readAt(values, 4.25, 0.25)[0]).toBeCloseTo(1);
  });
});

describe('what stands in the water', () => {
  it('is a stone in the surf, as wide as the surface cuts it', () => {
    const [stone] = standingIn([placement('boulder', { scale: 4, y: -1.2 })], [1], worldWith(-1));
    expect(stone!.half[0]).toBeLessThan(1.8);
    expect(stone!.half[0]).toBeGreaterThan(1.2);
  });

  it('is no stone on dry land, and none below the waves', () => {
    const stone = placement('boulder', { scale: 4, y: 3 });
    expect(standingIn([stone], [1], worldWith(3))).toEqual([]);
    expect(standingIn([{ ...stone, y: -4 }], [1], worldWith(-4))).toEqual([]);
  });

  it('is a breakwater, and nothing that is not there yet', () => {
    const bar = placement('breakwater', { x: 40 });
    const world = worldWith(-50);
    const [one] = standingIn([bar], [1], world);
    expect(one).toMatchObject({ isBox: true });
    expect(one!.half[0]).toBeGreaterThan(one!.half[1]);
    expect(standingIn([bar], [0], world)).toEqual([]);
  });

  it('hardly meets a wave behind a raft, and every wave before it', () => {
    const raft = placement('raft', {});
    const met = (z: number): number =>
      standingIn([raft, placement('skiff', { z })], [1, 1], worldWith(-50))[0]!.met;
    expect(met(25)).toBeLessThan(0.3);
    expect(met(90)).toBeGreaterThan(0.4);
    expect(met(-25)).toBe(1);
  });

  it('is nothing on a world without a sea', () => {
    const stone = placement('boulder', { scale: 4, y: -1.2 });
    expect(standingIn([stone], [1], worldWith(-1, false))).toEqual([]);
  });
});

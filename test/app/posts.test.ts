import { describe, expect, it } from 'vitest';
import { postOf } from '../../src/app/window/posts.ts';

describe('postOf', () => {
  it('looks the same way as the lookout, in degrees clockwise from north', () => {
    // Around y, zero looks south and a quarter turn looks east.
    const headingOf = (angle: number): number =>
      (postOf({ heading: angle, x: 0, z: 0, half: 50 }, 1.5).heading + 360) % 360;
    expect(headingOf(0)).toBeCloseTo(180);
    expect(headingOf(Math.PI / 2)).toBeCloseTo(90);
    expect(headingOf(-Math.PI / 2)).toBeCloseTo(270);
  });

  it('gives a town room, and neither loses itself in a camp nor in a city', () => {
    const sizeOf = (half: number, aspect = 1.5): number =>
      postOf({ heading: 0, x: 0, z: 0, half }, aspect).size;
    // The homes fit into the width of the picture.
    expect(sizeOf(80) * 1.5).toBeGreaterThan(160);
    expect(sizeOf(0)).toBe(sizeOf(10));
    expect(sizeOf(2000)).toBe(sizeOf(1000));
    // A tall window shows more of the ground, and not less of the town.
    for (const aspect of [0.5, 0.8, 1.2]) expect(sizeOf(60, aspect) * aspect).toBeGreaterThan(120);
  });

  it('has a place for a town without a lookout', () => {
    expect(postOf(null, 1.5).size).toBeGreaterThan(0);
  });
});

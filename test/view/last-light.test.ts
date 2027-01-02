import { describe, expect, it } from 'vitest';
import { horizonFrom, lastLightOn, type Watcher } from '../../src/view/last-light.ts';

/** An eye that looks north over a plain, with a ridge far behind it or before it. */
const over = (ground: (x: number, z: number) => number): Watcher => ({
  x: 0,
  y: 12,
  z: 0,
  heading: Math.PI,
  ground,
});
const WEST = -Math.PI / 2;
const plain = over(() => 0);
/** A long ridge of 300 m in the west, whose crest is 3 km away. */
const beside = over((x) => 300 * Math.max(0, 1 - Math.abs(x + 3000) / 800));

describe('the last light on the land', () => {
  it('lights a plain by the height of the star alone', () => {
    for (const share of [0.05, 0.1, 0.2])
      expect(lastLightOn(plain, WEST, share, 0.33)).toBeCloseTo(share, 1);
  });

  it('goes up to the crest of a ridge', () => {
    const foot = horizonFrom(beside, [0, 2, 0], WEST);
    const crest = horizonFrom(beside, [-3000, 302, 0], WEST);
    expect(foot).toBeCloseTo(Math.sin(Math.atan(298 / 3000)), 1);
    expect(crest).toBeLessThan(0);
  });

  it('needs a higher star below a ridge, and a lower one on slopes that face it', () => {
    expect(lastLightOn(beside, WEST, 0.1, 0.33)).toBeGreaterThan(0.1);
    // The land falls to the west, and so it looks at a star in the west.
    const facing = over((x) => x * 0.1);
    expect(lastLightOn(facing, WEST, 0.1, 0.33)).toBeLessThan(0.05);
  });

  it('asks for a higher star where the land should get more, and never for more than it may', () => {
    const heights = [0.02, 0.1, 0.2, 0.9].map((share) => lastLightOn(beside, WEST, share, 0.33));
    expect(heights).toEqual([...heights].sort((a, b) => a - b));
    expect(heights.at(-1)).toBe(0.33);
  });

  it('counts only land that the eye sees', () => {
    // A wall close to the eye hides a deep valley, which gets no light from a low star.
    const wall = (z: number): number => (z < -100 && z > -200 ? 80 : 0);
    const valley = (x: number, z: number): number => (z < -900 && Math.abs(x) < 900 ? -900 : 0);
    const both = lastLightOn(
      over((x, z) => wall(z) || valley(x, z)),
      WEST,
      0.1,
      0.33,
    );
    expect(both).toBeCloseTo(
      lastLightOn(
        over((_, z) => wall(z)),
        WEST,
        0.1,
        0.33,
      ),
      2,
    );
  });
});

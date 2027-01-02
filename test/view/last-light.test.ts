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
  it('leaves a plain everywhere at once, as the star sets', () => {
    for (const share of [0.1, 0.5, 0.9])
      expect(Math.abs(lastLightOn(plain, WEST, share))).toBeLessThan(0.05);
  });

  it('goes up to the crest of a ridge', () => {
    const foot = horizonFrom(beside, [0, 2, 0], WEST);
    const crest = horizonFrom(beside, [-3000, 302, 0], WEST);
    expect(foot).toBeCloseTo(Math.sin(Math.atan(298 / 3000)), 1);
    expect(crest).toBeLessThan(0);
  });

  it('leaves the land below a ridge before it leaves a plain', () => {
    expect(lastLightOn(beside, WEST, 0.5)).toBeGreaterThan(0.05);
    expect(lastLightOn(beside, -WEST, 0.5)).toBeLessThan(0.02);
  });

  it('asks for a higher star where more of the land should be lit', () => {
    const heights = [0.1, 0.3, 0.6, 0.9].map((share) => lastLightOn(beside, WEST, share));
    expect(heights).toEqual([...heights].sort((a, b) => a - b));
  });

  it('counts only land that the eye sees', () => {
    // A wall close to the eye hides a deep valley, which would have lost its light long ago.
    const wall = (z: number): number => (z < -100 && z > -200 ? 80 : 0);
    const valley = (x: number, z: number): number => (z < -900 && Math.abs(x) < 9000 ? -900 : 0);
    const open = over((x, z) => wall(z) || valley(x, z));
    expect(lastLightOn(open, WEST, 0.9)).toBeLessThan(0.05);
  });
});

import { describe, expect, it } from 'vitest';
import { horizonFrom, leavesLand, type Watcher } from '../../src/view/last-light.ts';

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
    for (const sine of leavesLand(plain, WEST)) expect(Math.abs(sine)).toBeLessThan(0.05);
  });

  it('goes up to the crest of a ridge', () => {
    const foot = horizonFrom(beside, [0, 2, 0], WEST);
    const crest = horizonFrom(beside, [-3000, 302, 0], WEST);
    expect(foot).toBeCloseTo(Math.sin(Math.atan(298 / 3000)), 1);
    expect(crest).toBeLessThan(0);
  });

  it('leaves the land below a ridge before it leaves a plain', () => {
    const middle = (all: number[]): number => all[all.length >> 1]!;
    expect(middle(leavesLand(beside, WEST))).toBeGreaterThan(0.05);
    expect(middle(leavesLand(beside, -WEST))).toBeLessThan(0.02);
  });

  it('counts only land that the eye sees', () => {
    // A wall close to the eye hides everything behind it.
    const walled = over((_, z) => (z < -100 && z > -200 ? 80 : 0));
    expect(leavesLand(walled, WEST).length).toBeLessThan(leavesLand(plain, WEST).length);
  });
});

import { Vector3 } from 'three';
import { describe, expect, it } from 'vitest';
import type { Wall } from '../../src/view/camera/camera.ts';
import { besideWall, riseAt, riseOver, STEPS } from '../../src/view/camera/over-roofs.ts';

const HOUSE: Wall = { x: 0, y: 0, z: 60, heading: 0.4, width: 16, height: 9, depth: 11 };

/** A straight way at an even height, over whatever stands in between. */
const way = (from: Vector3, to: Vector3): Vector3[] =>
  Array.from({ length: STEPS + 1 }, (_, k) => from.clone().lerp(to, k / STEPS));

describe('a flight over a town', () => {
  const low = way(new Vector3(0, 4, 0), new Vector3(0, 6, 120));

  it('keeps meters above a roof in its way', () => {
    const rise = riseOver(low, [HOUSE])!;
    low.forEach((at, k) => {
      if (besideWall(HOUSE, at) === 0) expect(at.y + rise[k]!).toBeGreaterThan(9 + 5);
    });
  });

  it('begins and ends where it was asked to, and never hops', () => {
    const rise = riseOver(low, [HOUSE])!;
    expect(rise[0]).toBe(0);
    expect(rise.at(-1)).toBe(0);
    const most = Math.max(...rise);
    for (let k = 1; k < rise.length; k += 1)
      expect(Math.abs(rise[k]! - rise[k - 1]!)).toBeLessThan(0.14 * most);
    expect(riseAt(rise, 0)).toBe(0);
    expect(riseAt(rise, 0.5)).toBeCloseTo(rise[STEPS / 2]!, 5);
    expect(riseAt(null, 0.5)).toBe(0);
  });

  it('never stops between two of its steps', () => {
    const rise = riseOver(low, [HOUSE])!;
    const speeds = Array.from(
      { length: 960 },
      (_, i) => (riseAt(rise, (i + 1) / 960) - riseAt(rise, i / 960)) * 960,
    );
    const most = Math.max(...speeds);
    for (let i = 1; i < speeds.length; i += 1)
      expect(Math.abs(speeds[i]! - speeds[i - 1]!)).toBeLessThan(0.05 * most);
  });

  it('goes over a hill that stands in its way', () => {
    const floorAt = (x: number, z: number): number => Math.max(0, 20 - Math.hypot(x, z - 60) * 0.8);
    const rise = riseOver(low, [], { floorAt })!;
    low.forEach((at, k) => expect(at.y + rise[k]!).toBeGreaterThan(floorAt(at.x, at.z) + 3));
    expect(rise[0]).toBe(0);
  });

  it('goes over what hangs in the air only in a town that floats', () => {
    const envelope = { ...HOUSE, y: 3, hangs: true };
    expect(riseOver(low, [envelope])).toBeNull();
    const rise = riseOver(low, [envelope], { isOverAll: true })!;
    expect(low[STEPS / 2]!.y + rise[STEPS / 2]!).toBeGreaterThan(3 + 9);
  });

  it('does not shoot up along a wall right before a window', () => {
    const beside = { ...HOUSE, z: 16, height: 30 };
    const rise = riseOver(low, [beside])!;
    const step = low[1]!.distanceTo(low[0]!);
    for (let k = 1; k < rise.length; k += 1)
      expect(Math.abs(rise[k]! - rise[k - 1]!)).toBeLessThan(1.8 * step);
    // An eye that hangs over the roofs already has nothing to wait for.
    const above = riseOver(low, [beside], { isUpAlready: true })!;
    expect(above[8]!).toBeGreaterThan(rise[8]!);
  });

  it('stays as it is over open ground, far above roofs, and below what hangs in the air', () => {
    expect(riseOver(low, [{ ...HOUSE, x: 80 }])).toBeNull();
    expect(riseOver(way(new Vector3(0, 90, 0), new Vector3(0, 90, 120)), [HOUSE])).toBeNull();
    expect(riseOver(low, [{ ...HOUSE, y: 30, hangs: true }])).toBeNull();
  });
});

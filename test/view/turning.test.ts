import { Vector3 } from 'three';
import { describe, expect, it } from 'vitest';
import { sideBetween, turnedLook } from '../../src/view/camera/turning.ts';

const DEGREE = Math.PI / 180;
/** A look along a heading, and a little down. */
const look = (heading: number, down = 12): Vector3 =>
  new Vector3(
    Math.sin(heading * DEGREE) * Math.cos(down * DEGREE),
    -Math.sin(down * DEGREE),
    Math.cos(heading * DEGREE) * Math.cos(down * DEGREE),
  );

describe('the look between two windows', () => {
  it('begins and ends where it should', () => {
    for (const heading of [20, 90, 178, 180, 200, 340]) {
      const [from, to] = [look(0), look(heading, 5)];
      const side = sideBetween(from, to);
      expect(turnedLook(from, to, 0, side).distanceTo(from)).toBeLessThan(1e-6);
      expect(turnedLook(from, to, 1, side).distanceTo(to)).toBeLessThan(1e-6);
    }
  });

  it('never looks at its feet, and turns evenly, also between opposite looks', () => {
    for (const heading of [170, 178, 180, 182]) {
      const [from, to] = [look(0), look(heading)];
      const side = sideBetween(from, to);
      let before = from;
      for (let i = 1; i <= 100; i += 1) {
        const now = turnedLook(from, to, i / 100, side);
        expect(now.y).toBeCloseTo(from.y, 5);
        expect(now.angleTo(before)).toBeLessThan(2 * DEGREE);
        before = now;
      }
    }
  });

  it('keeps its side while the looks still move a little', () => {
    const side = sideBetween(look(0), look(179));
    const [a, b] = [179, 181].map((heading) => turnedLook(look(0), look(heading), 0.5, side));
    expect(a!.angleTo(b!)).toBeLessThan(2 * DEGREE);
  });
});

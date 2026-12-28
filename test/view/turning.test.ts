import { Vector3 } from 'three';
import { describe, expect, it } from 'vitest';
import { clamp } from '../../src/core/math.ts';
import {
  apartNow,
  apartOver,
  flowingLook,
  flowOver,
  MOST_TURNING,
  paceOver,
  turnedLook,
} from '../../src/view/camera/turning.ts';

const DEGREE = Math.PI / 180;
/** A look along a heading, and a little down. */
const look = (heading: number, down = 12): Vector3 =>
  new Vector3(
    Math.sin(heading * DEGREE) * Math.cos(down * DEGREE),
    -Math.sin(down * DEGREE),
    Math.cos(heading * DEGREE) * Math.cos(down * DEGREE),
  );

/** How far two looks that do not move are apart. */
const apartOf = (from: Vector3, to: Vector3): number => apartOver([[from, to]])![0]!;

describe('the look between two windows', () => {
  it('begins and ends where it should', () => {
    for (const heading of [20, 90, 178, 180, 200, 340]) {
      const [from, to] = [look(0), look(heading, 5)];
      const apart = apartOf(from, to);
      expect(turnedLook(from, to, 0, apart).distanceTo(from)).toBeLessThan(1e-6);
      expect(turnedLook(from, to, 1, apart).distanceTo(to)).toBeLessThan(1e-6);
    }
  });

  it('never looks at its feet, and turns evenly, also between opposite looks', () => {
    for (const heading of [170, 178, 180, 182]) {
      const [from, to] = [look(0), look(heading)];
      const apart = apartOf(from, to);
      let before = from;
      for (let i = 1; i <= 100; i += 1) {
        const now = turnedLook(from, to, i / 100, apart);
        expect(now.y).toBeCloseTo(from.y, 5);
        expect(now.angleTo(before)).toBeLessThan(2 * DEGREE);
        before = now;
      }
    }
  });

  it('keeps its side while the looks still move a little', () => {
    const apart = apartOf(look(0), look(179));
    const [a, b] = [179, 181].map((heading) => turnedLook(look(0), look(heading), 0.5, apart));
    expect(a!.angleTo(b!)).toBeLessThan(2 * DEGREE);
  });

  it('never leaps where the looks pass half a turn on the way', () => {
    // Both homes face nearly the same way, but the eye sees each of them past the other.
    const pairs = Array.from({ length: 97 }, (_, k) => {
      const swung = 200 * Math.sin((Math.PI * k) / 96);
      return [look(0), look(10 + swung)] as const;
    });
    const apart = apartOver(pairs)!;
    let before = pairs[0]![0];
    pairs.forEach(([from, to], k) => {
      const now = turnedLook(from, to, k / 96, apart[k]!);
      expect(now.angleTo(before)).toBeLessThan(12 * DEGREE);
      before = now;
    });
  });

  it('goes on around the same side when the eye leaves its way in the middle', () => {
    let last = apartOf(look(0), look(170));
    for (let heading = 170; heading <= 300; heading += 10) {
      const now = apartNow(look(0), look(heading), last);
      expect(now - last).toBeLessThan(11 * DEGREE);
      last = now;
    }
    expect(last).toBeCloseTo(300 * DEGREE, 5);
  });

  it('takes the shorter way where a look is steep', () => {
    expect(apartOver([[look(0), look(90, 80)]])).toBeNull();
    expect(turnedLook(look(0), look(90, 80), 1, null).distanceTo(look(90, 80))).toBeLessThan(1e-6);
  });
});

describe('a turn that would whip the picture around', () => {
  /** It turns by 90 degrees within three steps. */
  const sharp = Array.from({ length: 97 }, (_, k) => look(30 * clamp(k - 40, 0, 3)));
  const flow = flowOver(sharp);
  const fastest = (looks: readonly Vector3[]): number =>
    Math.max(...looks.slice(1).map((one, k) => one.angleTo(looks[k]!)));

  it('becomes a soft one with the same ends', () => {
    const soft = sharp.map((one, k) => flowingLook(one, flow, k / 96, 1));
    expect(fastest(soft)).toBeLessThan(0.3 * fastest(sharp));
    expect(soft[0]!.distanceTo(sharp[0]!)).toBeLessThan(1e-6);
    expect(soft.at(-1)!.distanceTo(sharp.at(-1)!)).toBeLessThan(1e-6);
  });

  it('stays as it is once the eye is on another way', () => {
    sharp.forEach((one, k) =>
      expect(flowingLook(one, flow, k / 96, 0).distanceTo(one)).toBeLessThan(1e-6),
    );
  });

  it('takes as long as it needs to be slow enough', () => {
    const seconds = 8;
    paceOver(sharp, seconds).forEach((pace, k) => {
      const lasts = seconds / 96 / pace;
      expect(pace).toBeLessThanOrEqual(1);
      expect(sharp[k + 1]!.angleTo(sharp[k]!) / lasts).toBeLessThan(1.05 * MOST_TURNING);
    });
    expect([...paceOver([look(0), look(1), look(2)], seconds)]).toEqual([1, 1]);
  });
});

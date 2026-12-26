import { Vector3 } from 'three';
import { describe, expect, it } from 'vitest';
import { dayInSight } from '../../src/view/night.ts';

const RADIUS = 40_000;
const degrees = (angle: number): number => (angle * Math.PI) / 180;

/** What an eye sees of the day so many meters above the ground, where the star stands so high. */
function above(height: number, star: number, look = -90, half = 25): number {
  return dayInSight(
    {
      position: new Vector3(0, RADIUS + height, 0),
      // Toward the star, and so many degrees up from level.
      toward: new Vector3(Math.cos(degrees(look)), Math.sin(degrees(look)), 0),
      half: degrees(half),
    },
    new Vector3(Math.cos(degrees(star)), Math.sin(degrees(star)), 0),
    RADIUS,
  );
}

/** Angle between level and the horizon, in degrees, which is also how far the ground in sight reaches. */
const dip = (height: number): number => (Math.acos(RADIUS / (RADIUS + height)) * 180) / Math.PI;

describe('the day that an eye above a planet has in sight', () => {
  it('is all of it wherever the star is up, and wherever the eye looks', () => {
    for (const height of [0, 2, 900, 30_000, 400_000])
      for (const star of [6, 20, 60, 90])
        for (const look of [-90, -20, 10, 90, 170, 200]) expect(above(height, star, look)).toBe(1);
  });

  it('is none of it in the middle of the night, up to where the lit side comes around', () => {
    for (const height of [2, 900, 4_000, 30_000])
      for (const look of [-90, -45, 0, 90, 180]) expect(above(height, -85, look)).toBe(0);
    expect(above(2_000_000, -60)).toBe(1);
  });

  it('is half of it where the edge of the night lies on the horizon', () => {
    for (const height of [100, 4_000, 30_000]) {
      const horizon = dip(height);
      const toward = -horizon;
      expect(above(height, -horizon, toward)).toBeCloseTo(0.5, 1);
      expect(above(height, -horizon - 9, toward)).toBe(0);
      expect(above(height, -horizon + 6, toward)).toBeGreaterThan(0.99);
    }
  });

  it('is nothing for an eye that looks down on the night, though the day lies on its horizon', () => {
    // Seven kilometers up, 19 degrees behind the edge of the night, as in a view by lot.
    expect(dip(6600)).toBeGreaterThan(30);
    expect(above(6600, -19, -79)).toBeLessThan(0.05);
    expect(above(6600, -19, -30)).toBe(1);
    // It looks the other way.
    expect(above(6600, -19, -150)).toBe(0);
  });

  it('changes without a step while the eye turns, flies, or waits for the morning', () => {
    const never = (values: Iterable<number>, most: number): void => {
      let last: number | null = null;
      let least = 1;
      let all = 0;
      for (const now of values) {
        if (last !== null) expect(Math.abs(now - last)).toBeLessThan(most);
        [last, least, all] = [now, Math.min(least, now), Math.max(all, now)];
      }
      expect([least, all]).toEqual([0, 1]);
    };
    const walk = function* (from: number, to: number, see: (at: number) => number) {
      for (let i = 0; i <= 3000; i += 1) yield see(from + ((to - from) * i) / 3000);
    };
    for (const height of [3_000, 30_000]) {
      never(
        walk(-90, 90, (star) => above(height, star, -60)),
        0.03,
      );
      never(
        walk(-180, 180, (look) => above(height, 6 - dip(height), look)),
        0.03,
      );
    }
    never(
      walk(1, 14, (power) => above(Math.exp(power), -50, -70)),
      0.03,
    );
  });

  it('is nothing on a world without a star, and a number even below the ground', () => {
    const at = { toward: new Vector3(0, -1, 0), half: 0.4 };
    expect(dayInSight({ ...at, position: new Vector3(0, RADIUS * 3, 0) }, null, RADIUS)).toBe(0);
    const deep = { ...at, position: new Vector3(0, RADIUS - 50, 0) };
    expect(dayInSight(deep, new Vector3(0, 1, 0), RADIUS)).toBe(1);
    expect(dayInSight(deep, new Vector3(0, -1, 0), RADIUS)).toBe(0);
  });
});

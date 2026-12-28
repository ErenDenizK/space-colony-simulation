import { describe, expect, it } from 'vitest';
import { derivePlanet } from '../../src/core/planet/physics.ts';
import { PRESETS } from '../../src/core/planet/presets.ts';
import { DRY, HOLDS, showerClimate, Showers } from '../../src/core/planet/showers.ts';
import {
  dropsAbove,
  fallingNow,
  fallSpeed,
  hitsAbove,
  rippleSpeed,
  showerOf,
  thinnestOf,
  type RainFacts,
} from '../../src/view/rain.ts';

const EARTH: RainFacts = { gravity: 9.81, airDensity: 1.2, windMetersPerSecond: 5, light: 200 };
const TITAN: RainFacts = { gravity: 1.35, airDensity: 5.4, windMetersPerSecond: 0.6, light: 1 };

describe('showerOf', () => {
  it('lets the largest drops fall at about 9 m/s on Earth, and at under 2 on Titan', () => {
    const rain = showerOf({ rate: 20, minutes: 10 }, 'water', EARTH);
    expect(fallSpeed(rain.largestDiameter, rain)).toBeGreaterThan(8.5);
    expect(fallSpeed(rain.largestDiameter, rain)).toBeLessThan(10);
    const methane = showerOf({ rate: 20, minutes: 10 }, 'methane', TITAN);
    // Lorenz 1993: about 1.6 m/s.
    expect(fallSpeed(methane.largestDiameter, methane)).toBeGreaterThan(1.2);
    expect(fallSpeed(methane.largestDiameter, methane)).toBeLessThan(2);
  });

  it('has as many drops as it takes to bring down the rate', () => {
    for (const rate of [2, 20, 80]) {
      const rain = showerOf({ rate, minutes: 10 }, 'water', EARTH);
      let cubicMeters = 0;
      const step = rain.largestDiameter / 400;
      for (let d = step / 2; d < rain.largestDiameter; d += step)
        cubicMeters +=
          (Math.PI / 6) *
          d ** 3 *
          (dropsAbove(d - step / 2, rain) - dropsAbove(d + step / 2, rain)) *
          fallSpeed(d, rain);
      expect((cubicMeters * 3.6e6) / rate).toBeCloseTo(1, 1);
    }
  });

  it('draws no more drops than it may, and gives them one size from the first to the last', () => {
    const wet = { ...DRY, peak: 400, water: 5, part: 0.5, closes: 1 };
    const sizes = [1, 100, 400].map((rate) => {
      const rain = fallingNow({ ...wet, rate }, 'water', EARTH);
      const many = (meters: number): number => dropsAbove(meters, rain) * 5000;
      const thinnest = thinnestOf(rain, 0.2 * rain.largestDiameter, many, 20_000);
      expect(many(thinnest)).toBeLessThan(1.01 * 20_000);
      return thinnest;
    });
    expect(sizes[0]).toBeGreaterThan(0.2 * 0.0065);
    for (const size of sizes) expect(size).toBeCloseTo(sizes[0]!, 7);
    const drizzle = fallingNow({ ...wet, rate: 1, peak: 1 }, 'water', EARTH);
    expect(thinnestOf(drizzle, 0.003, (meters) => dropsAbove(meters, drizzle), 20_000)).toBe(0.003);
  });

  it('leaves water that runs off to the brim and then dries, and stops falling at once', () => {
    const during = showerOf({ rate: 80, minutes: 30 }, 'water', EARTH);
    const after = showerOf({ rate: 80, minutes: 30, since: 90 }, 'water', EARTH);
    expect(during.water).toBeGreaterThan(HOLDS);
    expect(after.water).toBeLessThan(HOLDS + 0.1);
    expect(after).toMatchObject({ rate: 0, shown: 0, closes: 0 });
    expect(hitsAbove(0, after)).toBe(0);
  });
});

describe('fallingNow', () => {
  it('keeps the size of the drops while a shower rises and fades', () => {
    const [weak, strong] = [1, 30].map((rate) =>
      fallingNow({ ...DRY, rate, peak: 30 }, 'water', EARTH),
    );
    expect(weak!.meanDiameter).toBe(strong!.meanDiameter);
    expect(weak!.largestSpeed).toBe(strong!.largestSpeed);
    expect(strong!.crowd / weak!.crowd).toBeCloseTo(30, 6);
  });

  it('lets no gust change how fast drops fall, and still counts the drops that it brings', () => {
    const climate = showerClimate(
      derivePlanet(PRESETS.find(({ id }) => id === 'maren')!.parameters),
      'water',
    );
    const showers = new Showers(climate, 3, () => 1);
    const fall = Array.from({ length: 40 }, (_, span) => showers.fallIn(span)).find(Boolean)!;
    const moments = Array.from({ length: 200 }, (_, i) =>
      showers.at((fall.begins + ((i + 0.5) / 200) * fall.hours) / 24),
    );
    // Gusts bring more than the mean curve at its peak. That is what this test is about.
    expect(Math.max(...moments.map(({ rate, peak }) => rate / peak))).toBeGreaterThan(1.05);
    const rains = moments.map((wet) => fallingNow(wet, 'water', EARTH));
    expect(new Set(rains.map(({ meanDiameter }) => meanDiameter)).size).toBe(1);
    expect(new Set(rains.map(({ extinction }) => extinction)).size).toBe(1);
    for (const { crowd, crowdAtPeak } of rains) expect(crowd).toBeLessThanOrEqual(crowdAtPeak);
  });
});

describe('rippleSpeed', () => {
  it('is slowest at 0.23 m/s for waves of 1.7 cm on Earth, and half as fast on Titan', () => {
    expect(rippleSpeed(0.017, 9.81, 'water')).toBeCloseTo(0.231, 2);
    expect(rippleSpeed(0.01, 9.81, 'water')).toBeGreaterThan(0.231);
    expect(rippleSpeed(0.03, 9.81, 'water')).toBeGreaterThan(0.231);
    const slower = rippleSpeed(0.04, 1.35, 'methane') / rippleSpeed(0.04, 9.81, 'water');
    expect(slower).toBeCloseTo(0.45, 1);
  });
});

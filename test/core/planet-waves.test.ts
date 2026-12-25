import { describe, expect, it } from 'vitest';
import {
  LIQUID_METHANE,
  leastWindForWaves,
  meanSquareSlope,
  whitecapShare,
  windSea,
} from '../../src/core/planet/waves.ts';

const EARTH = { gravity: 9.81, airDensity: 1.225 };
const height = (wind: number, more = {}): number =>
  windSea({ ...EARTH, windMetersPerSecond: wind, ...more }).significantHeightMeters;

describe('waves from their causes', () => {
  it('gives a fully grown sea the height and period that were measured on Earth', () => {
    const sea = windSea({ ...EARTH, windMetersPerSecond: 15 });
    // Pierson and Moskowitz: 0.22 U²/g for wind at ten meters.
    expect(sea.significantHeightMeters / ((0.22 * 15 * 15) / 9.81)).toBeCloseTo(1, 2);
    expect(sea.peakPeriodSeconds).toBeGreaterThan(10.5);
    expect(sea.peakPeriodSeconds).toBeLessThan(12);
    expect(sea.peakWavelengthMeters).toBeCloseTo((9.81 * sea.peakPeriodSeconds ** 2) / 6.2832, 0);
  });

  it('raises a fully grown sea twice as high under half the gravity', () => {
    expect(height(12, { gravity: 9.81 / 2 }) / height(12)).toBeCloseTo(2, 1);
  });

  it('keeps waves low near a shore, and lets the two laws meet without a step', () => {
    expect(height(12, { fetchMeters: 5_000 })).toBeLessThan(height(12) / 4);
    let before = 0;
    for (let fetch = 1_000; fetch < 1_000_000; fetch *= 1.1) {
      const now = height(12, { fetchMeters: fetch });
      expect(now).toBeGreaterThanOrEqual(before);
      if (before > 0) expect(now / before).toBeLessThan(1.06);
      before = now;
    }
  });

  it('grows waves slowly in thin air, and none where there is hardly any', () => {
    const at = (airDensity: number): number => height(20, { airDensity, fetchMeters: 100_000 });
    expect(at(0.06)).toBeLessThan(at(1.2) * 0.35);
    expect(at(0.06)).toBeGreaterThan(0);
    expect(at(0.005)).toBe(0);
    expect(at(0)).toBe(0);
  });

  it('starts waves near the winds that are known for a lake and for Titan', () => {
    expect(leastWindForWaves(EARTH)).toBeGreaterThan(1.5);
    expect(leastWindForWaves(EARTH)).toBeLessThan(3.2);
    const titan = { gravity: 1.35, airDensity: 5.4, liquid: LIQUID_METHANE };
    expect(leastWindForWaves(titan)).toBeGreaterThan(0.2);
    expect(leastWindForWaves(titan)).toBeLessThan(0.7);
    expect(height(2.5)).toBe(0);
  });

  it('gives slopes and whitecaps as they were counted on Earth', () => {
    const causes = { ...EARTH, windMetersPerSecond: 14 };
    // Cox and Munk found (tan 16°)² at 14 m/s.
    expect(meanSquareSlope(causes)).toBeCloseTo(0.0822, 1);
    expect(meanSquareSlope(causes)).toBeGreaterThan(0.06);
    expect(whitecapShare(causes)).toBeCloseTo(0.031, 2);
    expect(whitecapShare({ ...EARTH, windMetersPerSecond: 3 })).toBeLessThan(0.0002);
    expect(whitecapShare({ ...EARTH, windMetersPerSecond: 80 })).toBeLessThanOrEqual(0.4);
  });
});

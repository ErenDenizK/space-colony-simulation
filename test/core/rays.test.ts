import { describe, expect, it } from 'vitest';
import {
  HOURS_OUTSIDE,
  HOURS_OUTSIDE_OTHERS,
  HOUSE_COVER,
  caughtShare,
  doseShare,
  fieldGrams,
  flareDose,
  shelterGrams,
  throughCover,
} from '../../src/core/planet/rays.ts';

describe('one shelter for all rays', () => {
  it('lets through what studies of Mars say', () => {
    expect(throughCover(0)).toBe(1);
    expect(throughCover(160 * 0.3)).toBeGreaterThan(0.85);
    expect(259 * throughCover(160 * 1.27)).toBeCloseTo(100, -1);
    for (let grams = 0; grams < 900; grams += 10)
      expect(throughCover(grams + 10)).toBeLessThan(throughCover(grams));
  });

  it('gives a town with a quarter of its people outside the dose of before', () => {
    const mean =
      0.25 * doseShare(HOURS_OUTSIDE, HOUSE_COVER) +
      0.75 * doseShare(HOURS_OUTSIDE_OTHERS, HOUSE_COVER);
    expect(mean).toBeGreaterThan(0.22);
    expect(mean).toBeLessThan(0.27);
  });
});

describe('a storm of particles', () => {
  it('is stopped by a field as far as its protons can run', () => {
    const share = (cutoff: number) => flareDose(1, 0, cutoff) / flareDose(1, 0, 0);
    expect(share(0)).toBe(1);
    expect(share(0.25)).toBeCloseTo(0.43, 1);
    expect(share(0.5)).toBeCloseTo(0.02, 2);
    expect(share(1)).toBeLessThan(0.001);
    // Under the air of Mars, a weak field adds nothing: the slow protons are stopped already.
    expect(flareDose(1, 16.4, 0.25) / flareDose(1, 16.4, 0)).toBeGreaterThan(0.95);
    expect(fieldGrams(0)).toBeLessThan(1e-9);
  });

  it('hurts whoever is outside, not whoever lies below two meters of soil', () => {
    expect(flareDose(1, 0, 0)).toBe(1500);
    expect(flareDose(1, shelterGrams(HOUSE_COVER), 0)).toBeLessThan(0.1);
    // The bare wall of a house without soil does not help much.
    expect(flareDose(1, shelterGrams(0), 0)).toBeGreaterThan(30);
    expect(flareDose(0.6, 16.4, 0)).toBeGreaterThan(5);
    expect(flareDose(0.6, 16.4, 0)).toBeLessThan(25);
  });

  it('leaves less time to run near a star', () => {
    expect(caughtShare(1.5)).toBe(0.04);
    expect(caughtShare(0.03)).toBeGreaterThan(0.1);
  });
});

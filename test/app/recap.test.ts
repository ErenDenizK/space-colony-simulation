import { describe, expect, it } from 'vitest';
import { lightOver } from '../../src/app/recap.ts';

/** A star that stands highest at noon. */
const overEquator = (clock: number): number => -Math.cos(2 * Math.PI * clock);
const shares = Array.from({ length: 401 }, (_, i) => i / 400);

describe('lightOver', () => {
  it.each([0.1, 0.5, 0.8])('begins and ends with the light of now, at %f', (now) => {
    const hourAt = lightOver(now, overEquator);
    for (const share of [0, 1]) expect(hourAt(share)).toBeCloseTo(now, 6);
  });

  it('never goes back, never jumps, and passes one whole day', () => {
    const hourAt = lightOver(0.7, overEquator);
    let whole = 0;
    for (const [i, share] of shares.entries()) {
      if (i === 0) continue;
      const step = (hourAt(share) - hourAt(shares[i - 1]!) + 1) % 1;
      expect(step).toBeGreaterThan(0);
      expect(step).toBeLessThan(0.02);
      whole += step;
    }
    expect(whole).toBeCloseTo(1, 6);
  });

  it('shows the day for most of the time', () => {
    const hourAt = lightOver(0.9, overEquator);
    const lit = shares.filter((share) => overEquator(hourAt(share)) > 0).length;
    expect(lit / shares.length).toBeGreaterThan(0.7);
  });

  it('passes evenly where the star never moves', () => {
    const hourAt = lightOver(0.25, () => 0.4);
    expect(hourAt(0.5)).toBeCloseTo(0.75, 6);
  });
});

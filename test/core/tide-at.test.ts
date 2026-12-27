import { describe, expect, it } from 'vitest';
import { PRESETS } from '../../src/core/planet/presets.ts';
import { tideAtSite } from '../../src/core/planet/tide-at.ts';

const { parameters } = PRESETS.find(({ id }) => id === 'trappist-1e')!;
const RADIUS = 5868;
const locked = { ...parameters, tidallyLocked: true, giantMassJupiter: 0, waterCoverage: 1 };

describe('tideAtSite', () => {
  it('knows no tide on a round way, and none where nothing holds the face of the world', () => {
    expect(tideAtSite({ ...locked, eccentricity: 0 }, RADIUS)).toBe(0);
    expect(tideAtSite({ ...locked, tidallyLocked: false }, RADIUS)).toBe(0);
  });

  it('is six times the bulge and the eccentricity right below the star', () => {
    // The bulge of equilibrium: M / m (R / a)³ R, here from numbers of its own.
    const meters = RADIUS * 1000;
    const share = meters / (locked.orbitAu * 1.496e11);
    const mass = (locked.starMassSolar * 1.989e30) / (locked.massEarth * 5.972e24);
    const bulge = mass * share ** 3 * meters;
    const tide = tideAtSite({ ...locked, siteAngleDegrees: 0, eccentricity: 0.01 }, RADIUS);
    expect(tide / (6 * 0.01 * bulge)).toBeCloseTo(1, 2);
  });

  it('grows with the eccentricity, and with the sea that can follow', () => {
    const at = (more: Partial<typeof locked>): number => tideAtSite({ ...locked, ...more }, RADIUS);
    expect(at({ eccentricity: 0.02 }) / at({ eccentricity: 0.01 })).toBeCloseTo(2, 1);
    expect(at({ waterCoverage: 0.5 })).toBeCloseTo(0.5 * at({}), 9);
  });
});

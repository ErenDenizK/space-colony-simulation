import { describe, expect, it } from 'vitest';
import { deriveFooting } from '../../src/core/planet/footing.ts';
import { derivePlanet } from '../../src/core/planet/physics.ts';
import { PRESETS } from '../../src/core/planet/presets.ts';
import { middleLand, type MiddleLand } from '../../src/view/middle.ts';

function landOf(id: string, change: Record<string, number> = {}): MiddleLand {
  const planet = PRESETS.find((one) => one.id === id)!;
  const parameters = { ...planet.parameters, ...change };
  const facts = derivePlanet(parameters);
  return middleLand(deriveFooting(parameters, facts), facts.site);
}

describe('land between half a meter and ten meters', () => {
  it('shows craters and no work of the wind where there is no air', () => {
    const airless = landOf('mars', { pressureBar: 0, windMetersPerSecond: 0, hazeOpticalDepth: 0 });
    expect(airless.pits).toBe(1);
    expect(airless.rock).toBe(0);
    expect(airless.ridges).toBe(0);
    expect(airless.nets).toBe(0);
  });

  it('keeps small craters away from ground below thick air', () => {
    expect(landOf('mars').pits).toBeGreaterThan(0.05);
    expect(landOf('mars').pits).toBeLessThan(0.6);
    expect(landOf('trappist-1e').pits).toBe(0);
    expect(landOf('venus').pits).toBe(0);
  });

  it('lets rock look out where wind carries sand away, and hides it below much snow', () => {
    expect(landOf('mars').rock).toBeGreaterThan(0.15);
    expect(landOf('starless').rock).toBeLessThan(0.05);
  });

  it('builds closer ridges in thick and cold air', () => {
    const { ridgeMeters } = landOf('titan');
    expect(ridgeMeters).toBeLessThan(landOf('mars').ridgeMeters);
    expect(ridgeMeters).toBeGreaterThan(2);
  });

  it('leaves most of the land quiet everywhere', () => {
    for (const { id } of PRESETS) {
      const { rock, ridges, nets, pits } = landOf(id);
      for (const share of [rock, ridges, nets, pits]) {
        expect(share, id).toBeGreaterThanOrEqual(0);
        expect(share, id).toBeLessThanOrEqual(1);
      }
      expect(rock + ridges, id).toBeLessThan(0.7);
    }
  });
});

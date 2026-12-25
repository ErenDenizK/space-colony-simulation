import { describe, expect, it } from 'vitest';
import { checkPlanet } from '../../src/core/planet/check.ts';
import { describePlanet, generatePlanet } from '../../src/core/planet/generate.ts';
import { derivePlanet } from '../../src/core/planet/physics.ts';
import { PRESETS, findPreset } from '../../src/core/planet/presets.ts';
import { TOWNS_AT_SEA, landlessShare } from '../../src/core/planet/water.ts';

describe('water that drowns the land', () => {
  it('leaves Earth its land and an ocean world none', () => {
    expect(landlessShare(0.00023)).toBe(0);
    expect(landlessShare(0.002)).toBeCloseTo(0.5, 6);
    expect(landlessShare(0.01)).toBe(1);
  });

  it('is a fact, a note, and a word, and the site stays on the ground', () => {
    const drowned = { ...findPreset('maren').parameters, waterShare: 0.01, waterCoverage: 1 };
    const facts = derivePlanet(drowned);
    expect(facts.landless).toBe(true);
    expect(facts.site.kind).toBe('ground');
    expect(checkPlanet(drowned, facts)).toContainEqual({
      severity: 'note',
      message: 'There is no land here, only sea.',
    });
    expect(describePlanet(drowned, facts)).toContain('a sea without a shore');
    const frozen = derivePlanet({ ...findPreset('starless').parameters, waterCoverage: 1 });
    expect(frozen.landless).toBe(false);
  });

  it('does not contradict what any world shows', () => {
    const worlds = [...PRESETS, ...Array.from({ length: 300 }, (_, i) => generatePlanet(i + 1))];
    for (const { name, parameters } of worlds) {
      const { landless, water } = derivePlanet(parameters);
      if (!TOWNS_AT_SEA) expect(landless, name).toBe(false);
      if (water === 'sea' && !landless)
        expect(landlessShare(parameters.waterShare), name).toBeLessThan(1);
    }
  });
});

/** The text in a link that says what a visitor changed. */

import { describe, expect, it } from 'vitest';
import { readChanges, writeChanges, type Choices } from '../../src/core/changes.ts';
import { defaultColony } from '../../src/core/experiment.ts';
import { generatePlanet } from '../../src/core/planet/generate.ts';
import { findPreset } from '../../src/core/planet/presets.ts';

function choices(planet = findPreset('mars')): Choices {
  return { parameters: planet.parameters, colony: defaultColony(planet, 1) };
}

describe('changes in a link', () => {
  it('are empty when nothing was changed', () => {
    expect(writeChanges(choices(), choices())).toBe('');
    expect(readChanges('', choices())).toEqual(choices());
  });

  it('come back exactly', () => {
    const before = choices(generatePlanet(5));
    const now: Choices = {
      parameters: {
        ...before.parameters,
        massEarth: 1.37,
        pressureBar: 2.5e-7,
        tidallyLocked: !before.parameters.tidallyLocked,
        air: { co2: 0.125, n2: 0.3, o2: 0, h2: 0.5, ch4: 0.075 },
      },
      colony: { ...before.colony, crew: 61, caution: 0.35 },
    };
    const text = writeChanges(before, now);
    expect(new URLSearchParams({ change: text }).toString()).toBe(`change=${text}`);
    expect(readChanges(text, before)).toEqual(now);
  });

  it('keep to the limits and leave nonsense out', () => {
    const before = choices();
    const read = readChanges(
      'crew_1e9*massEarth_NaN*__proto___1*air_1_2*calibration_0*siteAngleDegrees_-500*x',
      before,
    );
    expect(read.colony.crew).toBe(300);
    expect(read.parameters.siteAngleDegrees).toBeGreaterThanOrEqual(0);
    expect({ ...read.parameters, siteAngleDegrees: before.parameters.siteAngleDegrees }).toEqual(
      before.parameters,
    );
  });
});

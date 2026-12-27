/** The text in a link that says what a visitor changed. */

import { describe, expect, it } from 'vitest';
import { changesUnder, readChanges, writeChanges, type Choices } from '../../src/core/changes.ts';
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

  it('say who lands, and read it back', () => {
    const lonely = choices(findPreset('maren'));
    const served = choices();
    expect(lonely.colony.party).toBe('families');
    expect(served.colony.party).toBe('crew');
    for (const [before, party] of [
      [lonely, 'crew'],
      [served, 'families'],
    ] as const) {
      const now: Choices = { ...before, colony: { ...before.colony, party } };
      expect(writeChanges(before, now)).toBe(`party_${party}`);
      expect(readChanges(`party_${party}`, before)).toEqual(now);
      expect(readChanges(`caution_0.4*party_${party}`, before).colony).toMatchObject({
        party,
        caution: 0.4,
      });
    }
    for (const text of ['party_robots', 'party', 'party_crew_1', 'party_1'])
      expect(readChanges(text, lonely)).toEqual(lonely);
    // An experiment from before there was a choice compares like one with a crew.
    const old = { ...served.colony };
    delete old.party;
    expect(writeChanges({ ...served, colony: old }, served)).toBe('');
  });

  it('land a work crew where the rules of their day knew nobody else', () => {
    const maren = choices(findPreset('maren'));
    const partyIn = (rules: number, text: string): string | undefined =>
      readChanges(changesUnder(rules, 'maren', text), maren).colony.party;
    expect(partyIn(19, '')).toBe('crew');
    expect(partyIn(13, 'crew_50')).toBe('crew');
    expect(partyIn(20, '')).toBe('families');
    expect(partyIn(20, 'party_crew')).toBe('crew');
    expect(partyIn(Number.NaN, '')).toBe('families');
  });

  it('keep the crew of their day when a preset sends another one since', () => {
    const maren = choices(findPreset('maren'));
    expect(maren.colony.crew).toBe(36);
    const crewIn = (rules: number, text: string): number =>
      readChanges(changesUnder(rules, 'maren', text), maren).colony.crew;
    expect(crewIn(18, '')).toBe(24);
    expect(crewIn(18, 'caution_0.4')).toBe(24);
    expect(readChanges(changesUnder(18, 'maren', 'caution_0.4'), maren).colony.caution).toBe(0.4);
    expect(crewIn(18, 'crew_50')).toBe(50);
    expect(crewIn(19, '')).toBe(36);
    expect(crewIn(Number.NaN, '')).toBe(36);
    // It does not know who lands on Mars now, so it says who landed then.
    expect(changesUnder(18, 'mars', 'caution_0.4')).toBe('caution_0.4*party_crew');
  });
});

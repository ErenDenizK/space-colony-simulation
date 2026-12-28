import { describe, expect, it } from 'vitest';
import { createExperiment } from '../../src/core/experiment.ts';
import { GENERATORS } from '../../src/core/colony/content.ts';
import { yieldOfNext } from '../../src/core/colony/ground.ts';
import { foundColony, runColony } from '../../src/core/colony/engine.ts';
import type { ColonyContext } from '../../src/core/colony/types.ts';
import { HUB, surveyLand } from '../../src/core/land/around.ts';
import { landAt, LANDINGS, type Landing } from '../../src/core/land/places.ts';
import { generatePlanet } from '../../src/core/planet/generate.ts';
import { findPreset } from '../../src/core/planet/presets.ts';

function live(planet: string, luck: number, landing?: Landing): ColonyContext {
  const experiment = createExperiment(findPreset(planet), luck);
  if (landing) experiment.landing = landing;
  return runColony(experiment);
}

const LOW = live('trappist-1e', 1, 'low');

describe('the land around a landing place', () => {
  it('is the same land whenever it is surveyed', () => {
    const again = landAt(findPreset('mars'), 'low');
    const first = landAt(findPreset('mars'), 'low');
    expect(first).not.toBeNull();
    expect(surveyLand).toBeTypeOf('function');
    expect(Array.from(again!.height)).toEqual(Array.from(first!.height));
  });

  it('gives a planet places that differ', () => {
    const hubs = LANDINGS.map((landing) => landAt(findPreset('mars'), landing)!.site);
    expect(new Set(hubs.map((site) => JSON.stringify(site))).size).toBe(LANDINGS.length);
  });

  it('is missing where nobody can stand', () => {
    expect(landAt(findPreset('venus'), 'view')).toBeNull();
    expect(live('venus', 1).state.land).toBeNull();
  });
});

describe('a colony on its land', () => {
  it('lives the same life twice, and another one elsewhere', () => {
    expect(live('trappist-1e', 1, 'low').state).toEqual(LOW.state);
    expect(live('trappist-1e', 1, 'high').state.log).not.toEqual(LOW.state.log);
  });

  it('brings the same people wherever the ship comes down', () => {
    const names = (run: ColonyContext): string[] =>
      run.state.people.filter(({ arrivedDay }) => arrivedDay === 0).map(({ name }) => name);
    expect(names(live('trappist-1e', 1, 'high'))).toEqual(names(LOW));
  });

  it('gives every building a cell of its own, and never the cell of the ship', () => {
    const cells = LOW.state.structures
      .filter(({ status }) => status !== 'ruined')
      .map(({ ground }) => ground);
    expect(cells).not.toContain(null);
    expect(cells).not.toContain(HUB);
    expect(new Set(cells).size).toBe(cells.length);
  });

  it('counts on every generator with a number, on a world without wind too', () => {
    // Planet 3 has no air. A share of no wind at all was not a number, and everybody froze.
    const experiment = createExperiment(generatePlanet(3), 1);
    const { facts, state } = foundColony(experiment);
    expect(facts.site.windMetersPerSecond).toBe(0);
    for (const kind of GENERATORS)
      for (const landing of LANDINGS) {
        const there = foundColony({ ...experiment, landing });
        expect(yieldOfNext(there, kind)).toBeGreaterThan(0);
      }
    expect(state.land).not.toBeNull();
  });

  it('finds a place for every building on a sea that has frozen over', () => {
    const { state } = foundColony(createExperiment(generatePlanet(14), 1));
    expect(state.structures.map(({ ground }) => ground)).not.toContain(null);
  });

  it('names the storm, and what stood in the way, as causes of every flood', () => {
    const { log } = LOW.state;
    const floods = log.filter(({ kind }) => kind === 'flood');
    expect(floods.length).toBeGreaterThan(0);
    for (const { causes, structures } of floods) {
      const kinds = causes.flatMap((cause) => ('event' in cause ? [log[cause.event]!.kind] : []));
      expect(kinds).toContain('storm');
      expect(structures.length).toBeGreaterThan(0);
    }
  });
});

import { describe, expect, it } from 'vitest';
import { BERTH_KILOGRAMS, CRATE_TYPES } from '../../src/core/colony/cargo.ts';
import { CRAFTS, candidatesOf } from '../../src/core/colony/candidates.ts';
import { foundColony, holdKilograms, runColony } from '../../src/core/colony/engine.ts';
import { PLANS, suggest, withLoad } from '../../src/core/colony/suggestions.ts';
import { createExperiment } from '../../src/core/experiment.ts';
import { generatePlanet } from '../../src/core/planet/generate.ts';
import { findPreset } from '../../src/core/planet/presets.ts';

const lonely = createExperiment(generatePlanet(110), 5, {}, 30);
const mars = createExperiment(findPreset('mars')!, 5, {}, 30);

describe('a loaded ship', () => {
  it('has a list twice as long as there are places, with a few who know a craft', () => {
    for (const experiment of [lonely, mars]) {
      const list = candidatesOf(experiment);
      expect(list).toHaveLength(experiment.colony.crew * 2);
      for (const craft of CRAFTS) {
        const count = list.filter((one) => one.craft === craft).length;
        expect(count).toBeGreaterThanOrEqual(2);
        expect(count).toBeLessThanOrEqual(4);
      }
      expect(new Set(list.map(({ name }) => name)).size).toBe(list.length);
    }
  });

  it('lands the people who were chosen, and nobody else', () => {
    for (const plan of PLANS) {
      const load = suggest(lonely, plan);
      const { state } = foundColony(withLoad(lonely, load));
      const list = candidatesOf(lonely);
      expect(state.people.map(({ name }) => name)).toEqual(load.people.map((id) => list[id]!.name));
    }
  });

  it('never carries more than its hold can take', () => {
    const heavy = {
      name: 'Too much',
      people: [0, 1, 2, 3],
      crates: [{ crate: 'reactor' as const, count: 200 }],
    };
    const { state } = foundColony(withLoad(mars, heavy));
    const crates = state.load!.crates.reactor! * CRATE_TYPES.reactor.kilograms;
    expect(crates + 4 * BERTH_KILOGRAMS).toBeLessThan(holdKilograms(mars));
    expect(state.log[state.load!.event]!.causes.some((one) => 'fact' in one)).toBe(true);
  });

  it('leaves nobody small without somebody who looks after them', () => {
    const list = candidatesOf(lonely);
    const child = list.find(({ ageYears }) => ageYears < 14)!;
    const alone = {
      name: 'A child',
      people: [child.id, ...suggest(lonely, 'power').people],
      crates: [],
    };
    const without = alone.people.filter((id) => !child.parents.includes(id));
    const { state } = foundColony(withLoad(lonely, { ...alone, people: without }));
    expect(state.people.some(({ name }) => name === child.name)).toBe(false);
  });

  it('says of whoever left a partner at home that they did', () => {
    const list = candidatesOf(lonely);
    const one = list.find(({ partner }) => partner !== null)!;
    const { state } = foundColony(withLoad(lonely, { name: 'One', people: [one.id], crates: [] }));
    expect(state.people[0]!.grief).toBeGreaterThan(0);
    expect(state.log.some(({ text }) => text.startsWith(`${one.name} has left`))).toBe(true);
  });

  it('gives the same life twice', () => {
    const experiment = withLoad(lonely, suggest(lonely, 'makers'));
    expect(JSON.stringify(runColony(experiment).state)).toBe(
      JSON.stringify(runColony(experiment).state),
    );
  });

  it('lets a ship land with what somebody loaded months before', () => {
    const order = {
      kind: 'load-ship' as const,
      day: 900,
      crates: [{ crate: 'library' as const, count: 1 }],
      crafts: ['fuel' as const],
      people: 1,
    };
    const { state } = runColony({
      ...withLoad(mars, suggest(mars, 'stores')),
      interventions: [order],
    });
    expect(state.load!.hasLibrary).toBe(true);
    const landed = state.log.find(({ text }) => text.includes('drawings and books, and'));
    expect(landed!.day).toBeGreaterThan(1000);
    expect(landed!.causes.some((one) => 'fact' in one && one.fact.startsWith('You loaded'))).toBe(
      true,
    );
  });
});

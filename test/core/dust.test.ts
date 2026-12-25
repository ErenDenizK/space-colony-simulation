/** Fine dust in the lungs: who breathes it, which dust cuts, and what it takes away. */

import { describe, expect, it } from 'vitest';
import { living } from '../../src/core/colony/colony.ts';
import { foundColony, runColony } from '../../src/core/colony/engine.ts';
import { bluntness, dustSystem, harmOf } from '../../src/core/colony/systems/dust.ts';
import { OUTSIDE } from '../../src/core/colony/systems/labor.ts';
import { DAYS_PER_YEAR, STEP_DAYS, type ColonyContext } from '../../src/core/colony/types.ts';
import { createExperiment } from '../../src/core/experiment.ts';
import { findPreset } from '../../src/core/planet/presets.ts';

function landed(id: string, seed = 1): ColonyContext {
  return foundColony(createExperiment(findPreset(id), seed));
}

/** Runs only the dust, with nothing else happening, for a number of years. */
function breathe(context: ColonyContext, years: number): void {
  for (let step = 0; step < (years * DAYS_PER_YEAR) / STEP_DAYS; step += 1) {
    context.state.clock.step += 1;
    context.state.clock.day += STEP_DAYS;
    dustSystem.step(context);
  }
}

describe('the dust of a world', () => {
  it('is sharp where nothing has ever rolled a grain, and blunt where air or water has', () => {
    // No air, no wind, no water: every edge is where the last impact broke it.
    expect(bluntness(landed('moon-south-pole'))).toBe(0);
    // Thin air that lifts dust rounds it slowly; a sheet of ice does the rest.
    expect(bluntness(landed('mars'))).toBeGreaterThan(0.3);
    expect(bluntness(landed('mars'))).toBeLessThan(0.7);
    expect(bluntness(landed('starless'))).toBeGreaterThan(0.7);
  });

  it('takes more of a lung when it is sharp, at the same load', () => {
    const context = landed('mars');
    const [person] = living(context.state);
    person!.dustMilligrams = 8_000;
    expect(harmOf(context, person!, 0)).toBeGreaterThan(harmOf(context, person!, 1) * 1.8);
  });
});

describe('dust in the lungs', () => {
  it('comes in on the suits, so those who work outside carry the most', () => {
    const context = landed('moon-south-pole');
    // Who was outside at the start: the dust itself takes some of them off that work later.
    const went = new Set(
      living(context.state)
        .filter((person) => person.occupation !== null && OUTSIDE.includes(person.occupation))
        .map((person) => person.id),
    );
    breathe(context, 20);
    const loads = living(context.state).map((person) => ({
      outside: went.has(person.id),
      load: person.dustMilligrams,
    }));
    const mean = (which: boolean): number => {
      const some = loads.filter((entry) => entry.outside === which);
      return some.reduce((sum, entry) => sum + entry.load, 0) / Math.max(1, some.length);
    };
    expect(mean(false)).toBeGreaterThan(0);
    expect(mean(true)).toBeGreaterThan(mean(false) * 2);
  });

  it('adds up over the years instead of settling at a level', () => {
    const context = landed('moon-south-pole');
    breathe(context, 10);
    const ten = living(context.state).map((person) => person.dustMilligrams);
    breathe(context, 20);
    const thirty = living(context.state).map((person) => person.dustMilligrams);
    const most = Math.max(...ten);
    expect(Math.max(...thirty)).toBeGreaterThan(most * 1.8);
  });

  it('reaches nobody above a planet, where no one ever opens a door', () => {
    const context = landed('venus');
    breathe(context, 40);
    expect(living(context.state).every((person) => person.dustMilligrams === 0)).toBe(true);
  });

  it('takes people off the work that filled their lungs, and says so with its cause', () => {
    // Seventy years of mining and building under dust that nothing has ever rounded.
    const { state } = runColony(createExperiment(findPreset('moon-south-pole'), 3, {}, 70));
    const told = state.log.find((event) => event.text.includes('dust is in people'));
    expect(told).toBeDefined();
    const given = state.log.filter((event) => event.text.includes('gives up work outside'));
    expect(given.length).toBeGreaterThan(0);
    for (const event of given) {
      expect(event.causes).toContainEqual({ event: told!.id });
      const [id] = event.people;
      const person = state.people[id!]!;
      // A lung that has been full does not empty again, and the work outside is over.
      expect(person.dustMilligrams).toBeGreaterThan(5_000);
      expect(person.occupation === null || !OUTSIDE.includes(person.occupation)).toBe(true);
    }
  });
});

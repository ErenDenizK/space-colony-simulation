import { describe, expect, it } from 'vitest';
import { EVENT_TYPES } from '../../src/core/colony/events.ts';
import { foundColony, stepColony } from '../../src/core/colony/engine.ts';
import {
  DAYS_PER_YEAR,
  STEP_DAYS,
  type ColonyEvent,
  type EventKind,
} from '../../src/core/colony/types.ts';
import { createExperiment } from '../../src/core/experiment.ts';
import { findPreset } from '../../src/core/planet/presets.ts';

const KINDS = Object.keys(EVENT_TYPES) as EventKind[];
const YEARS = 25;

/**
 * What happens on a Mars where every blow of chance is common, so that nobody has to wait for
 * luck. With `spared`, a visitor takes away whatever chance would bring, in every step.
 */
function busyYears(spared: boolean): readonly ColonyEvent[] {
  const experiment = createExperiment(findPreset('mars'), 1, { crew: 40 }, YEARS);
  const interventions = Array.from(
    { length: spared ? (YEARS * DAYS_PER_YEAR) / STEP_DAYS + 1 : 0 },
    (_, step) => ({ day: (step + 1) * STEP_DAYS, kind: 'spare' as const }),
  );
  const { facts, state } = foundColony({ ...experiment, interventions });
  const context = {
    experiment: { ...experiment, interventions },
    state,
    facts: {
      ...facts,
      star: { ...facts.star!, strongFlaresPerYear: 1 },
      stormsPerYear: 2,
      quakesPerYear: 2,
      impactsPerYear: 1,
      // About one ship in twenty is lost, so many have to come.
      supply: { ...facts.supply!, intervalDays: 100, intervalYears: 100 / DAYS_PER_YEAR },
    },
  };
  while (!state.outcome) stepColony(context);
  return state.log;
}

describe('every kind of event', () => {
  const busy = busyYears(false);

  it('that a visitor can take away stays away', () => {
    const calm = busyYears(true);
    for (const kind of KINDS.filter((one) => EVENT_TYPES[one].without)) {
      const met = (log: readonly ColonyEvent[]): boolean =>
        log.some((event) => event.kind === kind && event.weight > 0);
      expect(met(busy), `Nothing here brings a ${kind}. Make it common in busyYears.`).toBe(true);
      expect(met(calm), `A ${kind} comes all the same. Ask isSpared before chance strikes.`).toBe(
        false,
      );
    }
  });

  it('that can break a colony has a name for the list of blows', () => {
    const named = new Set<EventKind>();
    for (const event of busy) {
      const { blow } = EVENT_TYPES[event.kind];
      // The report asks for the names of serious events.
      if (!blow || event.weight < 2) continue;
      expect(blow(event, event.structures.length), event.text).toMatch(/^an? [a-z]/);
      named.add(event.kind);
    }
    expect([...named]).toEqual(expect.arrayContaining(['storm', 'quake', 'impact']));
  });
});

import { describe, expect, it } from 'vitest';
import { continueColony, runColony, runColonyUntil } from '../../src/core/colony/engine.ts';
import { DAYS_PER_YEAR } from '../../src/core/colony/types.ts';
import { FORK_WAYS } from '../../src/core/colony/ways.ts';
import { createExperiment } from '../../src/core/experiment.ts';
import { findPreset } from '../../src/core/planet/presets.ts';

const experiment = createExperiment(findPreset('maren'), 1);
const { state } = runColony(experiment);

describe('ways', () => {
  it('binds a town for 10 to 30 years, and asks nothing twice before that', () => {
    expect(state.ways.past.length).toBeGreaterThan(3);
    for (const [index, choice] of state.ways.past.entries()) {
      expect(FORK_WAYS[choice.fork]).toContain(choice.way);
      const years = (choice.bound - choice.since) / DAYS_PER_YEAR;
      if (choice.way !== 'strip-hull') {
        expect(years).toBeGreaterThanOrEqual(10);
        expect(years).toBeLessThanOrEqual(30);
      }
      const next = state.ways.past.slice(index + 1).find(({ fork }) => fork === choice.fork);
      if (next) expect(next.since).toBeGreaterThanOrEqual(choice.bound);
    }
  });

  it('says for every choice what brought it about, and only what came before', () => {
    for (const { event } of state.ways.past) {
      const { causes, day } = state.log[event]!;
      expect(causes.length).toBeGreaterThan(0);
      for (const cause of causes)
        if ('event' in cause) expect(state.log[cause.event]!.day).toBeLessThanOrEqual(day);
    }
  });

  it('takes the other way when it is told to, and changes nothing before', () => {
    const { fork, way, since } = state.ways.past[1]!;
    const other = continueColony(runColonyUntil(experiment, since - 10), {
      ...experiment,
      interventions: [{ kind: 'other-way', fork, day: since }],
    }).state;
    expect(other.ways.past[0]).toMatchObject({ way: state.ways.past[0]!.way });
    expect(other.ways.past[1]).toMatchObject({ fork, since });
    expect(other.ways.past[1]!.way).not.toBe(way);
  });
});

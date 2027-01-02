import { describe, expect, it } from 'vitest';
import { portrait } from '../../src/app/people.ts';
import { runColony } from '../../src/core/colony/engine.ts';
import { createExperiment } from '../../src/core/experiment.ts';
import { findPreset } from '../../src/core/planet/presets.ts';

describe('the life of a person', () => {
  const { state } = runColony(createExperiment(findPreset('mars'), 3, {}, 60));

  it('says who was widowed, from the day it happened', () => {
    // Whoever has lost more than one is told of in another sentence.
    const widow = state.people.find(
      ({ end, partners }) =>
        end === null && partners.filter((bond) => bond.end === 'died').length === 1,
    )!;
    const then = widow.partners.find((bond) => bond.end === 'died')!.until!;
    const told = (day: number): string => portrait(state, widow.id, day).lines.join(' ');
    expect(told(state.clock.day)).toMatch(/Widowed at \d+\. \S+ died /);
    expect(told(then - 1)).not.toContain('Widowed');
  });
});

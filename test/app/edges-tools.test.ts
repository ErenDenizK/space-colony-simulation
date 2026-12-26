import { describe, expect, it } from 'vitest';
import { DEED_TOOLS, deedOf, toolsOn } from '../../src/app/play/tools.ts';
import { runColony } from '../../src/core/colony/engine.ts';
import { DAYS_PER_YEAR } from '../../src/core/colony/types.ts';
import { createExperiment } from '../../src/core/experiment.ts';
import { findPreset } from '../../src/core/planet/presets.ts';

const experiment = createExperiment(findPreset('mars'), 4, {}, 30);
const { state } = runColony(experiment);

/** The slow and sure way: every tool is tried on every building. */
const triedOn = (day: number): string[] =>
  DEED_TOOLS.filter(({ name, aims }) =>
    aims
      ? state.structures.some(
          ({ id, builtDay }) =>
            builtDay <= day &&
            deedOf(name, { kind: 'structure', structure: id }, state, experiment, day) !== null,
        )
      : deedOf(name, null, state, experiment, day) !== null,
  ).map(({ name }) => name);

describe('the tools', () => {
  it('are those that work on at least one building, or on everybody', () => {
    for (const year of [1, 5, 12, 20, 29]) {
      const day = year * DAYS_PER_YEAR;
      expect(toolsOn(state, experiment, day).map(({ name }) => name)).toEqual(triedOn(day));
    }
  });

  it('are gone once nobody is left', () => {
    const empty = createExperiment(findPreset('venus'), 4, {}, 30);
    const { state: end } = runColony(empty);
    expect(end.outcome?.kind).toBe('died-out');
    expect(toolsOn(end, empty, end.outcome!.day)).toEqual([]);
  });
});

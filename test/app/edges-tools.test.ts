import { describe, expect, it } from 'vitest';
import { toolsOf } from '../../src/app/edges/trays.ts';
import { DEED_TOOLS, deedOf } from '../../src/app/play/tools.ts';
import type { Visit } from '../../src/app/visit.ts';
import { runColony } from '../../src/core/colony/engine.ts';
import { DAYS_PER_YEAR } from '../../src/core/colony/types.ts';
import { createExperiment } from '../../src/core/experiment.ts';
import { findPreset } from '../../src/core/planet/presets.ts';

const experiment = createExperiment(findPreset('mars'), 4, {}, 30);
const { state } = runColony(experiment);

/** As much of a visit as the question needs. */
const visitOn = (day: number, more: Partial<Visit> = {}): Visit =>
  ({
    run: { state },
    other: null,
    followed: null,
    shared: null,
    day,
    experiment,
    ...more,
  }) as Visit;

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

describe('the tools in the tray', () => {
  it('are those that work on at least one building', () => {
    for (const year of [1, 5, 12, 20, 29]) {
      const day = year * DAYS_PER_YEAR;
      expect(toolsOf(visitOn(day)).map(({ name }) => name)).toEqual(triedOn(day));
    }
  });

  it('are gone while somebody looks at another future or at one life', () => {
    const day = 12 * DAYS_PER_YEAR;
    expect(toolsOf(visitOn(day, { run: null }))).toEqual([]);
    expect(toolsOf(visitOn(day, { other: {} as Visit['other'] }))).toEqual([]);
    expect(toolsOf(visitOn(day, { followed: {} as Visit['followed'] }))).toEqual([]);
  });
});

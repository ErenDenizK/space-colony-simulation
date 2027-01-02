import { describe, expect, it } from 'vitest';
import { knownOf } from '../../src/app/edges/meaning.ts';
import { runColony } from '../../src/core/colony/engine.ts';
import { DAYS_PER_YEAR } from '../../src/core/colony/types.ts';
import { createExperiment } from '../../src/core/experiment.ts';
import { findPreset } from '../../src/core/planet/presets.ts';

const { state } = runColony(createExperiment(findPreset('mars'), 4, {}, 20));
const content = { state, years: 20, marks: [] };
const [seen, later] = [5 * DAYS_PER_YEAR, 9 * DAYS_PER_YEAR];

describe('what is known of a year', () => {
  it('keeps to itself what is still to come', () => {
    expect(knownOf(content, seen, { day: later, told: null, light: null }).words).toBe(
      'Nobody knows',
    );
  });

  it('tells where the colony before a change ended, which has been seen', () => {
    const told = { day: later, text: 'Before the change' };
    expect(knownOf(content, seen, { day: later, told, light: null })).toEqual({
      ...{ year: '9', who: '', words: 'Before the change' },
    });
  });
});

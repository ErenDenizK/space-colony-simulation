import { describe, expect, it } from 'vitest';
import { peakOf } from '../../src/app/island/years.ts';
import { runColony } from '../../src/core/colony/engine.ts';
import { DAYS_PER_YEAR } from '../../src/core/colony/types.ts';
import { createExperiment } from '../../src/core/experiment.ts';
import { findPreset } from '../../src/core/planet/presets.ts';

describe('the height of the line of years', () => {
  it('knows nothing of the years that nobody has seen yet', () => {
    const { state } = runColony(createExperiment(findPreset('mars'), 3, {}, 40));
    const until = 10 * DAYS_PER_YEAR;
    const seen = state.history.filter(({ day }) => day <= until);
    const most = Math.max(...seen.map(({ population }) => population));
    expect(peakOf(state, until)).toBe(most);
    expect(peakOf(state, state.clock.day)).toBeGreaterThan(most);
  });
});

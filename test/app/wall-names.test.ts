import { expect, it } from 'vitest';
import { lifeOf } from '../../src/app/lives.ts';
import { runColony } from '../../src/core/colony/engine.ts';
import { createExperiment } from '../../src/core/experiment.ts';
import { findPreset } from '../../src/core/planet/presets.ts';

it('tells the dead behind a broken wall apart, and leaves nobody out', () => {
  const { state } = runColony(createExperiment(findPreset('mars'), 5));
  let nights = 0;
  for (const person of state.people)
    for (const { text } of lifeOf(state, person).moments) {
      const gone = /^The wall of House \d+ breaks\. (.*) die, and \S+ lives\.$/.exec(text)?.[1];
      if (!gone) continue;
      nights += 1;
      expect(gone).toMatch(/^[^ ,]+(, the [a-z ]+,)?((, |,? )(and )?[^ ,]+(, the [a-z ]+,)?)+$/);
      expect(gone).toMatch(/ and /);
      // Two names without a comma between them read like one.
      expect(gone).not.toMatch(/[A-Z]\S*[^, ] [A-Z]/);
    }
  expect(nights).toBeGreaterThan(5);
});

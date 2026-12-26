/** Partnerships leave a dated record, also after one of the two is gone. */

import { describe, expect, it } from 'vitest';
import { runColony } from '../../src/core/colony/engine.ts';
import { createExperiment } from '../../src/core/experiment.ts';
import { findPreset } from '../../src/core/planet/presets.ts';

describe('a partnership', () => {
  const { state } = runColony(createExperiment(findPreset('mars'), 3, {}, 60));

  it('stays in the record after one of the two is gone', () => {
    let widowed = 0;
    for (const person of state.people) {
      const bond = person.partners.at(-1);
      if (person.end) continue;
      if (person.partner !== null) {
        expect(bond).toMatchObject({ id: person.partner, until: null, end: null });
        continue;
      }
      if (!bond) continue;
      const other = state.people[bond.id]!;
      expect(bond.until).toBe(other.end!.day);
      expect(bond.end).toBe(other.end!.kind);
      expect(bond.from).toBeLessThanOrEqual(bond.until!);
      if (bond.end === 'died') widowed += 1;
    }
    expect(widowed).toBeGreaterThan(0);
  });
});

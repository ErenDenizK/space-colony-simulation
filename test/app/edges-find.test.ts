import { describe, expect, it } from 'vitest';
import { firstToFind } from '../../src/app/edges/find.ts';
import { isHere } from '../../src/app/known.ts';
import { runColony } from '../../src/core/colony/engine.ts';
import { DAYS_PER_YEAR } from '../../src/core/colony/types.ts';
import { createExperiment } from '../../src/core/experiment.ts';
import { findPreset } from '../../src/core/planet/presets.ts';

const { state } = runColony(createExperiment(findPreset('mars'), 4, {}, 30));

describe('whom one could look for before a letter is written', () => {
  it('names people who live there on that day, and nobody twice', () => {
    for (const year of [0, 1, 12, 29]) {
      const day = year * DAYS_PER_YEAR;
      const all = firstToFind(state, day);
      const ids = all.map(({ to }) => ('person' in to ? to.person : -1));
      expect(all.length).toBeGreaterThan(0);
      expect(new Set(ids).size).toBe(ids.length);
      for (const id of ids) expect(isHere(state.people[id]!, day)).toBe(true);
    }
  });

  it('calls the oldest and the youngest by their birth', () => {
    const day = 20 * DAYS_PER_YEAR;
    const births = state.people.filter((one) => isHere(one, day)).map(({ bornDay }) => bornDay);
    for (const { note, to } of firstToFind(state, day)) {
      const { bornDay } = state.people[(to as { person: number }).person]!;
      if (note === 'the oldest') expect(bornDay).toBe(Math.min(...births));
      if (note === 'the youngest') expect(bornDay).toBe(Math.max(...births));
    }
  });

  it('names nobody once nobody is left', () => {
    const { state: empty } = runColony(createExperiment(findPreset('venus'), 4, {}, 30));
    expect(firstToFind(empty, empty.outcome!.day + 1)).toEqual([]);
  });
});

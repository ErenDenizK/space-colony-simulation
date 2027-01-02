import { describe, expect, it } from 'vitest';
import { greet } from '../../src/app/visit-words.ts';
import { runColonyUntil } from '../../src/core/colony/engine.ts';
import type { ColonyState } from '../../src/core/colony/types.ts';
import { createExperiment } from '../../src/core/experiment.ts';
import { findPreset } from '../../src/core/planet/presets.ts';
import { millisOfDay, rehearsalOf, SharedLife } from '../../src/core/shared.ts';

const plan = rehearsalOf({ world: 'mars', crew: 80, cargoTonnes: 900 });
const { begins } = plan;
const PACE = 168;

function linesFor(state: ColonyState, from: number, person: number | null): string[] {
  const now = millisOfDay(plan, state.clock.day, PACE);
  const before = { begins, day: from, person };
  return greet({ state, world: 'Mars', begins, now, before, daysPerDay: PACE }).lines;
}

/** Everybody whom the elections of these days have named, in their order. */
function elected(state: ColonyState, from: number): { id: number; name: string }[] {
  return state.log
    .filter(({ kind, day }) => kind === 'election' && day > from && day <= state.clock.day)
    .map(({ people }) => state.people[people[0]!]!);
}

describe('who leads the council, as a returning visitor reads it', () => {
  it('is not the person behind the window once somebody else has been elected', () => {
    const state = new SharedLife(plan).on(4500).state;
    const from = 850;
    const leaders = elected(state, from);
    const leader = leaders.at(-1)!;
    const former = leaders.filter(({ id }) => id !== leader.id);
    expect(former.length).toBeGreaterThan(0);
    for (const { id, name } of former)
      for (const line of linesFor(state, from, id))
        expect(line, `${leader.name} leads, not ${name}`).not.toMatch(
          new RegExp(`${name}.*leads the council now`),
        );
  });

  it('is not the winner of an older vote that weighed more than the last one', () => {
    const experiment = createExperiment(
      findPreset('undine'),
      1,
      { crew: 80, cargoTonnes: 900, party: 'families' },
      1_000_000,
    );
    const { state } = runColonyUntil(experiment, 4500);
    const leader = elected(state, 1000).at(-1)!;
    const line = linesFor(state, 1000, null).find((one) => one.includes('leads the council now'));
    if (line) expect(line).toBe(`${leader.name} leads the council now.`);
  });
});

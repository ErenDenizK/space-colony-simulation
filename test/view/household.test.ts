import { describe, expect, it } from 'vitest';
import { runColony } from '../../src/core/colony/engine.ts';
import { living } from '../../src/core/colony/colony.ts';
import { createExperiment } from '../../src/core/experiment.ts';
import { PRESETS } from '../../src/core/planet/presets.ts';
import { companyOf, lifeAtHome } from '../../src/view/household.ts';

describe('life at home', () => {
  const { state } = runColony(createExperiment(PRESETS[0]!, 924, {}, 30));
  const sample = state.history.at(-1)!;

  it('follows the stores and the power of the colony', () => {
    const plenty = { ...sample, foodDays: 200, powerGeneration: 100, powerDemand: 100 };
    expect(lifeAtHome(plenty, true)).toEqual({ fortune: 'well', cold: false });
    expect(lifeAtHome({ ...plenty, foodDays: 2 }, true).fortune).toBe('empty');
    expect(lifeAtHome({ ...plenty, powerGeneration: 40 }, true)).toEqual({
      fortune: 'short',
      cold: true,
    });
    expect(lifeAtHome(plenty, false).fortune).toBe('empty');
  });

  it('puts the partner first, and strangers nowhere', () => {
    const everyone = living(state).map((person) => person.id);
    const married = living(state).find(
      (person) => person.partner !== null && !state.people[person.partner]!.end,
    )!;
    const company = companyOf(state, married, everyone, state.clock.day);
    expect(company[0]).toBe(married.partner);
    const close = new Set([
      married.partner,
      ...married.children,
      ...(married.parents ?? []),
      ...living(state)
        .filter((other) => other.parents?.includes(married.id))
        .map((other) => other.id),
    ]);
    for (const id of company) expect(close.has(id)).toBe(true);
  });
});

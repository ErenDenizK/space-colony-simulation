import { describe, expect, it } from 'vitest';
import { runColony } from '../../src/core/colony/engine.ts';
import { living } from '../../src/core/colony/colony.ts';
import { createExperiment } from '../../src/core/experiment.ts';
import { derivePlanet } from '../../src/core/planet/physics.ts';
import { PRESETS } from '../../src/core/planet/presets.ts';
import { companyOf, facadeFor, lifeAtHome, roomFor } from '../../src/view/household.ts';
import {
  FORTUNES,
  LAYOUTS,
  ROOM_VARIANTS,
  TRADES,
  belongings,
  roomVariant,
} from '../../src/view/objects/belongings.ts';

describe('a room', () => {
  it('has a version of its own for every trade, layout, and fortune', () => {
    const seen = new Set<number>();
    for (const trade of TRADES)
      for (const layout of LAYOUTS)
        for (const fortune of FORTUNES)
          for (const mirrored of [false, true])
            seen.add(roomVariant({ trade, layout, fortune, mirrored }));
    expect(seen.size).toBe(ROOM_VARIANTS);
    expect(Math.max(...seen)).toBe(ROOM_VARIANTS - 1);
  });

  it('keeps its people behind the glass and inside the walls', () => {
    for (const layout of LAYOUTS) {
      for (const mirrored of [false, true]) {
        const model = belongings(
          roomVariant({ trade: 'medic', layout, fortune: 'well', mirrored }),
        );
        expect(model.stands!.length).toBeGreaterThanOrEqual(3);
        for (const { at } of model.stands!) {
          expect(Math.abs(at[0] - (mirrored ? 0.85 : -0.85))).toBeLessThan(1.5);
          expect(at[2]).toBeGreaterThan(1.85);
          expect(at[2]).toBeLessThan(4.95);
        }
      }
    }
  });
});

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

  it('keeps the same room for the same person', () => {
    const person = living(state)[0]!;
    const life = lifeAtHome(sample, true);
    expect(roomFor(person, 0, 2, life)).toBe(roomFor(person, 0, 2, life));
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

describe('the front of a house', () => {
  it('fits the world outside', () => {
    const fronts = PRESETS.map((planet) =>
      facadeFor(derivePlanet(planet.parameters), planet.id === 'venus'),
    );
    expect(new Set(fronts).size).toBeGreaterThanOrEqual(3);
    expect(facadeFor(derivePlanet(PRESETS[0]!.parameters), true)).toBe('deck');
  });
});

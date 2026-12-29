/** The shades of the suits outside. */

import { describe, expect, it } from 'vitest';
import { FOUNDING_REHEARSAL, SharedLife } from '../../src/core/shared.ts';
import { runColony } from '../../src/core/colony/engine.ts';
import { DAYS_PER_YEAR, type ColonyState } from '../../src/core/colony/types.ts';
import { createExperiment } from '../../src/core/experiment.ts';
import { findPreset } from '../../src/core/planet/presets.ts';
import { ABOARD } from '../../src/view/errands.ts';
import { bedOf } from '../../src/view/moving-out.ts';
import { shadeIn, shadesOn } from '../../src/view/shades.ts';

/** What the shader makes of a shade. See `dyed` in `shaders/object.ts`. */
const wornIn = (shade: number): { second: boolean; faded: number } => ({
  second: shade > 0.75,
  faded: (shade * 7) % 1,
});

const { state: mars } = runColony(createExperiment(findPreset('mars'), 2, {}, 45));
const isHere = (state: ColonyState, id: number, day: number): boolean => {
  const { arrivedDay, bornDay, end } = state.people[id]!;
  return arrivedDay <= day && bornDay <= day && (!end || end.day > day);
};

describe('the suits of a household', () => {
  it('have one dye and are faded nearly alike, in every house', () => {
    let shared = 0;
    const apart: number[] = [];
    for (let year = 5; year < 45; year += 5) {
      const day = year * DAYS_PER_YEAR;
      const shadeOf = shadesOn(mars, day);
      const houses = new Map<number, number[]>();
      for (const { id } of mars.people) {
        const house = isHere(mars, id, day) ? bedOf(mars, id, day) : null;
        if (house !== null) houses.set(house, [...(houses.get(house) ?? []), shadeOf(id)]);
      }
      const worn = [...houses.values()].map((shades) => shades.map(wornIn));
      for (const suits of worn) {
        const faded = suits.map((suit) => suit.faded);
        expect(new Set(suits.map(({ second }) => second)).size).toBe(1);
        expect(Math.max(...faded) - Math.min(...faded)).toBeLessThanOrEqual(0.2 + 1e-9);
        if (suits.length > 1) {
          shared += 1;
          // And yet no two suits are quite the same.
          expect(new Set(faded).size).toBe(faded.length);
        }
      }
      apart.push(...worn.map(([first]) => first!.faded));
    }
    expect(shared).toBeGreaterThan(50);
    expect(Math.max(...apart) - Math.min(...apart)).toBeGreaterThan(0.6);
  });

  it('leave one household in four with the other dye, and never come near the border', () => {
    let second = 0;
    for (let house = 0; house < 2000; house += 1) {
      const suits = [1, 2, 3].map((person) => wornIn(shadeIn(`house ${house}`, person)));
      expect(new Set(suits.map((suit) => suit.second)).size).toBe(1);
      for (const { faded } of suits) expect(faded > 0.005 && faded < 0.995).toBe(true);
      if (suits[0]!.second) second += 1;
    }
    expect(second / 2000).toBeCloseTo(0.25, 1);
  });

  it('go by the family aboard the ship, whoever is asked first', () => {
    const life = new SharedLife(FOUNDING_REHEARSAL);
    const { state } = life.on(10);
    const aboard = state.people.filter(({ id }) => bedOf(state, id, 10) === ABOARD);
    expect(aboard.length).toBeGreaterThan(20);
    const [forth, back] = [shadesOn(state, 10), shadesOn(state, 10)];
    const shades = new Map(aboard.map(({ id }) => [id, forth(id)]));
    for (const { id } of aboard.toReversed()) expect(back(id)).toBe(shades.get(id));
    let related = 0;
    for (const { id, partner, parents } of aboard)
      for (const other of [...(partner === null ? [] : [partner]), ...(parents ?? [])]) {
        if (!shades.has(other)) continue;
        related += 1;
        const [one, two] = [wornIn(shades.get(id)!), wornIn(shades.get(other)!)];
        expect(one.second).toBe(two.second);
        expect(Math.abs(one.faded - two.faded)).toBeLessThanOrEqual(0.2 + 1e-9);
      }
    expect(related).toBeGreaterThan(5);
    expect(new Set([...shades.values()].map((shade) => wornIn(shade).second)).size).toBe(2);
  });
});

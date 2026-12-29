/**
 * Which shade of the two dyes everybody's suit has.
 *
 * A household dyes its cloth in one tub. So those who live together wear one color, and a stranger
 * sees from far away who belongs to whom.
 */

import type { ColonyState } from '../core/colony/types.ts';
import { clamp } from '../core/math.ts';
import { RandomStream } from '../core/random.ts';
import { ABOARD } from './errands.ts';
import { bedOf } from './moving-out.ts';

/** Share of the households that wear the first dye. */
const FIRST_DYE = 0.75;
/** How far a suit may be more or less faded than those of the same house, of all that fades. */
const OWN_WEAR = 0.1;
/** The shader takes the second dye above 0.75, and the fading from seven times the shade. */
const FADINGS = 7;
const SECOND_DYE = 6;

/** Shades of a day. Whoever asks for many people asks one of these, so each family is found once. */
export type Shades = (person: number) => number;

/** The shade of somebody in a household, from 0 to 1, as `dyed` in `shaders/object.ts` reads it. */
export function shadeIn(household: string, person: number): number {
  const theirs = new RandomStream('household suit', household);
  const dye = theirs.uniform() < FIRST_DYE ? 0 : SECOND_DYE;
  const own = new RandomStream('suit', person).between(-OWN_WEAR, OWN_WEAR);
  // It stays inside, or somebody would be new beside a family whose suits have all but faded.
  const faded = clamp(theirs.between(OWN_WEAR, 1 - OWN_WEAR) + own, 0.01, 0.99);
  return (dye + faded) / FADINGS;
}

/**
 * Finds the shades of a day. The household is the house. Aboard the ship, where everybody lives
 * under one roof, it is the family, by the first of them on the list.
 */
export function shadesOn(state: ColonyState, day: number): Shades {
  const households = new Map<number, string>();
  const isAboard = (id: number): boolean => {
    const { arrivedDay, bornDay, end } = state.people[id]!;
    const isHere = arrivedDay <= day && bornDay <= day && (!end || end.day > day);
    return isHere && (bedOf(state, id, day) ?? ABOARD) === ABOARD;
  };
  const findFamily = (first: number): void => {
    const family = new Set([first]);
    for (const id of family) {
      const { partners, parents, children } = state.people[id]!;
      const partner = partners.find(
        ({ from, until }) => from <= day && (until === null || until > day),
      );
      const siblings = (parents ?? []).flatMap((parent) => state.people[parent]!.children);
      for (const other of [...(partner ? [partner.id] : []), ...(parents ?? []), ...children])
        if (isAboard(other)) family.add(other);
      // Also those whose parents are dead or have never been here.
      for (const other of siblings) if (isAboard(other)) family.add(other);
    }
    const key = `family ${Math.min(...family)}`;
    for (const id of family) households.set(id, key);
  };
  return (person) => {
    if (!households.has(person)) {
      const bed = bedOf(state, person, day) ?? ABOARD;
      if (bed === ABOARD) findFamily(person);
      else households.set(person, `house ${bed}`);
    }
    return shadeIn(households.get(person)!, person);
  };
}

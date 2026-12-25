/**
 * Which house stands where a colony built one.
 *
 * `objects/src/homes/plan.ts` knows why a house is what it is. This file tells it about the world
 * and about the people the house was built for, and finds the version that was made ready.
 */

import { builtFor, planHome, type HomeWorld } from '../../objects/src/homes/plan.ts';
import { DAYS_PER_YEAR, type ColonyState } from '../core/colony/types.ts';
import type { PlanetFacts } from '../core/planet/physics.ts';
import { CRATES, homeVariant } from './objects/homes.ts';

const GROWN_UP_DAYS = 18 * DAYS_PER_YEAR;

/** What the builders of a house have to answer. */
export function homeWorldOf({ gravity, site, water }: PlanetFacts): HomeWorld {
  return {
    gravity,
    outsideBar: site.pressureBar,
    kelvin: site.temperatureKelvin,
    milliSievertPerYear:
      site.radiationMilliSievertPerYear + DAYS_PER_YEAR * site.beltMilliSievertPerDay,
    floats: site.kind === 'floating',
    icy: water === 'ice',
    dry: water === 'scarce',
  };
}

/** Share of the grown people alive on a day who were born here. */
function bornHereOn(day: number, { people }: ColonyState): number {
  const grown = people.filter(
    ({ arrivedDay, bornDay, end }) =>
      arrivedDay <= day && day - bornDay >= GROWN_UP_DAYS && !(end && end.day <= day),
  );
  return grown.filter(({ bornHere }) => bornHere).length / Math.max(1, grown.length);
}

/**
 * The version of every house in the catalog, by the number of its structure. It follows from who
 * moved in first, and that never changes, so a house looks the same on every day of the record.
 */
export function homesOf(state: ColonyState, facts: PlanetFacts): Map<number, number> {
  const world = homeWorldOf(facts);
  const crew = state.people.filter(({ arrivedDay }) => arrivedDay <= 0).length;
  const houses = state.structures.filter(({ kind }) => kind === 'house');
  return new Map(
    houses.map(({ id, builtDay }, number) => {
      // Nobody has lived in it yet, so it was built by those who were there.
      const bornHere = builtFor(id, state.people) ?? bornHereOn(builtDay, state);
      const plan = planHome(world, { number, crew, bornHere });
      const { way } = plan;
      return [id, way === 'crate' ? id % CRATES : homeVariant({ ...plan, way }, number)];
    }),
  );
}

/**
 * Which house stands where a colony built one.
 *
 * `objects/src/homes/plan.ts` knows why a house is what it is. This file tells it about the world
 * and about the people the house was built for, and finds the version that was made ready.
 */

import { grownId, grownOn, grownWorld } from '../../objects/src/homes/grown.ts';
import { planHome, type HomeWorld } from '../../objects/src/homes/plan.ts';
import { DAYS_PER_YEAR, type ColonyState, type Site } from '../core/colony/types.ts';
import type { PlanetFacts } from '../core/planet/physics.ts';
import { RandomStream } from '../core/random.ts';
import { CRATES, GROWN_IDS, homeVariant, outlinesFor } from './objects/homes.ts';
import type { Placement } from './settlement.ts';
import { wishesOf } from './wishes.ts';

/** Ages at which people found a household of their own and need a house, in days. */
const FOUNDING_DAYS = [18 * DAYS_PER_YEAR, 36 * DAYS_PER_YEAR] as const;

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

/** Share of the young grown people alive on a day who were born here. A house is built for them. */
function bornHereOn(day: number, { people }: ColonyState): number {
  const [from, to] = FOUNDING_DAYS;
  const young = people.filter(
    ({ arrivedDay, bornDay, end }) =>
      arrivedDay <= day && day - bornDay >= from && day - bornDay < to && !(end && end.day <= day),
  );
  return young.filter(({ bornHere }) => bornHere).length / Math.max(1, young.length);
}

/** So many homes in a row, in the order of building, never look the same. */
const APART = 3;

/**
 * The version of every house in the catalog, by the number of its structure.
 *
 * A house looks the same on every day of the record, and in a colony that still lives, it must not
 * change when its first people move in. So it follows only from what was known on the day it was
 * begun. A lot decides whether those who built it were born here, with their share of the
 * young people of that day, who found the new households. In the years between, both ways to build stand side by side.
 */
export function homesOf(state: ColonyState, facts: PlanetFacts): Map<number, number> {
  if (state.ship) {
    const versions = versionsOnPlots(state, facts);
    return new Map(state.structures.map(({ id, plot }) => [id, versions.get(plot)!]));
  }
  const world = homeWorldOf(facts);
  const crew = state.people.filter(({ arrivedDay }) => arrivedDay <= 0).length;
  const houses = state.structures.filter(({ kind }) => kind === 'house');
  const crates: number[] = [];
  const wishOn = wishesOf(state);
  return new Map(
    houses.map(({ id, builtDay }, number) => {
      const lot = new RandomStream('home', id);
      const bornHere = lot.chance(bornHereOn(builtDay, state)) ? 1 : 0;
      const plan = planHome(world, { number, crew, bornHere });
      const { way } = plan;
      if (way !== 'crate')
        return [
          id,
          homeVariant(
            { ...plan, way },
            number,
            way === 'coil' ? wishOn(builtDay, outlinesFor({ ...plan, way })) : undefined,
          ),
        ];
      const crate = nextCrate(id, crates);
      crates.push(crate);
      return [id, crate];
    }),
  );
}

/**
 * The version of everything in a town that people build themselves, by the number of its plot.
 *
 * There, a site shows for hours what its building will be. A building gets its own number only when
 * it is finished, so its version follows from its plot and from the day on which people staked it
 * out.
 */
export function versionsOnPlots(state: ColonyState, facts: PlanetFacts): Map<number, number> {
  const world = homeWorldOf(facts);
  const crew = state.people.filter(({ arrivedDay }) => arrivedDay <= 0).length;
  const stakedOn = ({ decision }: Site): number =>
    decision === null ? 0 : state.log[decision]!.day;
  const all = [...state.structures, ...state.projects].sort((a, b) => a.plot - b.plot);
  const crates: number[] = [];
  const wishOn = wishesOf(state);
  let number = 0;
  return new Map(
    all.map((site) => {
      const { kind, plot } = site;
      if (kind !== 'house') return [plot, plot];
      const lot = new RandomStream('home', plot);
      const bornHere = lot.chance(bornHereOn(stakedOn(site), state)) ? 1 : 0;
      const plan = planHome(world, { number, crew, bornHere });
      number += 1;
      const { way } = plan;
      if (way !== 'crate')
        return [
          plot,
          homeVariant(
            { ...plan, way },
            number - 1,
            way === 'coil' ? wishOn(stakedOn(site), outlinesFor({ ...plan, way })) : undefined,
          ),
        ];
      const crate = nextCrate(plot, crates);
      crates.push(crate);
      return [plot, crate];
    }),
  );
}

/**
 * Homes that follow one another in time stand side by side, and two tents with the same patches must
 * not. Whatever was built before stays as it is.
 */
function nextCrate(luck: number, before: readonly number[]): number {
  let crate = luck % CRATES;
  while (before.slice(1 - APART).includes(crate)) crate = (crate + 1) % CRATES;
  return crate;
}

/**
 * What people have added to the crates among these placements, each on the spot of its crate. The
 * second stage takes the place of the first. Houses built from what was found here do not grow.
 */
export function additionsTo(
  placements: readonly Placement[],
  state: ColonyState,
  facts: PlanetFacts,
): Placement[] {
  const world = grownWorld(homeWorldOf(facts));
  return placements.flatMap((house, on): Placement[] => {
    const { kind, structure, variant, x, y, z, heading, scale } = house;
    if (kind !== 'house' || structure === null || variant >= CRATES) return [];
    const [first, second] = grownOn(structure, state.people, state.clock.day);
    const stage = (number: 1 | 2, from: number, until?: number): Placement => ({
      kind: 'grown',
      structure: null,
      variant: GROWN_IDS.indexOf(grownId(world, number, variant)),
      ...{ x, y, z, heading, scale, on, from },
      ...(until !== undefined && { until }),
    });
    return [
      ...(first === null ? [] : [stage(1, first, second ?? undefined)]),
      ...(second === null ? [] : [stage(2, second)]),
    ];
  });
}

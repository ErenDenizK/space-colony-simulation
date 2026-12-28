/**
 * Five ways to load one ship, each by somebody sensible who is afraid of something else. They are
 * a beginning for whoever stands at the pier, and the measure of whether the choice matters.
 */

import { candidatesOf, type Candidate } from './candidates.ts';
import type { Craft, Crate, Experiment, Load } from './types.ts';
import { derivePlanet } from '../planet/physics.ts';

export type Plan = 'stores' | 'hands' | 'makers' | 'power' | 'healers';
export const PLANS: readonly Plan[] = ['stores', 'hands', 'makers', 'power', 'healers'];

interface Idea {
  name: string;
  /** Share of the planned places that is used. */
  places: number;
  /** Crafts, the most wanted first. One name twice means two people. */
  crafts: Craft[];
  /** What is carried aboard, in this order. */
  crates: [Crate, number][];
  /** What makes somebody else worth a place. */
  worth: (household: readonly Candidate[]) => number;
}

const isHand = ({ ageYears }: Candidate): boolean => ageYears >= 16 && ageYears < 62;
const share = (household: readonly Candidate[], test: (one: Candidate) => boolean): number =>
  household.filter(test).length / household.length;
const hands = (household: readonly Candidate[]): number =>
  share(household, isHand) + 0.3 * share(household, (one) => one.partner !== null);

function ideasFor(experiment: Experiment): Record<Plan, Idea> {
  const { site } = derivePlanet(experiment.planet.parameters);
  const drills = site.kind === 'ground' ? 1 : 0;
  return {
    stores: {
      name: 'Full stores',
      places: 0.8,
      crafts: ['surgery', 'tools', 'chips', 'seeds', 'fuel'],
      crates: [
        ['medicine', 1],
        ['food', 2],
        ['seed-vault', 1],
        ['spares', 3],
        ['food', 2],
        ['spares', 40],
      ],
      worth: hands,
    },
    hands: {
      name: 'As many as the ship can carry',
      places: 1.15,
      crafts: ['surgery', 'tools', 'wells', 'chips'],
      crates: [
        ['medicine', 1],
        ['chip-line', 1],
        ['machine-tools', 1],
        ['food', 2],
      ],
      worth: hands,
    },
    makers: {
      name: 'What makes things',
      places: 0.85,
      crafts: ['tools', 'chips', 'tools', 'chips', 'surgery', 'wells'],
      crates: [
        ['machine-tools', 1],
        ['chip-line', 1],
        ['library', 1],
        ['drill', drills],
        ['machine-tools', 2],
      ],
      worth: hands,
    },
    power: {
      name: 'Light for every night',
      places: 0.85,
      crafts: ['fuel', 'wells', 'fuel', 'tools', 'chips', 'surgery'],
      crates: [
        ['reactor', 1],
        ['drill', drills],
        ['medicine', 1],
        ['chip-line', 1],
        ['machine-tools', 1],
        ['reactor', 3],
      ],
      worth: hands,
    },
    healers: {
      name: 'Children, and who teaches and heals',
      places: 1,
      crafts: ['surgery', 'seeds', 'surgery', 'seeds', 'tools', 'chips'],
      crates: [
        ['clinic', 1],
        ['medicine', 2],
        ['library', 1],
        ['seed-vault', 1],
        ['chip-line', 1],
        ['medicine', 1],
        ['food', 2],
      ],
      worth: (household) =>
        share(household, ({ ageYears }) => ageYears < 16) + 0.01 * household.length,
    },
  };
}

/** Whole households, those with a wanted craft first, until the places are full. */
function choose(experiment: Experiment, { places, crafts, worth }: Idea): number[] {
  const list = candidatesOf(experiment);
  const seats = Math.round(experiment.colony.crew * places);
  const households = new Map<number, Candidate[]>();
  for (const one of list) {
    const known = households.get(one.household);
    if (known) known.push(one);
    else households.set(one.household, [one]);
  }
  const chosen = new Set<Candidate[]>();
  let count = 0;
  const take = (household: Candidate[] | undefined): void => {
    if (!household || chosen.has(household) || count + household.length > seats) return;
    chosen.add(household);
    count += household.length;
  };
  for (const craft of crafts)
    take(
      [...households.values()]
        .filter(
          (household) => !chosen.has(household) && household.some((one) => one.craft === craft),
        )
        .sort((a, b) => a.length - b.length || worth(b) - worth(a))[0],
    );
  // Whoever plans has decided which crafts are worth a place, so the others wait for the last ones.
  const isExtra = (household: readonly Candidate[]): number =>
    Number(household.some(({ craft }) => craft !== null));
  for (const household of [...households.values()].sort(
    (a, b) => isExtra(a) - isExtra(b) || worth(b) - worth(a) || a[0]!.id - b[0]!.id,
  ))
    take(household);
  return [...chosen].flatMap((household) => household.map(({ id }) => id)).sort((a, b) => a - b);
}

/** One of the five loads for this ship. */
export function suggest(experiment: Experiment, plan: Plan): Load {
  const idea = ideasFor(experiment)[plan];
  return {
    name: idea.name,
    people: choose(experiment, idea),
    crates: idea.crates
      .filter(([, count]) => count > 0)
      .map(([crate, count]) => ({ crate, count })),
  };
}

export function withLoad(experiment: Experiment, load: Load): Experiment {
  return { ...experiment, colony: { ...experiment.colony, load } };
}

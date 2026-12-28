/**
 * The list at home: everybody who would go, about twice as many as there are places.
 *
 * Whoever loads a ship chooses among these people. A few of them have a craft that nobody else
 * has, and most of them belong to somebody. Who takes a driller with three children has three
 * places less, and who takes her alone has left three children behind.
 *
 * The list follows from the experiment, so a link that names people by number always means the
 * same ones.
 */

import { clamp } from '../math.ts';
import { fate } from './colony.ts';
import { FIRST_NAMES_FEMALE, FIRST_NAMES_MALE, LAST_NAMES } from './content.ts';
import {
  FEWEST_WITH_FAMILIES,
  TRADES,
  giveTrades,
  planFamilies,
  type Household,
  type Settler,
} from './settlers.ts';
import { WORKING_AGE } from './systems/labor.ts';
import type { Craft, Experiment, Occupation } from './types.ts';

export interface Candidate {
  id: number;
  household: number;
  name: string;
  female: boolean;
  ageYears: number;
  occupation: Occupation | null;
  skill: number;
  craft: Craft | null;
  /** Numbers on this list. */
  partner: number | null;
  parents: number[];
  children: number[];
  togetherYears: number;
}

/** People on the list for each place aboard. */
const WAITING = 2;

/** The trade that each craft grows out of. */
export const TRADE_OF: Readonly<Record<Craft, Occupation>> = {
  wells: 'miner',
  fuel: 'engineer',
  tools: 'engineer',
  chips: 'engineer',
  surgery: 'medic',
  seeds: 'grower',
};
export const CRAFTS = Object.keys(TRADE_OF) as Craft[];

/** What somebody with this craft can do that nobody else can. */
export const CAN: Readonly<Record<Craft, string>> = {
  wells: 'drill a deep well',
  fuel: 'set up a reactor',
  tools: 'make the tools that make tools',
  chips: 'make chips',
  surgery: 'operate, and make medicine',
  seeds: 'breed seed that a sickness does not know',
};

/** A crew between two flights: grown-ups without ties, as `engine.ts` lands them. */
function planCrew(experiment: Experiment, count: number): Household[] {
  return Array.from({ length: count }, (_, i) => [
    {
      ageYears: fate(experiment, 'list crew', i).between(23, 41),
      parents: [],
      togetherYears: 0,
    },
  ]);
}

/** How many people on a list have each craft: rare, and never only one. */
function holdersOnList(count: number): number {
  return clamp(Math.round(count / 45), 2, 4);
}

function shareCrafts(experiment: Experiment, list: readonly Candidate[]): void {
  const each = holdersOnList(list.length);
  for (const craft of CRAFTS) {
    const random = fate(experiment, 'list craft', craft);
    for (let i = 0; i < each; i += 1) {
      const free = list.filter(
        (one) => one.craft === null && one.occupation === TRADE_OF[craft] && one.ageYears >= 23,
      );
      const any = list.filter((one) => one.craft === null && one.ageYears >= 23);
      const pool = free.length > 0 ? free : any;
      if (pool.length === 0) return;
      const one = random.pick(pool);
      one.craft = craft;
      one.skill = clamp(one.skill + 0.15, 0.6, 1);
    }
  }
}

/** Gives first names that nobody on the list has twice, as long as there are enough of them. */
function nameAll(
  experiment: Experiment,
  households: readonly Household[],
  list: Candidate[],
): void {
  const taken = new Map<string, number>();
  const pick = (names: readonly string[], ...key: (string | number)[]): string => {
    const least = Math.min(...names.map((name) => taken.get(name) ?? 0));
    const name = fate(experiment, 'list name', ...key).pick(
      names.filter((one) => (taken.get(one) ?? 0) === least),
    );
    taken.set(name, least + 1);
    return name;
  };
  let id = 0;
  households.forEach((household, index) => {
    const names: string[] = [];
    const families = [pick(LAST_NAMES, 'family', index), pick(LAST_NAMES, 'other', index)];
    household.forEach((one, at) => {
      const person = list[id]!;
      const isPartner = one.partner !== undefined && household.indexOf(one.partner) < at;
      // Partners keep their names, and everybody else in a household shares the first one.
      const family = families[isPartner ? 1 : 0]!;
      names.push(family);
      person.name = `${pick(person.female ? FIRST_NAMES_FEMALE : FIRST_NAMES_MALE, 'first', id)} ${family}`;
      id += 1;
    });
  });
}

const lists = new WeakMap<Experiment, readonly Candidate[]>();

/** How many people the ship was planned for. */
export function berthsOf({ colony }: Experiment): number {
  return colony.crew;
}

/** Everybody on the list, household by household. */
export function candidatesOf(experiment: Experiment): readonly Candidate[] {
  const known = lists.get(experiment);
  if (known) return known;
  const { crew, party, training } = experiment.colony;
  const count = crew * WAITING;
  const asFamilies = party === 'families' && crew >= FEWEST_WITH_FAMILIES;
  const households = asFamilies
    ? planFamilies({ ...experiment, colony: { ...experiment.colony, crew: count } })
    : planCrew(experiment, count);
  const all = households.flat();
  const numbers = new Map<Settler, number>(all.map((one, id) => [one, id]));
  const trades: Map<Settler, Occupation> = asFamilies
    ? giveTrades(all.filter(({ ageYears }) => ageYears >= WORKING_AGE))
    : new Map(all.map((one, i) => [one, TRADES[i % TRADES.length]!]));
  const list = households.flatMap((household, index) =>
    household.map((one): Candidate => {
      const id = numbers.get(one)!;
      const random = fate(experiment, 'list person', id);
      const byChance = random.chance(0.5);
      const occupation = trades.get(one) ?? null;
      return {
        id,
        household: index,
        name: '',
        female: one.female ?? byChance,
        ageYears: one.ageYears,
        occupation,
        skill: occupation ? clamp(0.45 + 0.5 * training + random.normal(0, 0.12), 0.2, 1) : 0,
        craft: null,
        partner: one.partner ? numbers.get(one.partner)! : null,
        parents: one.parents.map((parent) => numbers.get(parent)!),
        children: [],
        togetherYears: Math.max(one.togetherYears, one.partner?.togetherYears ?? 0),
      };
    }),
  );
  for (const { id, parents } of list) for (const parent of parents) list[parent]!.children.push(id);
  shareCrafts(experiment, list);
  nameAll(experiment, households, list);
  lists.set(experiment, list);
  return list;
}

/** Nobody small goes without somebody who looks after them. */
export function canGo(list: readonly Candidate[], chosen: ReadonlySet<number>): number[] {
  return [...chosen]
    .filter((id) => {
      const one = list[id];
      if (!one) return false;
      return one.ageYears >= WORKING_AGE || one.parents.some((parent) => chosen.has(parent));
    })
    .sort((a, b) => a - b);
}

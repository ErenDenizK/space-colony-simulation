/**
 * Who comes down the ramp of the first ship.
 *
 * A work crew is grown-ups between 23 and 41 without ties, and `engine.ts` lands them one by one.
 * Families bring what they had at home: partners of many years, children, a few old parents, and
 * some who are single.
 *
 * The shares follow three real parties that went to stay: the Mimosa of 1865 with 34% children and
 * 28 couples among 153 people (https://en.wikipedia.org/wiki/Y_Wladfa, excerpt only), the Mayflower
 * of 1620 with 32% children and 18 wives among 102 (https://www.pilgrimhall.org/women-girls-on-the-mayflower/,
 * excerpt only), and the Donner party of 1846 with 46% children and 6% older than 54
 * (https://pmc.ncbi.nlm.nih.gov/articles/PMC1022425). We stay with the ships, which had fewer
 * children, and a little below the old of the Donner party: whoever lands has to build a town, and
 * only grown-ups work. The ages within these shares are invented.
 */

import { clamp } from '../math.ts';
import { fate } from './colony.ts';
import { addPerson } from './systems/population.ts';
import { WORKING_AGE } from './systems/labor.ts';
import {
  DAYS_PER_YEAR,
  type ColonyContext,
  type ColonyParameters,
  type ColonyState,
  type Experiment,
  type Occupation,
  type Party,
  type Person,
} from './types.ts';

/**
 * Fewer people than this land as a work crew, whatever was wished. Of 24 small parties of families
 * in slow foundings on Maren, none of 6 people lived for five years, 4 to 7 of 8, 23 or 24 of 9,
 * and all from 10 people on. Two more leave room for other worlds (invented).
 */
export const FEWEST_WITH_FAMILIES = 12;

/** Who really lands. An experiment that does not say so sends a work crew, as all of them once did. */
export function partyOf({ crew, party }: Pick<ColonyParameters, 'crew' | 'party'>): Party {
  return party === 'families' && crew >= FEWEST_WITH_FAMILIES ? 'families' : 'crew';
}

const CHILDREN_SHARE = 1 / 3;
const COUPLES_PER_PERSON = 0.183;
const OLD_SHARE = 1 / 25;
/** One child in so many has only one parent aboard (invented). */
const ONE_PARENT_IN = 12;
/** A house has five beds. */
const MOST_CHILDREN = 3;
const MOST_IN_A_HOUSEHOLD = 5;
/** Nobody takes a baby along, and at sixteen a child is a pair of hands. */
const YOUNGEST = 2;
const OLDEST_CHILD = 15.9;
/** Years between two children, the least and the most (invented). */
const GAP_YEARS = [2, 4] as const;
/** Age of the younger parent at the first child, where that fits (invented). */
const FIRST_CHILD_AT = [20, 31] as const;
/** From this age on, people get a trade that is done indoors if one is left. */
const OLD_HANDS = 56;

/** The trades go round among the grown-ups, so that seven of them hold every one. */
export const TRADES: readonly Occupation[] = [
  'engineer',
  'grower',
  'builder',
  'engineer',
  'medic',
  'teacher',
  'miner',
  'builder',
  'engineer',
  'grower',
];
const INDOORS: readonly Occupation[] = ['teacher', 'medic', 'grower'];

/** Somebody who is still at home and packs. */
export interface Settler {
  ageYears: number;
  /** Undefined where chance decides, as for everybody else. */
  female?: boolean;
  partner?: Settler;
  parents: Settler[];
  /** Years that the couple has been together at the landing. */
  togetherYears: number;
}
export type Household = Settler[];

const settler = (ageYears: number, more: Partial<Settler> = {}): Settler => ({
  ageYears,
  parents: [],
  togetherYears: 0,
  ...more,
});

const youngerOf = (parents: readonly Settler[]): number =>
  Math.min(...parents.map(({ ageYears }) => ageYears));

/** One couple. One in twenty is of one sex, as among those who find each other here. */
function planCouple(experiment: Experiment, index: number): Household {
  const random = fate(experiment, 'settlers couple', index);
  const one = settler(random.between(24, 42), { female: true });
  const other = settler(Math.max(20, one.ageYears + random.between(-3, 6)), { female: false });
  if (random.chance(0.05)) one.female = other.female = random.chance(0.5);
  one.partner = other;
  other.partner = one;
  one.togetherYears = other.togetherYears =
    1 + 0.4 * Math.max(0, youngerOf([one, other]) - 20) * random.uniform();
  return [one, other];
}

/** How many children each household brings, dealt out one by one to those who are old enough. */
function dealChildren(experiment: Experiment, couples: readonly Household[], children: number) {
  const counts = couples.map(() => 0);
  const roomFor = couples.map((parents) =>
    clamp(Math.floor((youngerOf(parents) - FIRST_CHILD_AT[0] - 1) / 2.6), 0, MOST_CHILDREN),
  );
  for (let i = 0; i < children; i += 1) {
    const open = (most: (index: number) => number): number[] =>
      couples.map((_, index) => index).filter((index) => counts[index]! < most(index));
    const fitting = open((index) => roomFor[index]!);
    const all = fitting.length > 0 ? fitting : open(() => MOST_CHILDREN);
    counts[fate(experiment, 'settlers child', i).pick(all)]! += 1;
  }
  return counts;
}

/** Gives a household its children, the oldest first. The parents have been together for longer. */
function addChildren(experiment: Experiment, household: Household, count: number, index: number) {
  if (count === 0) return;
  const parents = [...household];
  const random = fate(experiment, 'settlers ages', index);
  const younger = youngerOf(parents);
  const least = YOUNGEST + GAP_YEARS[0] * (count - 1);
  const oldest = random.between(
    clamp(younger - FIRST_CHILD_AT[1], least, OLDEST_CHILD - 1),
    clamp(younger - FIRST_CHILD_AT[0], least + 0.5, OLDEST_CHILD),
  );
  const gaps = Array.from({ length: count - 1 }, () => random.between(...GAP_YEARS));
  const span = gaps.reduce((sum, years) => sum + years, 0);
  // The youngest is two at least, so a long row of children stands closer together.
  const share = span > 0 ? Math.min(1, (oldest - YOUNGEST) / span) : 1;
  let ageYears = oldest;
  for (let i = 0; i < count; i += 1) {
    household.push(settler(ageYears, { parents }));
    ageYears -= (gaps[i] ?? 0) * share;
  }
  for (const parent of parents) parent.togetherYears = Math.max(parent.togetherYears, oldest + 1);
}

/** Brings the widowed parent of somebody aboard, in a household that has a bed for them. */
function addOldPerson(experiment: Experiment, households: Household[], index: number): void {
  const random = fate(experiment, 'settlers old', index);
  const isGrown = ({ ageYears }: Settler): boolean => ageYears >= 30;
  const open = households.filter(
    (household) =>
      household.length < MOST_IN_A_HOUSEHOLD &&
      household.some(isGrown) &&
      household.every(({ ageYears }) => ageYears < OLD_HANDS),
  );
  // In a very small and young party, the old one is nobody's parent.
  if (open.length === 0) {
    households.push([settler(random.between(OLD_HANDS, 72))]);
    return;
  }
  const household = random.pick(open);
  const child = random.pick(household.filter(isGrown));
  const old = settler(clamp(child.ageYears + random.between(22, 34), OLD_HANDS, 72));
  child.parents = [old];
  household.push(old);
}

/** Everybody who lands, household by household. */
export function planFamilies(experiment: Experiment): Household[] {
  const { crew } = experiment.colony;
  const children = Math.round(crew * CHILDREN_SHARE);
  const couples = Math.max(1, Math.round(crew * COUPLES_PER_PERSON));
  const old = Math.round(crew * OLD_SHARE);
  const households = Array.from({ length: couples }, (_, i) => planCouple(experiment, i));
  const singles = Array.from({ length: crew - children - 2 * couples - old }, (_, i) => [
    settler(fate(experiment, 'settlers single', i).between(20, 45)),
  ]);
  const alone = singles
    .filter(([one]) => one!.ageYears > 27)
    .slice(0, Math.round(children / ONE_PARENT_IN));
  const counts = dealChildren(experiment, households, children - alone.length);
  households.forEach((household, i) => addChildren(experiment, household, counts[i]!, i));
  alone.forEach((household, i) => addChildren(experiment, household, 1, couples + i));
  households.push(...singles);
  for (let i = 0; i < old; i += 1) addOldPerson(experiment, households, i);
  return households;
}

/** Shares out the trades. Old people get one that is done indoors, as long as there is one left. */
export function giveTrades(workers: readonly Settler[]): Map<Settler, Occupation> {
  const left = workers.map((_, i) => TRADES[i % TRADES.length]!);
  const given = new Map<Settler, Occupation>();
  const isOld = ({ ageYears }: Settler): boolean => ageYears >= OLD_HANDS;
  for (const worker of [...workers.filter(isOld), ...workers.filter((one) => !isOld(one))]) {
    const indoors = isOld(worker) ? left.findIndex((trade) => INDOORS.includes(trade)) : 0;
    given.set(worker, left.splice(Math.max(0, indoors), 1)[0]!);
  }
  return given;
}

export const familyName = ({ name }: Person): string => name.split(' ').at(-1)!;

/**
 * Lands a party of families, with all that they are to each other. Partners keep their names. All
 * children of a couple share the name of one parent, and an old parent has the name of the child.
 */
export function landFamilies(context: ColonyContext): void {
  const { experiment } = context;
  const { training } = experiment.colony;
  const households = planFamilies(experiment);
  const trades = giveTrades(households.flat().filter(({ ageYears }) => ageYears >= WORKING_AGE));
  const landed = new Map<Settler, Person>();
  households.forEach((household, index) => {
    const isFirst = fate(experiment, 'settlers name', index).chance(0.5);
    for (const one of household) {
      const parents = one.parents.filter((parent) => landed.has(parent));
      const kin =
        parents.length > 0
          ? parents[isFirst ? 0 : parents.length - 1]
          : household.find((other) => landed.has(other) && other.parents.includes(one));
      const random = fate(experiment, 'settlers skill', landed.size);
      const skill = clamp(0.45 + 0.5 * training + random.normal(0, 0.12), 0.2, 1);
      const occupation = trades.get(one) ?? null;
      landed.set(
        one,
        addPerson(context, {
          ageYears: one.ageYears,
          bornHere: false,
          occupation,
          skill: occupation ? skill : 0,
          ...(one.female === undefined ? {} : { female: one.female }),
          ...(kin ? { family: familyName(landed.get(kin)!) } : {}),
        }),
      );
    }
  });
  for (const [one, person] of landed) {
    if (one.partner) {
      const { id } = landed.get(one.partner)!;
      const years = Math.max(one.togetherYears, one.partner.togetherYears);
      person.partner = id;
      person.partners.push({
        id,
        from: -Math.round(years * DAYS_PER_YEAR),
        until: null,
        end: null,
      });
    }
    if (one.parents.length === 0) continue;
    const parents = one.parents.map((parent) => landed.get(parent)!);
    person.parents = parents.map(({ id }) => id);
    // The oldest child comes first, as with children who are born here.
    for (const parent of parents) parent.children.push(person.id);
  }
}

/** Whether somebody came with the first ship. */
const cameFirst = ({ arrivedDay, bornHere }: Person): boolean => arrivedDay <= 0 && !bornHere;

/**
 * Who belonged together when the first ship landed: lists of person numbers, the largest first and
 * single people last. It follows from ties that are older than the landing, so it can be asked on
 * any later day and always says the same. A work crew has none, and everybody is on their own.
 */
export function householdsAtLanding({ people }: Pick<ColonyState, 'people'>): number[][] {
  const seen = new Set<number>();
  const households: number[][] = [];
  for (const person of people) {
    if (!cameFirst(person) || seen.has(person.id)) continue;
    const household: number[] = [];
    const open = [person.id];
    while (open.length > 0) {
      const id = open.pop()!;
      if (seen.has(id) || !cameFirst(people[id]!)) continue;
      seen.add(id);
      household.push(id);
      const { partners, parents, children } = people[id]!;
      open.push(...partners.filter(({ from }) => from < 0).map((bond) => bond.id));
      open.push(...(parents ?? []), ...children);
    }
    households.push(household.sort((a, b) => a - b));
  }
  return households.sort((a, b) => b.length - a.length || a[0]! - b[0]!);
}

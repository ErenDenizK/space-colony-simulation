/** Couples, births, growing up, and choosing a trade. Homes are in `homes.ts`. */

import { clamp, smoothstep } from '../../math.ts';
import type { PlanetFacts } from '../../planet/physics.ts';
import { HOURS_OUTSIDE_OTHERS, coverAt, doseShare } from '../../planet/rays.ts';
import { happensWithin, type RandomStream } from '../../random.ts';
import {
  ageYears,
  currentHome,
  fate,
  living,
  luckOfEach,
  recentEvents,
  record,
  standing,
  structureName,
  structuresOf,
  takeUpTrade,
} from '../colony.ts';
import { FIRST_NAMES_FEMALE, FIRST_NAMES_MALE, HOUSE_CAPACITY, LAST_NAMES } from '../content.ts';
import { peopleAboard, shipBeds } from '../home-ship.ts';
import { daysOnSite } from '../moving.ts';
import { updateShortage } from '../trouble.ts';
import {
  DAYS_PER_YEAR,
  OCCUPATIONS,
  STEP_DAYS,
  type ColonyContext,
  type ColonyState,
  type ColonySystem,
  type Occupation,
  type Person,
  type Site,
} from '../types.ts';
import { ambitionOf, skillCeiling } from '../ways.ts';
import { assignHomes } from './homes.ts';
import { WORKING_AGE } from './labor.ts';

export interface NewPerson {
  ageYears: number;
  bornHere: boolean;
  parents?: readonly Person[];
  occupation: Occupation | null;
  skill: number;
  /** Decided by chance where nobody says it. */
  female?: boolean;
  /** The family name, where it is known already. */
  family?: string;
}

/** One of the names that the fewest people here have, because the log calls people by them. */
function rarest(random: RandomStream, names: readonly string[], taken: readonly string[]): string {
  const uses = new Map<string, number>();
  for (const name of taken) uses.set(name, (uses.get(name) ?? 0) + 1);
  const least = Math.min(...names.map((name) => uses.get(name) ?? 0));
  return random.pick(names.filter((name) => (uses.get(name) ?? 0) === least));
}

/** A name for a town that builds itself. Two people who live there never have the same one. */
function nameApart(
  state: ColonyState,
  random: RandomStream,
  female: boolean,
  { parents, family: known }: NewPerson,
): string {
  const names = living(state).map((person) => person.name.split(' '));
  const inherited = known ?? parents?.[random.integer(0, 1)]?.name.split(' ').at(-1);
  const family =
    inherited ??
    rarest(
      random,
      LAST_NAMES,
      names.map((name) => name.at(-1)!),
    );
  const used = names.filter((name) => name.at(-1) === family).map((name) => name[0]);
  const all = female ? FIRST_NAMES_FEMALE : FIRST_NAMES_MALE;
  const left = all.filter((name) => !used.includes(name));
  const first = rarest(
    random,
    left.length > 0 ? left : all,
    names.map((name) => name[0]!),
  );
  return `${first} ${family}`;
}

export function addPerson(context: ColonyContext, draft: NewPerson): Person {
  const { state } = context;
  const id = state.counters.person;
  state.counters.person += 1;
  // Traits depend only on the seed and the number, not on the day of arrival.
  const random = fate(context.experiment, 'person', id);
  const byChance = random.chance(0.5);
  const female = draft.female ?? byChance;
  const nameByChance = (): string => {
    const familyName =
      draft.parents?.[random.integer(0, 1)]?.name.split(' ').at(-1) ?? random.pick(LAST_NAMES);
    return `${random.pick(female ? FIRST_NAMES_FEMALE : FIRST_NAMES_MALE)} ${familyName}`;
  };
  const name =
    // Where many share a family name, two of them would soon be called the same.
    context.experiment.founding === 'gradual' || draft.family
      ? nameApart(state, random, female, draft)
      : nameByChance();
  const bornDay = Math.round(state.clock.day - draft.ageYears * DAYS_PER_YEAR);
  const person: Person = {
    id,
    name,
    female,
    bornDay,
    arrivedDay: state.clock.day,
    bornHere: draft.bornHere,
    parents: draft.parents?.map((parent) => parent.id) ?? null,
    partner: null,
    children: [],
    occupation: null,
    trades: [],
    skill: draft.skill,
    health: 0.95,
    morale: 0.65,
    temperament: clamp(random.normal(0, 0.08), -0.2, 0.2),
    doseMilliSievert: 0,
    homes: [],
    claim: null,
    friends: [],
    quarrels: [],
    grief: 0,
    misses: null,
    alone: [],
    partners: [],
    end: null,
  };
  if (draft.occupation) takeUpTrade(state, person, draft.occupation);
  state.people.push(person);
  return person;
}

/** The trade that is shortest of hands compared with its work. */
export function scarcestTrade(context: ColonyContext): Occupation {
  const { capacity, demand } = context.state.labor;
  let scarcest: Occupation = 'builder';
  let lowest = capacity.builder / Math.max(20, demand.engineer * 0.6);
  for (const occupation of OCCUPATIONS) {
    if (occupation === 'builder') continue;
    const ratio = (capacity[occupation] + 1) / (demand[occupation] + 1);
    if (ratio < lowest) {
      lowest = ratio;
      scarcest = occupation;
    }
  }
  return scarcest;
}

function areKin(a: Person, b: Person): boolean {
  if (a.parents?.includes(b.id) || b.parents?.includes(a.id)) return true;
  return (
    a.parents !== null && b.parents !== null && a.parents.some((id) => b.parents?.includes(id))
  );
}

/** Shortest time between the loss of a partner and a new one (invented). */
const MOURNING_DAYS = 1.5 * DAYS_PER_YEAR;
const COURTING_HEALTH = 0.5;

/** How much more often friends and neighbors find each other than strangers do (invented). */
const FRIENDS_FIRST = 12;
const NEIGHBORS_FIRST = 4;
/** Days of work on one site after which two people know each other (invented). */
const WORKED_TOGETHER = 10;
/** In a place with fewer people, everybody hears of a new couple. */
const SMALL_PLACE = 150;

/** How two people know each other, or null if they have only met. */
function howTheyKnow(
  state: ColonyState,
  person: Person,
  other: Person,
  sites: readonly Site[],
): { weight: number; how: string } | null {
  const home = currentHome(person);
  const house =
    home !== null && home === currentHome(other) ? structureName(state.structures[home]!) : null;
  const friendship = person.friends
    .map((id) => state.ties.friendships[id]!)
    .find(({ a, b, until }) => until === null && (a === other.id || b === other.id));
  if (friendship) {
    const how = {
      ship: 'They were friends before they landed.',
      house: `They became friends in ${house ?? 'the same house'}.`,
      work: 'They became friends at work.',
      childhood: 'They have been friends since they were children.',
      teaching: 'One of them taught the other a trade.',
    }[friendship.ground];
    return { weight: FRIENDS_FIRST, how };
  }
  if (house) return { weight: NEIGHBORS_FIRST, how: `They both live in ${house}.` };
  const site = sites.find((one) => (daysOnSite(one).get(other.id) ?? 0) >= WORKED_TOGETHER);
  return site
    ? { weight: NEIGHBORS_FIRST, how: `They worked on ${structureName(site)} together.` }
    : null;
}

/** Somebody for a person in a town that builds itself. The log tells of it if it knows how. */
function matchFor(
  { state }: ColonyContext,
  person: Person,
  matches: readonly Person[],
  random: RandomStream,
): Person {
  const sites = [...state.projects, ...state.structures].filter(
    (site) => (daysOnSite(site).get(person.id) ?? 0) >= WORKED_TOGETHER,
  );
  const ways = matches.map((other) => howTheyKnow(state, person, other, sites));
  const index = random.weighted(ways.map((way) => way?.weight ?? 1));
  const match = matches[index]!;
  const way = ways[index];
  if (way && living(state).length < SMALL_PLACE)
    record(state, {
      kind: 'tie',
      weight: 0,
      text: `${person.name} and ${match.name} are a couple now.`,
      causes: [{ fact: way.how }],
      people: [person.id, match.id],
    });
  return match;
}

function matchCouples(context: ColonyContext, people: readonly Person[]): void {
  const { state } = context;
  const singles = people.filter((person) => {
    const age = ageYears(state, person);
    if (person.partner !== null || age < 19 || age >= 60) return false;
    // Nobody looks for love while they starve, or in the first years of grief.
    const lost = person.partners.at(-1)?.until ?? -Infinity;
    return person.health > COURTING_HEALTH && state.clock.day - lost > MOURNING_DAYS;
  });
  const chances = luckOfEach(context, 'courtship');
  for (const person of singles) {
    if (person.partner !== null) continue;
    const random = chances(person.id);
    if (!random.chance(0.02)) continue;
    const sameSex = random.chance(0.05);
    const matches = singles.filter(
      (other) =>
        other.id !== person.id &&
        other.partner === null &&
        (other.female === person.female) === sameSex &&
        Math.abs(other.bornDay - person.bornDay) < 11 * DAYS_PER_YEAR &&
        !areKin(person, other),
    );
    if (matches.length === 0) continue;
    const match = state.ship ? matchFor(context, person, matches, random) : random.pick(matches);
    person.partner = match.id;
    match.partner = person.id;
    person.partners.push({ id: match.id, from: state.clock.day, until: null, end: null });
    match.partners.push({ id: person.id, from: state.clock.day, until: null, end: null });
  }
}

/**
 * Share of pregnancies that end well here, relative to Earth (invented).
 *
 * Nobody knows how much weight an unborn child needs. Animals in orbit suggest
 * that it matters, so the model lets births fail where gravity is weak.
 */
export function pregnancyShare(facts: PlanetFacts): number {
  const weight = facts.gravity / 9.81;
  const light = 0.12 + 0.88 * smoothstep(0.08, 0.5, weight);
  const heavy = 1 - clamp((weight - 1.25) / 3, 0, 0.5);
  const { kind, radiationMilliSievertPerYear } = facts.site;
  const dose = radiationMilliSievertPerYear * doseShare(HOURS_OUTSIDE_OTHERS, coverAt(kind));
  const rays = 1 - clamp(dose / 1100, 0, 0.7);
  return light * heavy * rays;
}

/** Says so once when years pass without a single child. */
function noticeSilence(context: ColonyContext, people: readonly Person[]): void {
  const { state, facts } = context;
  if (state.clock.day < 11 * DAYS_PER_YEAR || people.some((person) => person.bornHere)) return;
  if (state.log.some((event) => event.kind === 'milestone' && event.text === NO_CHILDREN)) return;
  if (state.people.some((person) => person.bornHere)) return;
  const weight = facts.gravity / 9.81;
  const share = pregnancyShare(facts);
  record(state, {
    kind: 'milestone',
    weight: 2,
    text: NO_CHILDREN,
    causes: [
      {
        fact:
          share > 0.6
            ? 'Too few couples have found each other here.'
            : weight < 0.35
              ? 'Where bodies weigh so little, pregnancies fail.'
              : weight > 1.4
                ? 'In this gravity, most pregnancies fail.'
                : 'With this much radiation, most pregnancies fail.',
      },
    ],
  });
}

export const NO_CHILDREN = 'Ten years have passed, and no child has been born here.';

/** The name of brothers and sisters who came with their parents. A newborn gets the same one. */
function nameOfSiblings(state: ColonyState, mother: Person, father: Person): string | undefined {
  const older = mother.children
    .map((id) => state.people[id]!)
    .find((child) => !child.bornHere && father.children.includes(child.id));
  return older?.name.split(' ').at(-1);
}

function runBirths(context: ColonyContext, people: readonly Person[]): void {
  const { state, facts } = context;
  const ambition = ambitionOf(state);
  const beds = standing(state, 'house').length * HOUSE_CAPACITY;
  const room = clamp(2.2 - (1.4 * people.length) / Math.max(1, beds), 0.15, 1);
  const hunger = state.society.rationing > 0 || state.shortages.food ? 0.35 : 1;
  const trouble = state.shortages.oxygen || state.shortages.warmth ? 0.4 : 1;
  const burden = pregnancyShare(facts);
  const chances = luckOfEach(context, 'birth');
  for (const mother of people) {
    if (!mother.female || mother.partner === null || mother.health < 0.5) continue;
    const age = ageYears(state, mother);
    if (age < 20 || age > 43) continue;
    const father = state.people[mother.partner];
    if (!father || father.female || father.end) continue;
    // Nobody is pregnant during a landing.
    if (state.clock.day - Math.max(mother.arrivedDay, father.arrivedDay) < 280) continue;
    const youngest = mother.children.at(-1);
    const last = youngest === undefined ? undefined : state.people[youngest];
    if (last && state.clock.day - last.bornDay < 600) continue;
    const wish =
      (0.12 + 0.26 * ambition) * (1.25 - 0.18 * mother.children.length) * (0.4 + mother.morale);
    const fertile = age < 34 ? 1 : 1 - (age - 34) / 12;
    const rate = Math.max(0, wish) * fertile * room * hunger * trouble * burden;
    if (!happensWithin(chances(mother.id).uniform(), rate, STEP_DAYS)) continue;
    const family = nameOfSiblings(state, mother, father);
    const child = addPerson(context, {
      ageYears: 0,
      bornHere: true,
      parents: [mother, father],
      occupation: null,
      skill: 0,
      ...(family ? { family } : {}),
    });
    mother.children.push(child.id);
    father.children.push(child.id);
    // Where a night without a house is a night in the ship, a newborn has its parents' place.
    if (state.ship)
      child.homes.push({ day: state.clock.day, house: currentHome(mother) ?? currentHome(father) });
    const first = !state.people.some((person) => person.bornHere && person.id !== child.id);
    record(state, {
      kind: 'birth',
      weight: first ? 2 : 0,
      text: first
        ? `${child.name} is born, the first child of this world.`
        : `${child.name} is born.`,
      causes: [{ fact: `A child of ${mother.name} and ${father.name}.` }],
      people: [child.id, mother.id, father.id],
    });
  }
}

function growUp(context: ColonyContext, people: readonly Person[]): void {
  const { state } = context;
  const schools = structuresOf(state, 'school').length;
  const teaching = state.labor.coverage.teacher * (schools > 0 ? 1 : 0.55);
  const years = STEP_DAYS / DAYS_PER_YEAR;
  for (const person of people) {
    const age = ageYears(state, person);
    if (person.occupation === null) {
      if (age < WORKING_AGE) continue;
      takeUpTrade(state, person, scarcestTrade(context));
      person.skill = 0.15 + 0.5 * teaching;
    } else {
      // Practice makes a specialist, but only as far as someone can teach the rest.
      const known = 0.55 + 0.45 * Math.min(1, state.society.technology + 0.4);
      const ceiling = Math.min(known, skillCeiling(state));
      // Nobody forgets a trade at once, only because the town now teaches everybody a little.
      const pace = ceiling < known && person.skill > ceiling ? 0.03 : 0.09;
      person.skill += (ceiling - person.skill) * pace * years;
    }
  }
  if (state.clock.step % 9 !== 0) return;
  retrain(context, people);
}

/** Moves a few people from a trade with too many hands to one with too few. */
function retrain(context: ColonyContext, people: readonly Person[]): void {
  const { state } = context;
  const target = scarcestTrade(context);
  const { capacity, demand } = state.labor;
  if (target === 'builder' || capacity[target] > demand[target] * 0.9) return;
  const surplus = OCCUPATIONS.filter(
    (occupation) =>
      occupation !== target &&
      (occupation === 'builder'
        ? capacity.builder > 14
        : capacity[occupation] > demand[occupation] * 1.15 + 6),
  );
  const candidates = people.filter(
    (person) =>
      person.occupation !== null &&
      surplus.includes(person.occupation) &&
      ageYears(state, person) < 50,
  );
  const wanted = Math.min(1 + Math.floor(people.length / 60), candidates.length);
  for (let i = 0; i < wanted; i += 1) {
    const person = candidates[candidates.length - 1 - i];
    if (!person) return;
    takeUpTrade(state, person, target);
    person.skill *= 0.6;
  }
}

export const populationSystem: ColonySystem = {
  id: 'population',
  purpose: 'Gives people homes, partners, children, and a trade.',
  reads: [
    'clock',
    'structures',
    'labor',
    'society',
    'shortages',
    'air',
    'metal',
    'ship',
    'ties',
    'projects',
    'ways',
  ],
  writes: ['people', 'counters', 'shortages', 'log'],
  step(context) {
    const { state } = context;
    if (living(state).length === 0) return;
    assignHomes(context);
    const people = living(state);
    matchCouples(context, people);
    runBirths(context, people);
    noticeSilence(context, people);
    growUp(context, people);

    const beds = structuresOf(state, 'house').length * HOUSE_CAPACITY + shipBeds(state);
    updateShortage(context, {
      kind: 'housing',
      depth: clamp(1 - beds / people.length, 0, 1),
      threshold: 0.18,
      begins:
        state.ship && peopleAboard(state).length > shipBeds(state)
          ? 'There are more people than beds. They sleep in turns aboard the ship.'
          : 'There are not enough homes. Families share rooms.',
      ends: 'Everyone has a home again.',
      causes: () =>
        state.air.noNewRooms === null
          ? [
              ...(state.ship?.ended == null ? [] : [{ event: state.ship.ended }]),
              ...(state.metal?.halted ? [{ event: state.metal.halted }] : []),
              ...recentEvents(state, ['abandoned', 'worn-out', 'impact', 'ship-arrived'], 700, 2),
            ]
          : [{ event: state.air.noNewRooms }],
      otherwise: 'More people live here than the houses were built for.',
    });
  },
};

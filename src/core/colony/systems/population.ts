/** Homes, couples, births, growing up, and choosing a trade. */

import { clamp, smoothstep } from '../../math.ts';
import type { PlanetFacts } from '../../planet/physics.ts';
import { happensWithin } from '../../random.ts';
import {
  ageYears,
  currentHome,
  fate,
  living,
  luckOfEach,
  recentEvents,
  record,
  standing,
  structuresOf,
} from '../colony.ts';
import {
  DOSE_INDOORS,
  FIRST_NAMES_FEMALE,
  FIRST_NAMES_MALE,
  HOUSE_CAPACITY,
  HOUSE_CROWDED,
  LAST_NAMES,
} from '../content.ts';
import { updateShortage } from '../trouble.ts';
import {
  DAYS_PER_YEAR,
  OCCUPATIONS,
  STEP_DAYS,
  type ColonyContext,
  type ColonySystem,
  type Occupation,
  type Person,
  type Structure,
} from '../types.ts';
import { WORKING_AGE } from './labor.ts';

export interface NewPerson {
  ageYears: number;
  bornHere: boolean;
  parents?: readonly [Person, Person];
  occupation: Occupation | null;
  skill: number;
}

export function addPerson(context: ColonyContext, draft: NewPerson): Person {
  const { state } = context;
  const id = state.counters.person;
  state.counters.person += 1;
  // Traits depend only on the seed and the number, not on the day of arrival.
  const random = fate(context.experiment, 'person', id);
  const female = random.chance(0.5);
  const familyName =
    draft.parents?.[random.integer(0, 1)]?.name.split(' ').at(-1) ?? random.pick(LAST_NAMES);
  const bornDay = Math.round(state.clock.day - draft.ageYears * DAYS_PER_YEAR);
  const person: Person = {
    id,
    name: `${random.pick(female ? FIRST_NAMES_FEMALE : FIRST_NAMES_MALE)} ${familyName}`,
    female,
    bornDay,
    arrivedDay: state.clock.day,
    bornHere: draft.bornHere,
    parents: draft.parents ? [draft.parents[0].id, draft.parents[1].id] : null,
    partner: null,
    children: [],
    occupation: draft.occupation,
    skill: draft.skill,
    health: 0.95,
    morale: 0.65,
    temperament: clamp(random.normal(0, 0.08), -0.2, 0.2),
    doseMilliSievert: 0,
    homes: [],
    partners: [],
    end: null,
  };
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

/** Marks a structure that nobody can live in now. */
const NO_HOUSE = -1_000_000;

export function assignHomes(context: ColonyContext): void {
  const { state } = context;
  const people = living(state);
  const houses = structuresOf(state, 'house');
  // People in each working house, by its number. A list is much faster to read than a map.
  const load = new Int32Array(state.structures.length).fill(NO_HOUSE);
  for (const house of houses) load[house.id] = 0;
  const homeless: Person[] = [];
  for (const person of people) {
    const home = currentHome(person);
    if (home !== null && load[home] !== NO_HOUSE) load[home]! += 1;
    else homeless.push(person);
  }
  const settle = (person: Person, house: number | null): void => {
    if (currentHome(person) === house && person.homes.length > 0) return;
    person.homes.push({ day: state.clock.day, house });
    if (house !== null) load[house]! += 1;
  };
  const roomiest = (limit: number): number | null => {
    // Fill houses in order, so that a small colony lives close together.
    for (const house of houses) if (load[house.id]! < limit) return house.id;
    return null;
  };
  for (const person of homeless) {
    const partner = person.partner === null ? null : state.people[person.partner];
    const parent = person.parents ? state.people[person.parents[0]] : null;
    const age = ageYears(state, person);
    const family = [partner, age < 20 ? parent : null]
      .filter((relative) => relative && relative.end === null)
      .map((relative) => (relative ? currentHome(relative) : null))
      .find((house) => {
        if (house === null || load[house] === NO_HOUSE) return false;
        return load[house]! < HOUSE_CROWDED - 1;
      });
    settle(person, family ?? roomiest(HOUSE_CAPACITY) ?? roomiest(HOUSE_CROWDED));
  }
  if (state.clock.step % 3 === 0) moveHouseholds(context, people, houses, load);
}

/** Someone, their partner, and the children who still need them. */
function householdOf(context: ColonyContext, person: Person): Person[] {
  const { state } = context;
  const partner = person.partner === null ? undefined : state.people[person.partner];
  if ((!partner || partner.end !== null) && person.children.length === 0) return [person];
  const adults = partner && partner.end === null ? [person, partner] : [person];
  const children = new Set(adults.flatMap((adult) => adult.children));
  const young = [...children]
    .map((id) => state.people[id]!)
    .filter((child) => child.end === null && ageYears(state, child) < GROWN_UP);
  return [...adults, ...young];
}

/** Below this age, children live with their parents. */
const GROWN_UP = 18;

/**
 * Brings families under one roof and spreads people out where houses are crowded.
 *
 * A household moves as one. Single people leave a crowded house first.
 */
function moveHouseholds(
  context: ColonyContext,
  people: readonly Person[],
  houses: readonly Structure[],
  load: Int32Array,
): void {
  const { state } = context;
  const seen = new Uint8Array(state.people.length);
  const alone: Person[][] = [];
  const families: Person[][] = [];
  for (const person of people) {
    if (seen[person.id] || ageYears(state, person) < GROWN_UP) continue;
    const household = householdOf(context, person).filter((member) => !seen[member.id]);
    for (const member of household) seen[member.id] = 1;
    (household.length === 1 ? alone : families).push(household);
  }
  alone.reverse();
  for (const household of [...alone, ...families]) {
    const homes = household.map(currentHome);
    const here = (house: number): number => homes.filter((home) => home === house).length;
    const together = homes.every((home) => home !== null && home === homes[0]);
    const crowded = homes.some((home) => home !== null && load[home]! > HOUSE_CAPACITY);
    if (together && !crowded) continue;
    const others = (house: number): number => load[house]! - here(house);
    const fits = (house: number, limit: number): boolean =>
      others(house) + household.length <= limit || others(house) === 0;
    const own = [...new Set(homes)].filter(
      (home) => home !== null && load[home] !== NO_HOUSE,
    ) as number[];
    // Two people who found each other squeeze in for a while. A crowded house gets no fuller.
    const next =
      own.find((house) => fits(house, HOUSE_CAPACITY)) ??
      houses.find((house) => fits(house.id, HOUSE_CAPACITY))?.id ??
      (together ? undefined : own.find((house) => fits(house, HOUSE_CAPACITY + 1)));
    if (next === undefined) continue;
    for (const [index, person] of household.entries()) {
      const home = homes[index];
      if (home === next) continue;
      if (typeof home === 'number') load[home]! -= 1;
      load[next]! += 1;
      person.homes.push({ day: state.clock.day, house: next });
    }
  }
}

function areKin(a: Person, b: Person): boolean {
  if (a.parents?.includes(b.id) || b.parents?.includes(a.id)) return true;
  return (
    a.parents !== null && b.parents !== null && a.parents.some((id) => b.parents?.includes(id))
  );
}

function matchCouples(context: ColonyContext, people: readonly Person[]): void {
  const { state } = context;
  const singles = people.filter((person) => {
    const age = ageYears(state, person);
    return person.partner === null && age >= 19 && age < 60;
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
    const match = random.pick(matches);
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
  const rays = 1 - clamp((facts.site.radiationMilliSievertPerYear * DOSE_INDOORS) / 1100, 0, 0.7);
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

function runBirths(context: ColonyContext, people: readonly Person[]): void {
  const { state, facts } = context;
  const { ambition } = context.state.society.council;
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
    const child = addPerson(context, {
      ageYears: 0,
      bornHere: true,
      parents: [mother, father],
      occupation: null,
      skill: 0,
    });
    mother.children.push(child.id);
    father.children.push(child.id);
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
      person.occupation = scarcestTrade(context);
      person.skill = 0.15 + 0.5 * teaching;
    } else {
      // Practice makes a specialist, but only as far as someone can teach the rest.
      const ceiling = 0.55 + 0.45 * Math.min(1, state.society.technology + 0.4);
      person.skill += (ceiling - person.skill) * 0.09 * years;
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
    person.occupation = target;
    person.skill *= 0.6;
  }
}

export const populationSystem: ColonySystem = {
  id: 'population',
  purpose: 'Gives people homes, partners, children, and a trade.',
  reads: ['clock', 'structures', 'labor', 'society', 'shortages'],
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

    const beds = structuresOf(state, 'house').length * HOUSE_CAPACITY;
    updateShortage(context, {
      kind: 'housing',
      depth: clamp(1 - beds / people.length, 0, 1),
      threshold: 0.18,
      begins: 'There are not enough homes. Families share rooms.',
      ends: 'Everyone has a home again.',
      causes: () =>
        recentEvents(state, ['abandoned', 'worn-out', 'impact', 'ship-arrived'], 700, 2),
      otherwise: 'More people live here than the houses were built for.',
    });
  },
};

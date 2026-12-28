/** Shares out the work. People do their own trade first and then help elsewhere. */

import { clamp } from '../../math.ts';
import { nitrogenFor } from '../air.ts';
import { fedBySea } from './answer.ts';
import { ageYears, living, structuresOf } from '../colony.ts';
import { GREENHOUSE_FEEDS, STRUCTURE_KINDS, STRUCTURE_TYPES } from '../content.ts';
import { DISTANCE_SHARE, SECOND_DOOR_DAYS, WATCHER_SHARE, ruleOf } from '../rules.ts';
import {
  DAYS_PER_YEAR,
  OCCUPATIONS,
  STEP_DAYS,
  type ColonyContext,
  type ColonyState,
  type ColonySystem,
  type Occupation,
  type Person,
  type StructureKind,
} from '../types.ts';
import { INDUSTRY_KINDS, industryLoad, type IndustryKind } from './industry.ts';

/** Days of work in one step, with rest, illness, and time in suits taken off. */
const WORK_DAYS_PER_STEP = 6.2;
/** How well people work outside their own trade. */
const HELPER_SHARE = 0.55;
/** Upkeep per year as a share of the labor that built a structure. */
const UPKEEP_LABOR_SHARE = 0.06;
const ORDER: readonly Occupation[] = ['engineer', 'grower', 'miner', 'medic', 'teacher'];

/** Trades whose work is mostly outside, or beside heavy machines. */
export const OUTSIDE: readonly Occupation[] = ['builder', 'miner', 'engineer'];

/** Whether someone's trade is done outside, and they are old enough for it. */
export function worksOutside(state: ColonyState, person: Person): boolean {
  return (
    person.occupation !== null &&
    OUTSIDE.includes(person.occupation) &&
    ageYears(state, person) >= WORKING_AGE
  );
}

export const WORKING_AGE = 16;
export const RETIREMENT_AGE = 72;

function isIndustry(kind: StructureKind): kind is IndustryKind {
  return (INDUSTRY_KINDS as readonly StructureKind[]).includes(kind);
}

function emptyShares(): Record<Occupation, number> {
  return { engineer: 0, grower: 0, medic: 0, builder: 0, miner: 0, teacher: 0 };
}

/** What holds for everybody's work now. */
function commonEffort({ state, facts }: ColonyContext): number {
  return (
    (state.society.strike ? 0.5 : 1) *
    // Knowledge turns into machines that do part of the work.
    (0.9 + 0.7 * state.society.technology) *
    (ruleOf(state, 'distance') ? 1 - DISTANCE_SHARE : 1) *
    // Every step and every load is heavier where gravity is strong.
    clamp(1 - (facts.gravity - 10) / 35, 0.55, 1)
  );
}

/** Person-days of work that somebody can give in one step, before rays and rules keep them in. */
function workOf(state: ColonyState, person: Person, effort: number): number {
  const age = ageYears(state, person);
  if (person.occupation === null || age < WORKING_AGE) return 0;
  const vigor = age > RETIREMENT_AGE ? 0.25 : age > 62 ? 0.75 : 1;
  const will = 0.65 + 0.45 * person.morale;
  return WORK_DAYS_PER_STEP * vigor * person.health * will * effort * (0.55 + 0.55 * person.skill);
}

/** Somebody with the days that they have left for building in one step. */
export interface Hand {
  person: Person;
  days: number;
}

/**
 * Shares out the days that are left for building among those who have them. Everybody in a trade
 * keeps the same part of their time, so the days of all add up to `labor.spare`. What the others
 * cannot have done, because they died in this step or came with a ship at its end, falls to the
 * rest of the trade.
 */
export function freeHands(context: ColonyContext): Hand[] {
  const { state } = context;
  const { free, spare } = state.labor;
  const inBed = new Set(state.ship?.sick.map(({ person }) => person));
  const effort = commonEffort(context);
  const all = emptyShares();
  const hands: Hand[] = [];
  for (const person of living(state)) {
    const days = workOf(state, person, effort);
    if (inBed.has(person.id)) continue;
    if (days <= 0 || free[person.occupation!] <= 0 || person.arrivedDay >= state.clock.day)
      continue;
    all[person.occupation!] += days;
    hands.push({ person, days });
  }
  let sum = 0;
  for (const occupation of OCCUPATIONS) if (all[occupation] > 0) sum += free[occupation];
  if (sum <= 0) return [];
  for (const hand of hands) {
    const occupation = hand.person.occupation!;
    hand.days *= ((free[occupation] / all[occupation]) * spare) / sum;
  }
  return hands;
}

function measureCapacity(context: ColonyContext): Record<Occupation, number> {
  const { state } = context;
  const capacity = emptyShares();
  const effort = commonEffort(context);
  for (const person of living(state)) {
    const days = workOf(state, person, effort);
    if (days > 0) capacity[person.occupation!] += days;
  }
  // Rays from the belts of a giant send people below. Some of the work, machines do alone.
  for (const occupation of OUTSIDE) capacity[occupation] *= context.facts.site.outsideShare;
  if (ruleOf(state, 'never-alone')) {
    for (const occupation of OUTSIDE) capacity[occupation] *= 1 - WATCHER_SHARE;
  }
  return capacity;
}

/** Work in foundries, workshops, and electronics works. It stops first when hands are short. */
function measureIndustryDemand(context: ColonyContext, kinds: readonly IndustryKind[]): number {
  let demand = 0;
  for (const kind of kinds) {
    const crew = STRUCTURE_TYPES[kind].crew;
    const perWorks = (crew.engineer ?? 0) + (crew.miner ?? 0);
    demand += structuresOf(context.state, kind).length * perWorks * industryLoad(context, kind);
  }
  return demand * context.state.power.industry;
}

function measureDemand(context: ColonyContext): Record<Occupation, number> {
  const { state } = context;
  const demand = emptyShares();
  const people = living(state);
  let children = 0;
  let infants = 0;
  let sick = 0;
  for (const person of people) {
    const age = ageYears(state, person);
    if (age < 4) infants += 1;
    else if (age < WORKING_AGE) children += 1;
    if (person.health < 0.6) sick += 1;
  }
  demand.medic = (people.length / 45 + sick / 12) * WORK_DAYS_PER_STEP;
  demand.teacher = (children / 11 + infants / 5) * WORK_DAYS_PER_STEP;

  for (const kind of STRUCTURE_KINDS) {
    const type = STRUCTURE_TYPES[kind];
    const working = structuresOf(state, kind).length;
    if (!isIndustry(kind)) {
      for (const occupation of OCCUPATIONS) {
        demand[occupation] += (type.crew[occupation] ?? 0) * working;
      }
    }
    const upkeep = (type.labor * UPKEEP_LABOR_SHARE * STEP_DAYS) / DAYS_PER_YEAR;
    demand.engineer += upkeep * working;
    // Someone has to walk along every seal and wait at every pump.
    if (state.air.strict !== null && nitrogenFor(kind) > 0) demand.engineer += 0.25 * working;
  }
  // The nets take half of the hands that beds for as many people would take.
  demand.grower +=
    (0.5 * STRUCTURE_TYPES.greenhouse.crew.grower! * people.length * fedBySea(context)) /
    GREENHOUSE_FEEDS;
  if (ruleOf(state, 'second-door')) {
    demand.engineer += structuresOf(state, 'house').length * SECOND_DOOR_DAYS;
  }
  for (const structure of state.structures) {
    // A machine that waits for parts keeps nobody busy.
    if (structure.status !== 'broken' || structure.repair === 0) continue;
    demand.engineer += STRUCTURE_TYPES[structure.kind].labor * 0.05;
  }
  return demand;
}

export const laborSystem: ColonySystem = {
  id: 'labor',
  purpose: 'Compares the hands that are available with the work that has to be done.',
  reads: [
    'clock',
    'people',
    'structures',
    'society',
    'power',
    'stocks',
    'shortages',
    'rules',
    'air',
    'environment',
    'answer',
  ],
  writes: ['labor'],
  step(context) {
    const capacity = measureCapacity(context);
    const demand = measureDemand(context);
    // Without spare parts everything else stops too, so the workshops join the first rank.
    const urgent = context.state.shortages.parts !== undefined;
    if (urgent) demand.engineer += measureIndustryDemand(context, ['workshop']);
    const coverage = emptyShares();
    const missing = emptyShares();

    // Builders help first, because building can wait. Then come trades with little to do.
    let builders = capacity.builder;
    let helpers = 0;
    const free = emptyShares();
    for (const occupation of ORDER) {
      missing[occupation] = Math.max(0, demand[occupation] - capacity[occupation]);
      free[occupation] = Math.max(0, capacity[occupation] - demand[occupation]);
      helpers += free[occupation];
    }
    const helped = helpers;
    for (const occupation of ORDER) {
      const wanted = missing[occupation] / HELPER_SHARE;
      const fromBuilders = Math.min(builders, wanted);
      const fromHelpers = Math.min(helpers, wanted - fromBuilders);
      builders -= fromBuilders;
      helpers -= fromHelpers;
      const short = missing[occupation] - (fromBuilders + fromHelpers) * HELPER_SHARE;
      coverage[occupation] =
        demand[occupation] > 0 ? clamp(1 - short / demand[occupation], 0, 1) : 1;
    }
    coverage.builder = 1;

    // Industry comes after life support, and building after industry, but never quite last:
    // a fifth of the builders always stay on their sites.
    const industryDemand = measureIndustryDemand(
      context,
      INDUSTRY_KINDS.filter((kind) => !(urgent && kind === 'workshop')),
    );
    const lent = Math.min(helpers, industryDemand);
    helpers -= lent;
    const borrowed = Math.min(builders * 0.8, (industryDemand - lent) / HELPER_SHARE);
    builders -= borrowed;
    const industry =
      industryDemand > 0 ? clamp((lent + borrowed * HELPER_SHARE) / industryDemand, 0, 1) : 1;
    demand.engineer += industryDemand * 0.8;
    demand.miner += industryDemand * 0.2;
    const spare = builders + helpers * HELPER_SHARE;
    const workshops = urgent ? coverage.engineer : industry;
    // Every trade that helps out keeps the same part of the days that it had to spare.
    const left = helped > 0 ? (helpers / helped) * HELPER_SHARE : 0;
    for (const occupation of ORDER) free[occupation] *= left;
    free.builder = builders;
    // Construction says at the end of the step what nobody needed.
    const { idle } = context.state.labor;
    context.state.labor = { capacity, demand, coverage, industry, workshops, spare, free, idle };
  },
};

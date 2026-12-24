/** Shares out the work. People do their own trade first and then help elsewhere. */

import { clamp } from '../../math.ts';
import { ageYears, living, structuresOf } from '../colony.ts';
import { STRUCTURE_KINDS, STRUCTURE_TYPES } from '../content.ts';
import {
  DAYS_PER_YEAR,
  OCCUPATIONS,
  STEP_DAYS,
  type ColonyContext,
  type ColonySystem,
  type Occupation,
} from '../types.ts';

/** Days of work in one step, with rest, illness, and time in suits taken off. */
const WORK_DAYS_PER_STEP = 6.2;
/** How well people work outside their own trade. */
const HELPER_SHARE = 0.55;
/** Upkeep per year as a share of the labor that built a structure. */
const UPKEEP_LABOR_SHARE = 0.09;
const ORDER: readonly Occupation[] = ['engineer', 'grower', 'miner', 'medic', 'teacher'];

export const WORKING_AGE = 16;
export const RETIREMENT_AGE = 72;

function emptyShares(): Record<Occupation, number> {
  return { engineer: 0, grower: 0, medic: 0, builder: 0, miner: 0, teacher: 0 };
}

function measureCapacity(context: ColonyContext): Record<Occupation, number> {
  const { state } = context;
  const capacity = emptyShares();
  const effort = state.society.strike ? 0.5 : 1;
  for (const person of living(state)) {
    const age = ageYears(state, person);
    if (person.occupation === null || age < WORKING_AGE) continue;
    const vigor = age > RETIREMENT_AGE ? 0.25 : age > 62 ? 0.75 : 1;
    const will = 0.65 + 0.45 * person.morale;
    capacity[person.occupation] +=
      WORK_DAYS_PER_STEP * vigor * person.health * will * effort * (0.55 + 0.55 * person.skill);
  }
  return capacity;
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

  const idle = state.power.industry;
  for (const kind of STRUCTURE_KINDS) {
    const type = STRUCTURE_TYPES[kind];
    const working = structuresOf(state, kind).length;
    const running = ['foundry', 'workshop', 'electronics-works'].includes(kind) ? idle : 1;
    for (const occupation of OCCUPATIONS) {
      demand[occupation] += (type.crew[occupation] ?? 0) * working * running;
    }
    const upkeep = (type.labor * UPKEEP_LABOR_SHARE * STEP_DAYS) / DAYS_PER_YEAR;
    demand.engineer += upkeep * working;
  }
  for (const structure of state.structures) {
    if (structure.status !== 'broken') continue;
    demand.engineer += STRUCTURE_TYPES[structure.kind].labor * 0.05;
  }
  return demand;
}

export const laborSystem: ColonySystem = {
  id: 'labor',
  purpose: 'Compares the hands that are available with the work that has to be done.',
  reads: ['clock', 'people', 'structures', 'society', 'power'],
  writes: ['labor'],
  step(context) {
    const capacity = measureCapacity(context);
    const demand = measureDemand(context);
    const coverage = emptyShares();
    const missing = emptyShares();

    // Builders help first, because building can wait. Then come trades with little to do.
    let builders = capacity.builder;
    let helpers = 0;
    for (const occupation of ORDER) {
      missing[occupation] = Math.max(0, demand[occupation] - capacity[occupation]);
      helpers += Math.max(0, capacity[occupation] - demand[occupation]);
    }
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
    const spare = builders + helpers * HELPER_SHARE;
    context.state.labor = { capacity, demand, coverage, spare };
  },
};

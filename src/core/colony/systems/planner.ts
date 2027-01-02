/**
 * The council: compares what the colony has with what it will need, and starts
 * the building that matters most.
 *
 * It knows nothing about particular planets. It compares costs and yields on
 * this world, so one planet ends up with solar fields and another with wells.
 */

import { clamp, lerp } from '../../math.ts';
import type { PlanetFacts } from '../../planet/physics.ts';
import { mainLoss } from '../burden.ts';
import { berthsFor, isAfloat, raftsWanted } from '../afloat.ts';
import {
  SICK_BAY_DAYS,
  filtersLast,
  haulTo,
  isSickBayOpen,
  shipBeds,
  sickBayLasts,
} from '../home-ship.ts';
import { endHalt, haltBuilding, isLastFoundry, metalCauses, partsToSpare } from '../metal.ts';
import {
  nitrogenCapacity,
  nitrogenFromAir,
  nitrogenInIce,
  nitrogenWanted,
  roomsToFill,
  yearsOfNitrogen,
} from '../air.ts';
import {
  ageYears,
  countOf,
  electronicsFor,
  eventsOf,
  living,
  materialFor,
  move,
  pluralOf,
  record,
  shortageCause,
  spokenDays,
  standing,
} from '../colony.ts';
import {
  BATTERY_KILOWATT_HOURS,
  FOOD_USE,
  GENERATORS,
  GREENHOUSE_FEEDS,
  HOUSE_CAPACITY,
  OXYGEN_PLANT_OUTPUT,
  STRUCTURE_KINDS,
  STRUCTURE_TYPES,
  WATER_PER_OXYGEN,
  WATER_PLANT_OUTPUT,
} from '../content.ts';
import {
  DAYS_PER_YEAR,
  STEP_DAYS,
  type ColonyContext,
  type ColonyState,
  type ColonySystem,
  type EventCause,
  type StructureKind,
} from '../types.ts';
import { partyOf } from '../settlers.ts';
import { stakeOut } from '../sites.ts';
import {
  foundryBeforeTheLastPanels,
  isAheadOfPlan,
  isSlowedByPanels,
  mayUseKeptPanels,
  NO_PANELS,
  noteNoPanels,
  notePutOff,
  panelsInHouses,
  panelsKept,
  storesOf,
  urgencyIn,
  type Stores,
} from '../waiting.ts';
import { DISTANCE_ROOMS, SEALED_SPOILS, ruleOf, sealedDays } from '../rules.ts';
import { yearlyUpkeep } from './industry.ts';
import { answeredBy } from './interventions.ts';
import { dailyNeeds, foodTargetDays } from './life-support.ts';
import { stormsMatter } from './environment.ts';
import { envelopesNeeded } from './lift.ts';
import { generatorOutput, measurePowerDemand, nightly } from './power.ts';
import { reactorLoads, yearsAt } from '../fuel.ts';

export interface Need {
  kind: StructureKind;
  have: number;
  want: number;
  /** Larger comes first. */
  urgency: number;
  reason: string;
  causes: EventCause[];
}

function countOwned(context: ColonyContext, kind: StructureKind): number {
  const { state } = context;
  return (
    standing(state, kind).length + state.projects.filter((project) => project.kind === kind).length
  );
}

/** Days without much light that the stores of a town bridge (invented, after its food and water). */
const LONG_DARK_DAYS = 120;

/** How long the dark part of a year lasts: the polar night, or else a quarter of the year. */
function darkDays({ site, yearDays }: PlanetFacts): number {
  const { polarNight } = site.seasons;
  return (yearDays ?? 0) * (polarNight ? polarNight.to - polarNight.from : 0.25);
}

/**
 * Output that the council counts on. A careful one plans for the darkest day of
 * the year, a careless one for the mean.
 */
function plannedOutput(context: ColonyContext, kind: StructureKind): number {
  const { facts, state } = context;
  const output = generatorOutput(facts, kind);
  if (kind !== 'solar-field') return output;
  const { winterLight } = facts.site.seasons;
  // Even the careless see a winter coming in which nothing would run at all.
  const care = Math.max(0.35 + 0.6 * state.society.caution, 0.95 - winterLight);
  // Stores and tanks carry a town through some dark days, and nobody plans the year for them.
  const lasts = clamp(darkDays(facts) / LONG_DARK_DAYS, 0, 1);
  return output * lerp(1, winterLight, care * lasts);
}

/** Labor, parts, and years of service for one kilowatt. Lower is better. */
function costPerKilowatt(context: ColonyContext, kind: StructureKind): number {
  const { facts, state } = context;
  const output = plannedOutput(context, kind);
  if (output < 3) return Infinity;
  // Fifteen kilowatts keep one person alive. When more than one hand in six has to look after
  // the machines that make them, nobody is left to eat, build, or repair.
  const crewShare =
    Object.values(STRUCTURE_TYPES[kind].crew).reduce((sum, days) => sum + days, 0) / STEP_DAYS;
  if ((crewShare * 15) / output > 1 / 6) return Infinity;
  const price = (item: StructureKind): number => {
    const type = STRUCTURE_TYPES[item];
    const scarce = state.stocks.electronics < 1_200 ? 3 : 1;
    const effort =
      type.labor / 400 +
      type.parts / 4_000 +
      (scarce * electronicsFor(state, item)) / 180 +
      materialFor(context, item) / 20_000;
    // A machine that needs a hand every day costs more than the work of building it.
    const crew = Object.values(type.crew).reduce((sum, days) => sum + days, 0);
    const running = (crew * (24 * DAYS_PER_YEAR)) / STEP_DAYS / 400;
    return effort * (24 / type.lifetimeYears) + 0.5 * running;
  };
  let cost = price(kind);
  if (kind === 'solar-field') {
    const nightEnergy = output * facts.site.nightHours * 0.8;
    cost += (nightEnergy / BATTERY_KILOWATT_HOURS) * price('battery-bank');
  }
  if (kind === 'reactor') {
    if (state.supply.reactorKits <= 0) return Infinity;
    cost *= 0.35;
  }
  return cost / output;
}

/** The generator that serves this world best, or null when nothing works here. */
export function bestGenerator(context: ColonyContext): StructureKind | null {
  let best: StructureKind | null = null;
  let lowest = Infinity;
  for (const kind of GENERATORS) {
    const cost = costPerKilowatt(context, kind);
    if (cost < lowest) {
      lowest = cost;
      best = kind;
    }
  }
  return best;
}

/**
 * Whether power is hard to win here: nothing gives much, or only the sun does and the night is
 * longer than any battery that a first ship could carry.
 */
export function isPoorInPower(context: ColonyContext): boolean {
  const { site } = context.facts;
  const best = bestGenerator(context);
  if (best === null || generatorOutput(context.facts, best) < 25) return true;
  return (
    best === 'solar-field' &&
    (site.panelLight * site.seasons.winterLight < 60 || site.nightHours > 60)
  );
}

/** Greenhouses that grow so many kilograms of food a day, with what the colony knows. */
export function greenhousesFor(state: ColonyState, foodPerDay: number): number {
  return Math.ceil(foodPerDay / greenhouseOutput(state));
}

/** Kilograms of food that a council counts on from one greenhouse in a day. */
function greenhouseOutput({ society }: ColonyState): number {
  const knowledge = 1 + 0.35 * society.technology;
  return GREENHOUSE_FEEDS * FOOD_USE * 0.82 * knowledge;
}

export function assessNeeds(context: ColonyContext): Need[] {
  const { state, facts } = context;
  const { ambition } = state.society.council;
  const needs: Need[] = [];
  const residents = living(state);
  const people = residents.length;
  const children = residents.some((person) => ageYears(state, person) < 16);
  const { caution } = state.society;
  // What a careful council keeps in spare, a careless one has already put to use.
  const margin = 1.02 + 0.3 * caution;
  // Generators and lamps wear out even where they are not needed, so nobody keeps many of them.
  const costlyMargin = 1.08 + 0.08 * caution;
  const shipSoon =
    state.supply.nextShipDay !== null && state.supply.nextShipDay - state.clock.day < 500;
  const expected = people * (1.03 + 0.1 * ambition) + (shipSoon ? 2 + 8 * ambition : 0);
  const growth = expected / Math.max(1, people);

  const add = (
    kind: StructureKind,
    want: number,
    weight: number,
    reason: string,
    causes: EventCause[] = [],
  ): void => {
    const have = countOwned(context, kind);
    if (want > have) {
      needs.push({ kind, have, want, urgency: (weight * (want - have)) / want, reason, causes });
    }
  };

  const daily = dailyNeeds(context);
  const upkeep = yearlyUpkeep(context);
  const stores = storesOf(context, daily, upkeep);
  const urgency = urgencyIn(state, stores, foodTargetDays(caution));
  add(
    'oxygen-plant',
    facts.breathable
      ? 0
      : Math.ceil((daily.oxygen * growth * margin) / (OXYGEN_PLANT_OUTPUT * 0.8)) +
          // A town cannot hold its breath until a pump is mended.
          (caution > 0.35 ? 1 : 0) +
          Math.floor(people / 60),
    6,
    `The colony breathes and leaks ${Math.round(daily.oxygen)} kg of oxygen a day.`,
    shortageCause(state, 'oxygen'),
  );
  const waterUse = daily.water + daily.oxygen * WATER_PER_OXYGEN;
  add(
    'water-plant',
    Math.ceil((waterUse * growth * margin * state.site.waterEffort) / (WATER_PLANT_OUTPUT * 0.75)) +
      (caution > 0.5 ? 1 : 0),
    5.5,
    `The colony uses ${Math.round(waterUse)} kg of water a day.`,
    shortageCause(state, 'water'),
  );
  addNitrogenNeeds(context, add);
  // What spoils behind the lock has to grow again.
  const spoiled = (sealedDays(state) * SEALED_SPOILS) / DAYS_PER_YEAR;
  const foodNeed = people * FOOD_USE * growth * (costlyMargin + spoiled);
  add(
    'greenhouse',
    greenhousesFor(state, foodNeed),
    4 * urgency.food,
    state.ship
      ? whyMoreFood(state, expected, foodNeed, stores)
      : `${Math.round(expected)} people will need ${Math.round(foodNeed)} kg of food a day.`,
    shortageCause(state, 'food'),
  );

  addPowerNeeds(context, costlyMargin, growth, add);

  const sickrooms = ruleOf(state, 'distance') ? DISTANCE_ROOMS : 1;
  const goodBeds = standing(state, 'house').length * HOUSE_CAPACITY;

  add(
    'house',
    Math.ceil((expected * sickrooms * (1.05 + 0.2 * ambition - 0.05 * caution)) / HOUSE_CAPACITY),
    2.4 * urgency.homes,
    state.ship && state.ship.aboard > 0 && shipBeds(state) > 0
      ? `${countOf(state.ship.aboard, 'person sleeps', 'people sleep')} aboard the ship. The air filters there last another ${spokenDays(filtersLast(state))}, and longer with every house.`
      : state.ship
        ? `There are good beds for ${goodBeds} people. ${people} live here, and the council plans for ${Math.round(expected)}${goodBeds >= Math.round(expected) ? ', with some beds to spare' : ''}.`
        : `There is room for ${goodBeds} people, and ${Math.round(expected)} are expected.`,
  );
  if (facts.site.kind === 'floating') {
    add(
      'lifting-envelope',
      // One balloon more than they need, because one will tear some day. After the first bad
      // storm, everyone knows that it can be many at once.
      envelopesNeeded(context, 1.05 + 0.15 * caution + (hasSunk(state) ? 0.08 : 0)) +
        (caution > 0.2 ? 1 : 0),
      7,
      'Everything the colony builds has to be carried by the air.',
      shortageCause(state, 'lift'),
    );
  }

  // More works are useless without hands to run them.
  const staffed = state.labor.industry > 0.7;
  const crewed = (kind: StructureKind, share: number): number =>
    1 + Math.floor((people * share * 6) / (STRUCTURE_TYPES[kind].crew.engineer ?? 1));
  for (const kind of STRUCTURE_KINDS) {
    const { wanted, crew } = STRUCTURE_TYPES[kind];
    if (wanted === 'planner.ts') continue;
    const needed = people >= wanted.from && (children || !wanted.forChildren);
    const idle = !staffed && Object.keys(crew).length > 0;
    const isSlow = kind === 'foundry' && staffed && isSlowedByPanels(state);
    add(
      kind,
      needed ? 1 + (idle ? 0 : Math.floor(people / wanted.each)) + (isSlow ? 1 : 0) : 0,
      wanted.weight *
        (kind === 'foundry' ? (isSlow ? NO_PANELS : urgency.walls) : 1) *
        (kind === 'clinic' ? clinicPressure(context) : 1),
      (isSlow
        ? 'People stand idle, because the foundry casts wall panels more slowly than they build.'
        : whyInAShip(context, kind)) ?? wanted.reason,
    );
  }
  add(
    'workshop',
    !staffed
      ? 1
      : clamp(
          Math.ceil((upkeep.parts * (1.35 + 0.9 * caution) + people * 25) / 7_500),
          1,
          crewed('workshop', 0.12),
        ),
    // With empty shelves, whatever makes parts comes before most of what uses them, unless there
    // is nothing to make them of.
    2.6 * urgency.parts +
      (metalCauses(context, upkeep.parts).length > 0
        ? 0
        : 3.4 * clamp(1 - state.stocks.parts / Math.max(1, upkeep.parts), 0, 1)),
    `Upkeep uses ${Math.round(upkeep.parts)} kg of parts a year.`,
    shortageCause(state, 'parts'),
  );
  // With ships, a chip works can wait until the colony is large. Without them it cannot.
  const alone = state.supply.nextShipDay === null;
  if (
    staffed &&
    (alone ? people >= CHIP_MAKERS : people >= 85 && state.society.technology > 0.42)
  ) {
    add(
      'electronics-works',
      clamp(
        Math.ceil((upkeep.electronics * (1.2 + 0.7 * caution)) / 430),
        1,
        crewed('electronics-works', 0.08),
      ),
      (alone ? 3.2 : 2.2) * urgency.electronics,
      'Every lamp and pump depends on electronics that nobody here can make.',
      shortageCause(state, 'electronics'),
    );
  }
  const wanted = needs.filter(({ kind, have }) => !isAheadOfPlan(state, kind, have, stores));
  wanted.sort((a, b) => b.urgency - a.urgency);
  return isAfloat(context) ? addRafts(context, wanted) : wanted;
}

/** At sea, whatever is built needs a raft to stand on first. */
function addRafts(context: ColonyContext, needs: readonly Need[]): Need[] {
  const { state } = context;
  const have = countOwned(context, 'raft');
  const coming = state.projects.some(({ kind }) => kind === 'raft');
  const waiting = coming ? -1 : needs.findIndex(({ kind }) => berthsFor(context, kind) < 1);
  const want = Math.max(raftsWanted(state), waiting < 0 ? 0 : have + 1);
  if (want <= have) return [...needs];
  const missing = needs[waiting];
  const urgency = Math.max((7 * (want - have)) / want, missing?.urgency ?? 0);
  const raft: Need = {
    kind: 'raft',
    have,
    want,
    urgency,
    reason: missing
      ? `There is no room afloat for another ${STRUCTURE_TYPES[missing.kind].label.toLowerCase()}.`
      : 'Everything here has to stand on a raft.',
    causes: shortageCause(state, 'rafts'),
  };
  // Before the first thing that is no more urgent.
  const at = needs.findIndex((need) => need.urgency <= urgency);
  return at < 0 ? [...needs, raft] : [...needs.slice(0, at), raft, ...needs.slice(at)];
}

/**
 * How much more a first clinic counts, the less time the sick bay of the ship has left. Families
 * need so many houses and greenhouses that the clinic would come last, a year after the sick bay
 * has closed, and four times as many people would die of illness (decision 0075). A work crew
 * keeps the plan that it always had, so that no old colony gets another story.
 */
function clinicPressure({ experiment, state }: ColonyContext): number {
  const isLate = state.ship && standing(state, 'clinic').length === 0;
  if (!isLate || partyOf(experiment.colony) !== 'families') return 1;
  return 2 - sickBayLasts(state) / SICK_BAY_DAYS;
}

/** What people say instead of the usual reason while they live on what their ship brought. */
function whyInAShip(context: ColonyContext, kind: StructureKind): string | null {
  const { state } = context;
  if (kind === 'clinic' && isSickBayOpen(state))
    return clinicPressure(context) === 1
      ? 'The sick bay of the ship can care for only half of them.'
      : `The sick bay of the ship runs out of medicine in ${spokenDays(sickBayLasts(state))}, and no clinic stands yet.`;
  if (kind === 'foundry' && state.ship) {
    const houses = panelsInHouses(context);
    return houses === 0
      ? 'There are no wall panels left for another house, and only a foundry can make new ones.'
      : `There are wall panels for ${countOf(houses, 'more house', 'more houses')}, and only a foundry can make new ones.`;
  }
  return null;
}

/** Compares the greenhouses with the people that the council plans for, as the rule does. */
function whyMoreFood(
  state: ColonyState,
  expected: number,
  foodNeed: number,
  { food }: Stores,
): string {
  const built = standing(state, 'greenhouse').length;
  const coming = state.projects.filter(({ kind }) => kind === 'greenhouse').length;
  const stores = `The food in store lasts ${spokenDays(food)}.`;
  if (built + coming === 0)
    return `Nothing grows here yet, and the council plans for ${Math.round(expected)} people. ${stores}`;
  const each = foodNeed / greenhouseOutput(state);
  const fed = Math.floor(((built + coming) * expected) / each);
  const which =
    coming > 0
      ? 'With those that are being built, the greenhouses'
      : built > 1
        ? 'The greenhouses'
        : 'The greenhouse';
  return `${which} can feed ${fed} people, and the council plans for ${Math.round(expected)}. ${stores}`;
}

type AddNeed = (
  kind: StructureKind,
  want: number,
  weight: number,
  reason: string,
  causes?: EventCause[],
) => void;

/** The plants that make oxygen and water also win nitrogen, but it takes more of them. */
function addNitrogenNeeds(context: ColonyContext, add: AddNeed): void {
  const { state, facts } = context;
  // The first people live on what came with them, and so does everyone whose plants keep up.
  if (facts.breathable || yearsOfNitrogen(context) > 4) return;
  const wanted = nitrogenWanted(context);
  const people = living(state).length;
  const share = clamp(1 - nitrogenCapacity(context) / wanted, 0, 1);
  if (share === 0) return;
  const pumped = nitrogenFromAir(facts);
  const kind: StructureKind = pumped > 0 ? 'oxygen-plant' : 'water-plant';
  if (pumped === 0 && nitrogenInIce(facts) === 0) return;
  const have = countOwned(context, kind);
  // Nobody fills a plain with pumps for the sake of a few kilograms.
  const more = Math.min(Math.ceil((share / (1.02 - share)) * have), 1 + Math.floor(people / 60));
  add(
    kind,
    have + more,
    ((state.shortages.nitrogen ? 3 : 1.9) * (have + more)) / more,
    `The rooms need ${Math.round(wanted)} kg of nitrogen a day, and the plants win ${Math.round(wanted * (1 - share))} kg.`,
    shortageCause(state, 'nitrogen'),
  );
}

/** A reactor with fuel for less than this is as good as empty to whoever plans (invented). */
const ENDING_YEARS = 1.7;

function addPowerNeeds(context: ColonyContext, margin: number, growth: number, add: AddNeed): void {
  const { state, facts } = context;
  const demand = measurePowerDemand(context);
  let planned = 0;
  let plannedAtNight = 0;
  for (const { kind } of state.projects) {
    const { power, powerGroup } = STRUCTURE_TYPES[kind];
    planned += power;
    if (powerGroup !== 'industry') plannedAtNight += power;
  }
  const wanted =
    (demand.lifeSupport + demand.farming + demand.industry + planned) * growth * margin;
  let owned = 0;
  let solar = 0;
  for (const kind of GENERATORS) {
    let count = countOwned(context, kind);
    if (kind === 'reactor') {
      // Reactors near the end of their fuel no longer count.
      const loads = reactorLoads(context);
      count = standing(state, 'reactor').filter(
        (reactor) => yearsAt(reactor, loads.get(reactor) ?? 1) > ENDING_YEARS,
      ).length;
      count += state.projects.filter((project) => project.kind === 'reactor').length;
    }
    const output = count * plannedOutput(context, kind) * 0.84;
    owned += output;
    if (kind === 'solar-field') solar += output;
  }
  const best = bestGenerator(context);
  if (best && owned < wanted) {
    const more = Math.ceil((wanted - owned) / (plannedOutput(context, best) * 0.84));
    const have = countOwned(context, best);
    // Works that stand still for want of power make no parts for the generator that they need.
    const idle = 1 + 1.5 * (1 - state.power.industry);
    add(
      best,
      have + more,
      (4.8 * idle * (have + more) * clamp(1 - owned / wanted, 0, 1)) / Math.max(more, 1),
      `The colony will need ${Math.round(wanted)} kW and can count on ${Math.round(owned)} kW.`,
      shortageCause(state, 'power'),
    );
  }
  addBackup(context, add);
  if (solar > 0 && facts.site.nightHours > 0) {
    const steady = owned - solar;
    const atNight = (nightly(demand) + plannedAtNight) * growth;
    const night = Math.max(0, atNight - steady) * facts.site.nightHours;
    add(
      'battery-bank',
      Math.ceil((night * (0.75 + 0.35 * state.society.caution)) / (BATTERY_KILOWATT_HOURS * 0.85)),
      3.4,
      `The night lasts ${Math.round(facts.site.nightHours)} hours, and the panels sleep through it.`,
    );
  }
}

/** A storm that goes on for longer than this makes a council want generators that need no sun. */
const LONG_STORM_DAYS = 110;

/**
 * Power for the darkest weeks. A council that has seen a storm, or is careful by
 * nature, wants something that runs without light, at least for air and warmth.
 */
export function missingBackup(context: ColonyContext): number {
  const { state, facts } = context;
  if (facts.stormsPerYear < 0.02) return 0;
  let steady = 0;
  let solar = 0;
  for (const kind of GENERATORS) {
    const output = countOwned(context, kind) * generatorOutput(facts, kind) * 0.84;
    if (kind === 'solar-field') solar = output;
    else steady += output;
  }
  if (solar < steady) return 0;
  const seen = state.environment.storms.some(
    ({ event, startDay, endDay, strength }) =>
      state.log[event]!.weight >= 2 ||
      // What a long one costs is the light of a season. The council reckons with it from its first
      // day, a little early, because every colony so far has done so.
      (strength !== null &&
        endDay - startDay > LONG_STORM_DAYS &&
        stormsMatter(context.facts, strength)),
  );
  const share = clamp(0.75 * state.society.caution + (seen ? 0.2 : -0.1), 0, 0.8);
  return Math.max(0, measurePowerDemand(context).lifeSupport * share - steady);
}

function addBackup(context: ColonyContext, add: AddNeed): void {
  const missing = missingBackup(context);
  if (missing <= 0) return;
  let best: StructureKind | null = null;
  let lowest = Infinity;
  for (const kind of GENERATORS) {
    if (kind === 'solar-field') continue;
    const cost = costPerKilowatt(context, kind);
    if (cost < lowest) {
      lowest = cost;
      best = kind;
    }
  }
  if (best === null) return;
  const output = plannedOutput(context, best) * 0.84;
  // Nobody covers a plain with turbines that hardly turn.
  if (missing / output > 4 && output < 15) return;
  // A large gap closes over several years.
  const more = Math.min(4, Math.ceil(missing / output));
  const have = countOwned(context, best);
  add(
    best,
    have + more,
    (2.9 * (have + more)) / more,
    'In a storm, the panels go dark, and air and warmth need another source.',
  );
}

/** Kilograms that stay in store for repairs instead of going into new buildings. */
function repairReserve(context: ColonyContext): { parts: number; electronics: number } {
  const upkeep = yearlyUpkeep(context);
  const caution = context.state.society.caution;
  return {
    parts: upkeep.parts * (0.3 + 0.9 * caution),
    electronics: upkeep.electronics * (0.6 + 2.4 * caution),
  };
}

/** The smallest colony without ships that dares to make its own chips. */
export const CHIP_MAKERS = 30;

/** Says once why a small colony without ships watches its electronics run out. */
function noticeTooFew(context: ColonyContext, people: number): void {
  const { state } = context;
  if (state.supply.nextShipDay !== null || people >= CHIP_MAKERS) return;
  if (countOwned(context, 'electronics-works') > 0) return;
  if (state.stocks.electronics > yearlyUpkeep(context).electronics * 9) return;
  if (state.log.some((event) => event.text === TOO_FEW)) return;
  record(state, {
    kind: 'milestone',
    weight: 2,
    text: TOO_FEW,
    causes: [
      ...mainLoss(state, 9 * DAYS_PER_YEAR, 0.15),
      {
        fact: `It would take about ${CHIP_MAKERS} people to run an electronics works, and ${people} live here.`,
      },
    ],
  });
}

const TOO_FEW = 'The colony is too small to make chips. What it has must last.';

/** Share of the reserve that nobody touches, whatever happens. */
const LEAST_HELD = 0.2;

/**
 * Share of the repair reserve that stays in store.
 *
 * While nothing gets built for years and hands lie idle, a colony slowly wears out behind
 * its reserve. So the council dares to spend more of it, a careful one later than a bold one.
 */
function heldBack(state: ColonyState): number {
  if (state.projects.length > 0) return 1;
  const last = eventsOf(state, 'decision').at(-1)?.day ?? 0;
  const years = (state.clock.day - last) / DAYS_PER_YEAR;
  const wait = 0.5 + 2 * state.society.caution;
  return clamp(1 - (years - wait) / 1.5, LEAST_HELD, 1);
}

function hasSunk(state: ColonyState): boolean {
  return state.log.some((event) => event.kind === 'shortage' && event.shortage === 'lift');
}

/** Person-days in one step without anything to do, from which on a council meets at once. */
const IDLE_DAYS = 45;

/** Building sites that one council can still oversee. */
const MOST_PROJECTS = 60;

/**
 * Whether people share beds in a town that builds itself. A house takes more panels than most
 * things, so it would never be built if everything smaller took them first.
 */
function isCrowded(state: ColonyState): boolean {
  if (!state.ship || shipBeds(state) > 0) return false;
  return living(state).length > standing(state, 'house').length * HOUSE_CAPACITY;
}

export const plannerSystem: ColonySystem = {
  id: 'planner',
  purpose: 'Decides what to build next, and says why.',
  reads: [
    'clock',
    'people',
    'structures',
    'society',
    'supply',
    'site',
    'labor',
    'shortages',
    'rules',
    'air',
    'environment',
    'power',
    'farm',
  ],
  writes: ['ship', 'projects', 'stocks', 'flows', 'supply', 'counters', 'metal', 'log'],
  step(context) {
    const { state } = context;
    // A council that still builds its first town also meets when people stand idle.
    const isIdle = state.ship !== null && state.labor.idle > IDLE_DAYS;
    if (state.clock.step % 3 !== 0 && !isIdle) return;
    if (living(state).length === 0 || state.society.leaving !== null || state.society.strike)
      return;
    // Before everybody has a house, few sites that get on are better than many that do not.
    const perSite = state.ship && state.ship.aboard > 0 ? 90 : 45;
    const slots = Math.min(MOST_PROJECTS, 1 + Math.floor(state.labor.spare / perSite));
    const reserve = repairReserve(context);
    const upkeep = yearlyUpkeep(context);
    noticeTooFew(context, living(state).length);
    const patience = heldBack(state);
    let isShort = false;
    const needs = foundryBeforeTheLastPanels(context, assessNeeds(context));
    const chosen: { kind: StructureKind; decision: number }[] = [];
    for (const need of needs) {
      if (state.projects.length >= slots) break;
      if (need.kind === 'reactor' && state.supply.reactorKits < 1) continue;
      const type = STRUCTURE_TYPES[need.kind];
      const filled = roomsToFill(context, need.kind);
      // Saving up helps with parts. It does not help with air.
      if (filled < 1) continue;
      const berths = berthsFor(context, need.kind);
      if (berths < 1) continue;
      const urgent = need.urgency > 2 || (need.have === 0 && isLastFoundry(context, need.kind));
      const metal = partsToSpare(context, upkeep.parts, urgent);
      const material = materialFor(context, need.kind);
      const keepPanels = mayUseKeptPanels(need.kind) ? 0 : panelsKept(context);
      const electronics = electronicsFor(state, need.kind);
      // Saving parts instead of building what makes them would be the wrong kind of care.
      const held = urgent || need.kind === 'workshop' ? LEAST_HELD : patience;
      const keepParts = reserve.parts * held;
      const keepElectronics = reserve.electronics * (urgent ? LEAST_HELD : patience);
      // A large colony builds several of a kind at once, or it would never catch up with its age.
      const wanted = Math.ceil(
        Math.min(
          need.want - need.have,
          slots / 4,
          // The first foundry is a matter of life. A second one is a wish like any other.
          need.kind === 'foundry' && state.ship && need.have === 0 ? 1 : Infinity,
        ),
      );
      const count = Math.floor(
        Math.min(
          wanted,
          slots - state.projects.length,
          filled,
          berths,
          need.kind === 'reactor' ? state.supply.reactorKits : Infinity,
          material > 0 ? (state.stocks.material - keepPanels) / material : Infinity,
          type.parts > 0 ? (state.stocks.parts - keepParts) / type.parts : Infinity,
          type.parts > 0 ? metal / type.parts : Infinity,
          electronics > 0 ? (state.stocks.electronics - keepElectronics) / electronics : Infinity,
        ),
      );
      if (count < 1) {
        if (metal < type.parts) isShort = true;
        // Save up for what matters most instead of spending on something smaller.
        if (urgent || (need.kind === 'house' && isCrowded(state))) break;
        continue;
      }
      move(state, 'building', {
        material: -material * count,
        parts: -type.parts * count,
        electronics: -electronics * count,
      });
      if (need.kind === 'reactor') state.supply.reactorKits -= count;
      const left = {
        parts: state.stocks.parts - keepParts,
        electronics: state.stocks.electronics - keepElectronics,
      };
      const first = need.have === 0;
      const before = state.structures.some((structure) => structure.kind === need.kind);
      const decision = record(state, {
        kind: 'decision',
        weight: first || need.urgency > 2.5 ? 1 : 0,
        text: `The council decides to build ${
          count > 1
            ? `${count}${first ? '' : ' more'} ${pluralOf(type.label)}`
            : `${first ? (before ? 'a new' : 'the first') : 'another'} ${type.label.toLowerCase()}`
        }.`,
        causes: [...answeredBy(context, need.kind, left), ...need.causes, { fact: need.reason }],
      });
      chosen.push({ kind: need.kind, decision });
      for (let i = 0; i < count; i += 1) {
        state.projects.push({
          ...stakeOut(state, need.kind, decision),
          id: state.counters.project,
          laborDone: 0,
          haul: haulTo(state, material, type.parts + electronics),
          decision,
        });
        state.counters.project += 1;
      }
    }
    const second = needs.find(({ kind }) => !chosen.some((one) => one.kind === kind));
    if (second) notePutOff(context, chosen, second, storesOf(context, dailyNeeds(context), upkeep));
    noteNoPanels(context, needs[0]?.kind);
    // While something is still being built, nobody would say that building has stopped.
    if (isShort && state.projects.length === 0) haltBuilding(context, upkeep.parts);
    else endHalt(context, upkeep.parts);
  },
};

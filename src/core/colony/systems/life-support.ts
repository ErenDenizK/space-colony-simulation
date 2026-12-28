/** Air, water, food, and warmth: what is made, what is used, and who goes without. */

import { clamp } from '../../math.ts';
import { dailyLeak, OXYGEN_PER_CUBIC_METER } from '../air.ts';
import {
  ageYears,
  countOf,
  eventsOf,
  fate,
  living,
  luck,
  move,
  outsideKelvin,
  recentEvents,
  record,
  recordDeaths,
  shortageCause,
  spokenDays,
  structuresOf,
} from '../colony.ts';
import {
  FOOD_USE,
  GREENHOUSE_FEEDS,
  GREENHOUSE_WATER,
  OXYGEN_PLANT_OUTPUT,
  OXYGEN_USE,
  WATER_LOSS,
  WATER_PER_OXYGEN,
  WATER_PLANT_OUTPUT,
} from '../content.ts';
import { mainLoss } from '../burden.ts';
import { AIR_WON_BACK, peopleAboard } from '../home-ship.ts';
import { blameLapse, praiseRule, sealedDays, SEALED_SPOILS } from '../rules.ts';
import { outageCauses, updateShortage } from '../trouble.ts';
import {
  DAYS_PER_YEAR,
  STEP_DAYS,
  type ColonyContext,
  type ColonySystem,
  type DeathCause,
  type EventCause,
} from '../types.ts';
import { fedBySea } from './answer.ts';
import { powerCauses } from './power.ts';

/** Days of use that the colony tries to keep in store. */
export const WATER_TARGET_DAYS = 120;
export const OXYGEN_TARGET_DAYS = 90;
/** A careful council fills larger barns. */
export function foodTargetDays(caution: number): number {
  return 110 + 300 * caution;
}

export interface DailyNeeds {
  water: number;
  oxygen: number;
  /** The part of the oxygen that people breathe. The rest leaks away. */
  breath: number;
  food: number;
}

export function dailyNeeds(context: ColonyContext): DailyNeeds {
  const { state, facts } = context;
  let eaters = 0;
  for (const person of living(state)) {
    eaters += ageYears(state, person) < 10 ? 0.6 : 1;
  }
  const greenhouses = structuresOf(state, 'greenhouse').length;
  const leak = dailyLeak(context) * OXYGEN_PER_CUBIC_METER;
  // Crops give back the oxygen that eating them uses, but only while they grow.
  const fromCrops = Math.min(eaters, dailyHarvest(context) / FOOD_USE) * OXYGEN_USE * 0.75;
  const ration = 1 - 0.3 * state.society.rationing;
  // The ship wins back a part of what is breathed out there.
  const won = peopleAboard(state).length * OXYGEN_USE * AIR_WON_BACK;
  const breath = facts.breathable
    ? 0
    : Math.max(0.05 * eaters, eaters * OXYGEN_USE - fromCrops - won);
  return {
    oxygen: facts.breathable ? 0 : breath + leak,
    breath,
    water: eaters * WATER_LOSS * ration + greenhouses * GREENHOUSE_WATER,
    food: eaters * FOOD_USE * ration,
  };
}

/** Food that the greenhouses make in one day, in kilograms. */
export function dailyHarvest(context: ColonyContext): number {
  const { state } = context;
  const lit = state.power.farming;
  const care = state.labor.coverage.grower;
  const knowledge = 1 + 0.35 * state.society.technology;
  let harvest = 0;
  for (const greenhouse of structuresOf(state, 'greenhouse')) {
    harvest += GREENHOUSE_FEEDS * FOOD_USE * (0.6 + 0.4 * greenhouse.condition);
  }
  const healthy = 1 - (state.farm.blight?.share ?? 0);
  return harvest * lit * (0.25 + 0.75 * care) * knowledge * healthy;
}

/** Food that comes out of the open sea in one day, in kilograms. */
function seaHarvest(context: ColonyContext, need: number): number {
  return need * fedBySea(context) * (0.25 + 0.75 * context.state.labor.coverage.grower);
}

function winWater(context: ColonyContext, daily: DailyNeeds): void {
  const { state } = context;
  const people = Math.max(1, living(state).length);
  const target = Math.max(daily.water * WATER_TARGET_DAYS, people * 60);
  const room = Math.max(0, target - state.stocks.water);
  let output = 0;
  for (const plant of structuresOf(state, 'water-plant')) {
    output += WATER_PLANT_OUTPUT * (0.5 + 0.5 * plant.condition);
  }
  output *=
    (state.power.lifeSupport * (0.2 + 0.8 * state.labor.coverage.miner) * STEP_DAYS) /
    state.site.waterEffort;
  const won = Math.min(room + daily.water * STEP_DAYS, output);
  if (won > 0) {
    move(state, 'water won', { water: won });
    state.site.waterTaken += won;
  }
}

function makeOxygen(context: ColonyContext, daily: DailyNeeds): void {
  const { state } = context;
  const target = daily.oxygen * OXYGEN_TARGET_DAYS + living(state).length * 15;
  const room = Math.max(0, target - state.stocks.oxygen) + daily.oxygen * STEP_DAYS;
  let output = 0;
  for (const plant of structuresOf(state, 'oxygen-plant')) {
    output += OXYGEN_PLANT_OUTPUT * (0.5 + 0.5 * plant.condition);
  }
  output *= state.power.lifeSupport * (0.4 + 0.6 * state.labor.coverage.engineer) * STEP_DAYS;
  const made = Math.min(room, output, (state.stocks.water * 0.8) / WATER_PER_OXYGEN);
  if (made > 0) move(state, 'oxygen made', { oxygen: made, water: -made * WATER_PER_OXYGEN });
}

/** Takes what is needed from a stock and returns the share that was missing. */
function use(
  context: ColonyContext,
  resource: 'water' | 'oxygen' | 'food',
  reason: string,
  amount: number,
): number {
  const { state } = context;
  const taken = Math.min(state.stocks[resource], amount);
  if (taken > 0) move(state, reason, { [resource]: -taken });
  return amount > 0 ? 1 - taken / amount : 0;
}

/** People who go without die by chance, in proportion to what is missing. */
function sufferLack(
  context: ColonyContext,
  depth: number,
  chancePerStep: number,
  cause: DeathCause,
  causes: EventCause[],
  detail: string,
): void {
  if (depth <= 0.02 || causes.length === 0) return;
  const lost = living(context.state).filter((person) => {
    const frailty = 1.4 - 0.6 * person.health;
    return luck(context, cause, person.id).chance(depth * chancePerStep * frailty);
  });
  if (lost.length > 0) recordDeaths(context, lost, cause, causes, detail);
}

/**
 * Share of the food that a body can go without for a long time. In the Minnesota experiment, men
 * lived for 24 weeks on 1,570 kcal a day instead of 3,468, and their basal rate fell by about 40%
 * (FAO, excerpt only). They grew thin and weak, and none of them died of it.
 */
const BODY_GIVES_UP = 0.4;
/**
 * Share of health that total hunger takes in ten days. Without any food at all, that is about two
 * months; on two thirds of a ration it takes years, because the loss goes with the square of what
 * is missing (invented, fitted to how long people live on part of their food).
 */
const STARVING = [0.07, 0.25] as const;

function feed(context: ColonyContext, missing: number): void {
  const { state } = context;
  const starving: number[] = [];
  // A body that gets two thirds of its food lives on, smaller and weaker. Below that it starves.
  const hunger = Math.max(0, missing - BODY_GIVES_UP) / (1 - BODY_GIVES_UP);
  for (const person of living(state)) {
    if (missing > 0.05) {
      const age = ageYears(state, person);
      // Some bodies last far longer than others, so a famine takes people one by one.
      const frailty = fate(context.experiment, 'frailty', person.id);
      const young = age < 6 || age > 62 ? 1.4 : 1;
      const loss = hunger * hunger * young * frailty.between(...STARVING);
      person.health = Math.max(0, person.health - loss);
    }
    if (person.health <= 0.08 && hunger > 0.02) starving.push(person.id);
  }
  const lost = living(state).filter((person) => starving.includes(person.id));
  if (lost.length > 0) {
    const hunger = shortageCause(state, 'food');
    const causes = [...blameLapse(state, 'sealed-store', hunger), ...hunger];
    recordDeaths(context, lost, 'hunger', causes, 'of hunger');
  }
}

export const lifeSupportSystem: ColonySystem = {
  id: 'life-support',
  purpose: 'Keeps air, water, food, and warmth in balance, person by person.',
  reads: [
    'clock',
    'environment',
    'structures',
    'labor',
    'power',
    'society',
    'site',
    'rules',
    'air',
    'farm',
    'ship',
    'answer',
  ],
  writes: ['stocks', 'flows', 'site', 'people', 'society', 'shortages', 'log'],
  step(context) {
    const { state } = context;
    if (living(state).length === 0) return;
    const daily = dailyNeeds(context);

    winWater(context, daily);
    makeOxygen(context, daily);
    const harvest = (dailyHarvest(context) + seaHarvest(context, daily.food)) * STEP_DAYS;
    // The colony lets beds rest when its stores are full.
    const wanted = Math.max(
      0,
      daily.food * (foodTargetDays(state.society.caution) + sealedDays(state)) - state.stocks.food,
    );
    const picked = Math.min(harvest, wanted + daily.food * STEP_DAYS);
    if (picked > 0) move(state, 'food grown', { food: picked });

    const missingOxygen = use(context, 'oxygen', 'oxygen breathed', daily.breath * STEP_DAYS);
    // What leaks away comes out of the tanks after people have breathed.
    use(context, 'oxygen', 'oxygen leaked', (daily.oxygen - daily.breath) * STEP_DAYS);
    sealRooms(context, daily);
    const missingWater = use(context, 'water', 'water used', daily.water * STEP_DAYS);
    const missingFood = use(context, 'food', 'food eaten', daily.food * STEP_DAYS);

    const foodDays = state.stocks.food / Math.max(daily.food, 1e-6);
    reportShortages(context, daily, { missingOxygen, missingWater, missingFood, foodDays });

    sufferLack(
      context,
      missingOxygen,
      0.85,
      'suffocation',
      shortageCause(state, 'oxygen'),
      'when the air runs out',
    );
    sufferLack(
      context,
      Math.max(0, missingWater - 0.35),
      0.8,
      'thirst',
      shortageCause(state, 'water'),
      'of thirst',
    );
    feed(context, missingFood);

    const outside = outsideKelvin(context);
    const severity = clamp(Math.abs(292 - outside) / 90, 0, 1);
    // At first everyone moves into a few warm rooms. That works until even those go cold.
    const chill = clamp(0.8 - state.power.lifeSupport, 0, 0.35) * severity;
    const cold = clamp(1 - state.power.lifeSupport / 0.45, 0, 1) * severity;
    updateShortage(context, {
      kind: 'warmth',
      depth: Math.max(cold, chill * 0.5),
      threshold: 0.05,
      begins:
        outside < 292 ? 'Frost creeps into the houses.' : 'The houses can no longer be cooled.',
      ends: outside < 292 ? 'The houses are warm again.' : 'The houses are cool again.',
      causes: () => powerCauses(state),
      otherwise: 'There is too little power for the houses.',
    });
    for (const person of living(state)) {
      if (chill > 0.02) {
        person.health = Math.max(0, person.health - cold * 0.12 - chill * 0.03);
      }
    }
    sufferLack(
      context,
      cold,
      0.3,
      outside < 292 ? 'cold' : 'heat',
      shortageCause(state, 'warmth'),
      outside < 292 ? 'of cold' : 'of heat',
    );

    guardStore(context, daily.food, harvest / STEP_DAYS);
    updateRationing(context, foodDays, harvest / STEP_DAYS, daily.food);
  },
};

interface Missing {
  missingOxygen: number;
  missingWater: number;
  missingFood: number;
  foodDays: number;
}

function reportShortages(context: ColonyContext, daily: DailyNeeds, missing: Missing): void {
  const { state } = context;
  const weakPower = (): EventCause[] => (state.power.lifeSupport < 0.85 ? powerCauses(state) : []);
  updateShortage(context, {
    kind: 'oxygen',
    depth: missing.missingOxygen,
    threshold: 0.01,
    begins: 'The oxygen is running out.',
    ends: 'There is enough air again.',
    causes: () => [
      ...outageCauses(state, ['oxygen-plant']),
      ...weakPower(),
      ...(state.stocks.water < daily.water * 3 ? shortageCause(state, 'water') : []),
    ],
    otherwise: 'More people breathe here than the oxygen plants can supply.',
  });
  updateShortage(context, {
    kind: 'water',
    depth: missing.missingWater,
    threshold: 0.02,
    begins: 'The water tanks are empty.',
    ends: 'The tanks fill again.',
    causes: () => [
      ...outageCauses(state, ['water-plant']),
      ...weakPower(),
      ...(state.site.waterEffort > 1.4 ? recentEvents(state, ['deposit'], 4000, 1) : []),
    ],
    otherwise: 'The water plants cannot win as much as the colony uses.',
  });
  updateShortage(context, {
    kind: 'food',
    depth: missing.missingFood,
    threshold: 0.03,
    begins: 'The food stores are empty.',
    ends: 'There is enough to eat again.',
    worse: 'What the beds still grow no longer feeds everyone.',
    causes: () => blameForHunger(context, daily),
    otherwise: `The greenhouses grow less than ${living(state).length} people eat.`,
  });
}

/** Days after which a failed harvest counts in full. A store that holds months empties slowly. */
const SLOW_DAYS = 180;
/** Days after a crop disease in which an empty store still goes back to it. */
const HEALING_DAYS = 500;

/** What took the harvest, the greatest loss first. */
function blameForHunger(context: ColonyContext, daily: DailyNeeds): EventCause[] {
  const { state } = context;
  const houses = structuresOf(state, 'greenhouse');
  const working = houses.length;
  // Worn beds and leaking pipes grow less, long before a greenhouse stands still.
  const growing = houses.reduce((sum, { condition }) => sum + 0.6 + 0.4 * condition, 0);
  const needed = Math.max(1, (daily.food / FOOD_USE / GREENHOUSE_FEEDS) * 1.1);
  // A storm on the last day has not emptied what a blight has eaten from for a year.
  const lasted = (since: number | undefined): number =>
    clamp((state.clock.day - (since ?? 0)) / SLOW_DAYS, 0.2, 1);
  const { blight, lastBlight } = state.farm;
  // New beds are healthy long before the store is full again.
  const healing = lastBlight ? 1 - (state.clock.day - lastBlight.endDay) / HEALING_DAYS : 0;
  const sick = blight ?? (healing > 0 ? lastBlight : null);
  const { answer } = state;
  const fromSea = answer.pens ? answer.pens.best - fedBySea(context) : 0;
  const losses: { lost: number; causes: EventCause[] }[] = [
    {
      lost: fromSea,
      causes:
        answer.pens?.closedUntil != null
          ? [{ event: answer.pens.poisoned! }]
          : answer.lean !== null
            ? [{ event: answer.lean }]
            : [],
    },
    {
      lost: sick
        ? sick.share * Math.min(1, blight ? 1 : healing) * lasted(state.log[sick.event]?.day)
        : 0,
      causes: sick ? [{ event: sick.event }] : [],
    },
    {
      lost: 1 - growing / needed,
      causes: [
        ...(state.air.noNewRooms === null ? [] : [{ event: state.air.noNewRooms }]),
        ...outageCauses(state, ['greenhouse']),
        ...shortageCause(state, 'parts'),
        {
          fact: `${countOf(working, 'greenhouse still feeds', 'greenhouses still feed')} ${living(state).length} people.`,
        },
      ],
    },
    {
      lost: (1 - state.power.farming) * lasted(state.shortages.power?.startedDay),
      causes: powerCauses(state),
    },
    {
      lost: 0.75 * (1 - state.labor.coverage.grower),
      causes: [
        ...(state.society.strike ? [{ event: state.society.strike.event }] : []),
        ...mainLoss(state, 6 * DAYS_PER_YEAR, 0.15),
        { fact: 'Too few hands are left to tend the crops.' },
      ],
    },
  ];
  return losses
    .filter(({ lost, causes }) => lost > 0.1 && causes.length > 0)
    .sort((a, b) => b.lost - a.lost)
    .flatMap(({ causes }) => causes);
}

/** What spoils behind the lock, and the day on which the lock is opened. */
function guardStore(context: ColonyContext, need: number, harvest: number): void {
  const { state } = context;
  const sealed = sealedDays(state) * need;
  if (sealed === 0) return;
  const kept = Math.min(state.stocks.food, sealed);
  move(state, 'food spoiled', { food: (-kept * SEALED_SPOILS * STEP_DAYS) / DAYS_PER_YEAR });
  const last = eventsOf(state, 'rule').findLast((event) => event.text.startsWith(STORE_OPENED));
  if (last && state.clock.day - last.day < 3 * DAYS_PER_YEAR) return;
  // It is opened only when the harvest fails, and not while a new store is still being filled.
  if (harvest > need * 0.8 || kept === sealed || kept < sealed * 0.4) return;
  const [cause] = [
    ...(state.farm.blight ? [{ event: state.farm.blight.event }] : []),
    ...outageCauses(state, ['greenhouse'], 1),
    ...powerCauses(state),
  ];
  const days = spokenDays(state.stocks.food / Math.max(need - harvest, 1e-6));
  praiseRule(state, 'sealed-store', `${STORE_OPENED} It lasts ${days}.`, cause);
}

const STORE_OPENED = 'The sealed store is opened.';

/** Closes off rooms when the tanks run low, and opens them once there is air to spare. */
function sealRooms(context: ColonyContext, daily: DailyNeeds): void {
  const { state } = context;
  const days = state.stocks.oxygen / Math.max(daily.oxygen, 1e-6);
  if (!state.site.sealed && daily.oxygen > 0 && days < 14) {
    state.site.sealed = true;
    record(state, {
      kind: 'decision',
      weight: 1,
      text: 'The council seals off every room that nobody needs, to save air.',
      causes: [
        { fact: `The tanks hold ${spokenDays(days)} of oxygen.` },
        ...outageCauses(state, ['oxygen-plant'], 1),
        ...powerCauses(state),
        ...shortageCause(state, 'water'),
      ],
    });
  } else if (state.site.sealed && days > 45) {
    state.site.sealed = false;
  }
}

function updateRationing(
  context: ColonyContext,
  foodDays: number,
  harvest: number,
  need: number,
): void {
  const { state } = context;
  const falling = harvest < need * 0.98;
  const limit = 90 + 120 * state.society.caution;
  const before = state.society.rationing;
  const wanted = falling && foodDays < limit ? clamp(1 - foodDays / limit, 0.25, 1) : 0;
  state.society.rationing = wanted > before ? wanted : Math.max(wanted, before - 0.04);
  if (before === 0 && state.society.rationing > 0) {
    record(state, {
      kind: 'decision',
      weight: 1,
      text: 'The council rations food.',
      causes: [
        { fact: `The stores last ${spokenDays(foodDays)}, and the harvest does not keep up.` },
        ...(state.farm.blight ? [{ event: state.farm.blight.event }] : []),
        ...outageCauses(state, ['greenhouse'], 1),
        ...powerCauses(state),
      ],
    });
  }
}

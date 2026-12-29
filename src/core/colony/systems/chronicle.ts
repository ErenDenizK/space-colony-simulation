/** Keeps statistics, marks milestones, notices thinning deposits, and writes the last entry. */

import { clamp } from '../../math.ts';
import { isDug } from '../../planet/physics.ts';
import { oxygenShare } from '../air.ts';
import { fate, living, outsideKelvin, record } from '../colony.ts';
import { mainLoss } from '../burden.ts';
import type { ColonyContext, ColonyState, ColonySystem, EventCause, Field } from '../types.ts';
import { dailyNeeds } from './life-support.ts';

const SAMPLE_STEPS = 10;
const POPULATION_MARKS: readonly number[] = [50, 100, 200, 500, 1000, 2000];

/** Adds up how well each group is served with power, for the mean in the next sample. */
function countPower({ tally, power }: ColonyState): void {
  tally.steps += 1;
  tally.lifeSupport += power.lifeSupport;
  tally.farming += power.farming;
  tally.industry += power.industry;
}

/** Writes down one line of statistics. */
export function takeSample(context: ColonyContext): void {
  const { state } = context;
  // The last sample can fall on the day of an ordinary one, with no step in between.
  const mean = (sum: number, now: number): number =>
    state.tally.steps > 0 ? sum / state.tally.steps : now;
  const daily = dailyNeeds(context);
  const days = (stock: number, use: number): number => (use > 0 ? Math.min(stock / use, 9999) : 0);
  state.history.push({
    day: state.clock.day,
    population: living(state).length,
    powerGeneration: state.power.generation,
    powerDemand: state.power.demand,
    foodDays: days(state.stocks.food, daily.food),
    waterDays: days(state.stocks.water, daily.water),
    oxygenDays: days(state.stocks.oxygen, daily.oxygen),
    partsKilograms: state.stocks.parts,
    electronicsKilograms: state.stocks.electronics,
    morale: state.society.morale,
    caution: state.society.caution,
    technology: state.society.technology,
    structures: state.structures.filter((structure) => structure.status === 'working').length,
    oxygenShare: oxygenShare(state.air.filling),
    lifeSupport: mean(state.tally.lifeSupport, state.power.lifeSupport),
    farming: mean(state.tally.farming, state.power.farming),
    industry: mean(state.tally.industry, state.power.industry),
    metalShare: state.metal && state.metal.least / Math.max(1, state.metal.first),
    outsideKelvin: Math.round(outsideKelvin(context) * 10) / 10,
  });
  state.tally = { steps: 0, lifeSupport: 0, farming: 0, industry: 0 };
}

/** How people speak of the water in their ground: as ice, or as damp earth. */
function groundWords(context: ColonyContext): Record<'poor' | 'rich' | 'thin' | 'empty', string> {
  const { water, site } = context.facts;
  if (water === 'ground-ice' && site.temperatureKelvin < 273) {
    return {
      poor: 'The ice here is dirtier and deeper than the probes had shown.',
      rich: 'The ice here is purer than anyone had hoped.',
      thin: 'The ice near the settlement is getting thin. Water costs more work every year.',
      empty: 'The old ice field is empty. Miners open a new one',
    };
  }
  return {
    poor: 'The ground here holds less water than the probes had shown.',
    rich: 'The ground here holds more water than anyone had hoped.',
    thin: 'The ground near the settlement is running dry. Water costs more work every year.',
    empty: 'The old diggings are dry. Miners open new ones',
  };
}

/** After the first months, the miners know whether the probes told the truth. */
function judgeGround(context: ColonyContext): void {
  const { state } = context;
  if (state.clock.step !== 14) return;
  const { waterLuck } = state.site;
  if (waterLuck < 1.25 && waterLuck > 0.8) return;
  record(state, {
    kind: 'deposit',
    weight: 1,
    text: waterLuck > 1 ? groundWords(context).poor : groundWords(context).rich,
    causes: [{ fact: 'A few drill holes from robots are not the whole ground.' }],
  });
}

/** How deep miners dig, and the weight of a cubic meter of ground (both assumed). */
const DIG_METERS = 2;
const GROUND_KILOGRAMS = 1_500;
/** A turn after which no two fields lie in one direction. */
const FIELD_TURN = 137.5;

/**
 * The next field. A square that holds so much water, dug two meters deep, has a width, and fields
 * of that width side by side reach outward with the root of their number.
 */
function openField({ experiment, state }: ColonyContext, kilograms: number): Field {
  const { groundIceShare } = experiment.planet.parameters;
  const ground = kilograms / Math.max(groundIceShare, 0.01);
  const width = Math.sqrt(ground / GROUND_KILOGRAMS / DIG_METERS);
  const { depositsOpened } = state.site;
  const first = fate(experiment, 'new field').between(0, 360);
  return {
    day: state.clock.day,
    meters: width * Math.sqrt(depositsOpened),
    degrees: (first + FIELD_TURN * (depositsOpened - 1)) % 360,
  };
}

const WINDS = [
  'north',
  'northeast',
  'east',
  'southeast',
  'south',
  'southwest',
  'west',
  'northwest',
];

/** "300 meters to the southeast". */
function whereIs({ meters, degrees }: Field): string {
  const far =
    meters < 950
      ? `${Math.max(1, Math.round(meters / 100)) * 100} meters`
      : `${(meters / 1000).toFixed(1)} kilometers`;
  return `${far} to the ${WINDS[Math.round(degrees / 45) % WINDS.length]!}`;
}

/** The nearest ice or brine is used first. Later water costs more work. */
function watchDeposit(context: ColonyContext): void {
  const { state, facts } = context;
  if (!isDug(facts.water)) return;
  judgeGround(context);
  const share = context.experiment.planet.parameters.groundIceShare;
  const size = 4e6 + 9e7 * share;
  const used = state.site.waterTaken / size - state.site.depositsOpened;
  const thinning = clamp(used, 0, 1);
  const before = state.site.waterEffort;
  // The fields lie side by side on a plain, so the way to them grows with the root of their number.
  const distance = 0.3 * Math.sqrt(state.site.depositsOpened);
  state.site.waterEffort = state.site.waterLuck * (1 + distance + 1.3 * thinning * thinning);
  const late = 1.5 * state.site.waterLuck;
  if (before <= late && state.site.waterEffort > late && used < 1) {
    record(state, {
      kind: 'deposit',
      weight: 1,
      text: groundWords(context).thin,
      causes: [
        { fact: `${Math.round(state.site.waterTaken / 1000)} tonnes have been taken so far.` },
      ],
    });
  }
  if (used >= 1) {
    state.site.depositsOpened += 1;
    const field = openField(context, size);
    state.site.fields.push(field);
    record(state, {
      kind: 'deposit',
      weight: 1,
      text: `${groundWords(context).empty} ${whereIs(field)}.`,
      causes: [
        { fact: `${Math.round(state.site.waterTaken / 1000)} tonnes have been taken so far.` },
      ],
    });
  }
}

function markMilestones(context: ColonyContext): void {
  const { state } = context;
  const people = living(state).length;
  const before = Math.max(
    context.experiment.colony.crew,
    ...state.history.slice(0, -1).map((sample) => sample.population),
  );
  for (const mark of POPULATION_MARKS) {
    if (before < mark && people >= mark) {
      const born = living(state).filter((person) => person.bornHere).length;
      record(state, {
        kind: 'milestone',
        weight: 1,
        text: `${mark} people live here now.`,
        causes: [{ fact: `${born} of them were born here.` }],
      });
    }
  }
}

function closeStory(context: ColonyContext): void {
  const { state } = context;
  if (living(state).length > 0) return;
  const last = state.people.findLast((person) => person.end?.day === state.clock.day);
  const left = state.log.findLast((event) => event.kind === 'departure');
  const abandoned = last?.end?.kind === 'left';
  const causes: EventCause[] = [];
  if (abandoned && left) causes.push({ event: left.id });
  // What took most of them says more than what took the last one.
  else causes.push(...mainLoss(state, 4 * 365));
  for (let i = state.log.length - 1; i >= 0 && causes.length < 3; i -= 1) {
    const event = state.log[i];
    if (event?.kind === 'death' && state.clock.day - event.day < 800) {
      causes.push({ event: event.id });
    }
  }
  const event = record(state, {
    kind: 'end',
    weight: 3,
    text: abandoned
      ? 'The settlement is empty. The lights go out one by one.'
      : 'Nobody is left. The last window goes dark.',
    causes: causes.length > 0 ? causes : [{ fact: 'One by one, everyone was gone.' }],
  });
  state.outcome = { kind: abandoned ? 'abandoned' : 'died-out', day: state.clock.day, event };
}

export const chronicleSystem: ColonySystem = {
  id: 'chronicle',
  purpose: 'Writes down what happened, and notices when the story is over.',
  reads: [
    'clock',
    'people',
    'stocks',
    'power',
    'society',
    'air',
    'environment',
    'labor',
    'ship',
    'farm',
    'metal',
  ],
  writes: ['history', 'tally', 'site', 'structures', 'people', 'society', 'log', 'outcome'],
  step(context) {
    const { state } = context;
    watchDeposit(context);
    countPower(state);
    if (state.clock.step % SAMPLE_STEPS === 0) {
      takeSample(context);
      markMilestones(context);
    }
    closeStory(context);
    if (state.outcome) takeSample(context);
  },
};

/**
 * Fine dust in people's lungs.
 *
 * Nobody breathes the world outside, so every milligram comes in through an airlock, on a suit
 * that was out in the dirt. What it does inside depends on the grain: dust that wind or water
 * has rolled around is blunt, and dust from a world where nothing moves is a field of fresh
 * fracture surfaces. NASA's advisory group set a limit of 0.3 mg/m³ for lunar dust, between
 * crystalline quartz at 0.05 to 0.1 and inert titanium dioxide at 5, and the reason given is the
 * freshly broken surface, not the chemistry.
 *
 * The load adds up over years, because the lung clears a fraction of it a year and no more, and
 * it changes what somebody can do long before it kills them.
 */

import { clamp, exp, smoothstep } from '../../math.ts';
import { ageYears, fate, living, record, move, structuresOf } from '../colony.ts';
import { safetyFromKnowledge } from '../trouble.ts';
import {
  DAYS_PER_YEAR,
  OCCUPATIONS,
  STEP_DAYS,
  type ColonyContext,
  type ColonyState,
  type ColonySystem,
  type EventCause,
  type Occupation,
  type Person,
} from '../types.ts';
import { OUTSIDE, WORKING_AGE } from './labor.ts';

/** What the rooms of a dusty world hold, in mg/m³. NASA's limit for lunar dust is 0.3. */
const DIRTY_AIR = 0.35;
/** Cubic meters of air that a working adult breathes in a day. */
const BREATHED_PER_DAY = 20;
/** Share of what is breathed in that stays deep in the lung (theoretical: respirable fraction). */
const DEPOSITED = 0.3;
/** Share of the load that the lung clears in a year while it still can. */
const CLEARED_PER_YEAR = 0.45;
/**
 * Milligrams at which the lung's own cleaning drowns in the dust.
 *
 * The cells that carry particles away are themselves loaded, so clearance all but stops and
 * what is left is walled off for good: a lung that has been full does not empty again. The
 * threshold is invented; that clearance fails under a load is the measured part.
 */
const OVERLOAD = 1_500;

/**
 * Milligrams at which sharp dust has taken a quarter of what a pair of lungs could do.
 *
 * Miners with simple pneumoconiosis carry dust by the gram, not the milligram, which is why
 * this is eight grams and not one.
 */
const QUARTER_LOST = 8_000;
/** Harm at which somebody gives up every job outside. */
const INSIDE_WORK = 0.3;
/** Harm at which the colony first understands what it is looking at. */
const RECOGNIZED = 0.12;

/** Parts for a dust lock at every door, in kilograms (invented). */
const LOCK_PARTS = 900;
/** Share of the dust that still comes in once the locks are built (invented). */
const LOCK_SHARE = 0.35;

const KNOWN = 'The dust is in people’s lungs. It comes in on the suits.';
const LOCKS = 'The council puts a dust lock and a brush at every door.';

/**
 * How blunt the grains are, from 0 for fresh fracture to 1 for rolled sand.
 *
 * Grains are rounded by being moved against each other, which needs wind with air behind it or
 * a liquid. The Moon has neither, so its grains keep the edges that the last impact gave them.
 */
export function bluntness(context: ColonyContext): number {
  const { facts, experiment } = context;
  const { hazeOpticalDepth, waterCoverage } = experiment.planet.parameters;
  // Dust hanging in the air is dust that the air has carried, and what the air carries it also
  // rolls. Thin air lifts only the finest grains, so it rounds them slowly.
  const carried =
    smoothstep(0.03, 0.5, hazeOpticalDepth) * smoothstep(0.0003, 0.01, facts.site.pressureBar);
  const water = facts.water === 'sea' || facts.water === 'ice' ? waterCoverage : 0;
  return clamp(0.8 * carried + 0.9 * water, 0, 1);
}

/** How much respirable dust there is outside to be carried in, relative to a dusty world. */
function dustOutside(context: ColonyContext): number {
  const { facts, state, experiment } = context;
  if (facts.site.kind === 'floating') return 0;
  // Loose ground that nobody has ever washed. A sea or a sheet of ice holds its dust down.
  const loose = facts.water === 'sea' ? 0.1 : facts.water === 'ice' ? 0.35 : 1;
  // Dust that hangs in the air settles on everything that goes out, storms worst of all.
  const hanging =
    experiment.planet.parameters.hazeOpticalDepth * state.environment.dustFactor +
    (state.environment.storm?.opticalDepth ?? 0) * 0.3;
  // Even where the air is clear, boots and wheels raise their own cloud, and in low gravity
  // it hangs there far longer before it falls.
  const raised = clamp(9.81 / Math.max(facts.gravity, 0.1), 1, 3);
  return loose * (0.35 * raised + 0.9 * clamp(hanging, 0, 2));
}

/** Milligrams of dust that one person breathes in per step, by what they do and what they know. */
function intake(context: ColonyContext, person: Person, outside: number): number {
  const { state } = context;
  const age = ageYears(state, person);
  if (age < 4) return 0;
  const works =
    person.occupation !== null && age >= WORKING_AGE && OUTSIDE.includes(person.occupation);
  // Everybody breathes the same rooms. Whoever brings the dust in breathes it before it spreads.
  const share = works ? 1 : 0.35;
  const child = age < WORKING_AGE ? 0.6 : 1;
  // Airlocks, brushes, and the habit of not walking into the kitchen in a suit.
  const kept = safetyFromKnowledge(state) * (hasLocks(state) ? LOCK_SHARE : 1);
  const breathed = BREATHED_PER_DAY * STEP_DAYS * child;
  return DIRTY_AIR * outside * share * kept * breathed * DEPOSITED;
}

function hasLocks(state: ColonyState): boolean {
  return state.log.some((event) => event.text === LOCKS);
}

/** What the load has taken from a pair of lungs, from 0 to 1. */
export function harmOf(context: ColonyContext, person: Person, blunt: number): number {
  // A fixed sensitivity, as with hunger: the same dust leaves one person coughing and another well.
  const sensitivity = fate(context.experiment, 'lungs', person.id).between(0.6, 1.6);
  const sharp = 1 - 0.75 * blunt;
  return 1 - exp((-person.dustMilligrams * sensitivity * sharp) / (QUARTER_LOST / 0.2877));
}

/** The trade that a town most needs among those that keep people indoors. */
function insideTrade(state: ColonyState): Occupation {
  const inside = OCCUPATIONS.filter((trade) => !OUTSIDE.includes(trade));
  let best = inside[0]!;
  let worst = Infinity;
  for (const trade of inside) {
    const have = state.labor.capacity[trade];
    if (have < worst) {
      worst = have;
      best = trade;
    }
  }
  return best;
}

export const dustSystem: ColonySystem = {
  id: 'dust',
  purpose: 'Carries the dust of the world into people’s lungs, and takes its payment in years.',
  reads: ['clock', 'environment', 'labor', 'society', 'structures', 'stocks'],
  writes: ['people', 'stocks', 'flows', 'log'],
  step(context) {
    const { state } = context;
    const people = living(state);
    if (people.length === 0) return;
    const outside = dustOutside(context);
    const blunt = bluntness(context);
    const years = STEP_DAYS / DAYS_PER_YEAR;
    const clearing = CLEARED_PER_YEAR * years;

    let worst: { person: Person; harm: number } | null = null;
    const retired: Person[] = [];
    for (const person of people) {
      const load = person.dustMilligrams;
      // The fuller the lung, the less of it the lung can clear, and past the overload what is
      // in there stays in there.
      const cleared = load * clearing * exp(-load / OVERLOAD);
      person.dustMilligrams = Math.max(0, load - cleared + intake(context, person, outside));
      const harm = harmOf(context, person, blunt);
      if (harm < 0.02) continue;
      // Breath that comes short slowly: the ceiling of a person's health falls with the load.
      person.health = Math.min(person.health, 1 - 0.75 * harm);
      if (!worst || harm > worst.harm) worst = { person, harm };
      const works =
        person.occupation !== null &&
        OUTSIDE.includes(person.occupation) &&
        ageYears(state, person) >= WORKING_AGE;
      if (works && harm > INSIDE_WORK) retired.push(person);
    }
    if (!worst) return;
    const told = tellOnce(context, worst, blunt, outside);
    for (const person of retired) {
      const trade = insideTrade(state);
      const was = person.occupation!;
      person.occupation = trade;
      record(state, {
        kind: 'milestone',
        weight: 0,
        text: `${person.name}, ${Math.floor(ageYears(state, person))}, gives up work outside and takes up ${trade === 'teacher' ? 'teaching' : `work as a ${trade}`}.`,
        causes: [
          ...(told === null ? [] : [{ event: told }]),
          {
            fact: `Years outside as ${was === 'engineer' ? 'an' : 'a'} ${was} have left their lungs short of breath.`,
          },
        ],
        people: [person.id],
      });
    }
    if (retired.length > 0) buildLocks(context, told);
  },
};

/** Says once what is happening to people, when somebody first puts it together. */
function tellOnce(
  context: ColonyContext,
  worst: { person: Person; harm: number },
  blunt: number,
  outside: number,
): number | null {
  const { state } = context;
  const known = state.log.find((event) => event.text === KNOWN);
  if (known) return known.id;
  if (worst.harm < RECOGNIZED || structuresOf(state, 'clinic').length === 0) return null;
  const causes: EventCause[] = [];
  if (state.environment.dusty !== null) causes.push({ event: state.environment.dusty });
  causes.push({
    fact:
      blunt < 0.3
        ? 'Nothing out there has ever rounded a grain of this dust. Every edge is a fresh break.'
        : 'The dust is worn round, and the lungs carry more of it before it tells.',
  });
  causes.push({
    fact: `The rooms hold about ${(DIRTY_AIR * outside).toFixed(1)} mg of dust in every cubic meter of air.`,
  });
  return record(state, {
    kind: 'milestone',
    weight: 2,
    text: KNOWN,
    causes,
    people: [worst.person.id],
  });
}

/** A dust lock at every door, once the colony knows what it costs not to have one. */
function buildLocks(context: ColonyContext, told: number | null): void {
  const { state } = context;
  if (told === null || hasLocks(state)) return;
  if (state.stocks.parts < LOCK_PARTS * 2.5) return;
  move(state, 'dust locks', { parts: -LOCK_PARTS });
  record(state, {
    kind: 'decision',
    weight: 1,
    text: LOCKS,
    causes: [
      { event: told },
      {
        fact: `It keeps about ${Math.round(100 - 100 * LOCK_SHARE)}% of the dust out of the rooms.`,
      },
    ],
  });
}

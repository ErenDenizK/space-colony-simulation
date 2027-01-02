/** The fuel of the reactors: it comes by ship, and here nobody can make any. */

import { clamp } from '../math.ts';
import { eventsOf, record, standing, structuresOf } from './colony.ts';
import { GENERATORS, STRUCTURE_TYPES } from './content.ts';
import { generatorOutput, reactorsNeeded } from './systems/power.ts';
import {
  DAYS_PER_YEAR,
  type ColonyContext,
  type ColonyState,
  type EventCause,
  type Structure,
} from './types.ts';

/** Condition at which a reactor is empty. */
export const EMPTY_AT = 0.02;
/** The council speaks of the end this long before it comes. */
const NOTICE_YEARS = 2;
/** What a reactor burns while nobody needs it, so that it can start at once (invented). */
const STANDBY = 0.1;
/** Output below which a generator is not worth its bolts, in kilowatts (invented). */
const WORTHLESS_KILOWATTS = 3;

/** Why a reactor stops for good. */
export const FUEL_LASTS: EventCause = {
  fact: 'The fuel of a reactor lasts about fourteen years at full power, and none can be made here.',
};

const LAST_FUEL = 'In two years the last reactor goes dark.';

/** Why no fuel comes any more: the day on which the ships ended, if there were any. */
export function fuelEnds(state: ColonyState): EventCause[] {
  const end = eventsOf(state, 'support-changed').at(-1);
  return state.supply.nextShipDay === null && end ? [{ event: end.id }, FUEL_LASTS] : [FUEL_LASTS];
}

/**
 * How hard each reactor runs, from `STANDBY` to 1. The emptiest ones carry the town until they
 * are spent, and the others wait with their fuel. So they go dark one after another, where there
 * are more than the town needs. A broken one burns nothing.
 */
export function reactorLoads(context: ColonyContext): Map<Structure, number> {
  let needed = reactorsNeeded(context);
  const loads = new Map<Structure, number>();
  const all = [...structuresOf(context.state, 'reactor')];
  all.sort((a, b) => a.condition - b.condition || a.id - b.id);
  for (const reactor of all) {
    loads.set(reactor, clamp(needed, STANDBY, 1));
    needed -= 1;
  }
  return loads;
}

/** Years of service that the fuel of one reactor allows at a certain load. */
export function yearsAt(reactor: Structure, load: number): number {
  const fuel = Math.max(0, reactor.condition - EMPTY_AT);
  return (fuel * STRUCTURE_TYPES.reactor.lifetimeYears) / load;
}

/** Years until the last reactor is empty, if the town goes on as it does now. */
export function fuelYears(context: ColonyContext): number {
  const reactors = standing(context.state, 'reactor');
  let fuel = 0;
  for (const reactor of reactors) fuel += yearsAt(reactor, 1);
  const least = STANDBY * reactors.length;
  return fuel / Math.max(least, reactorsNeeded(context), 1e-6);
}

/** What follows for a town whose last reactor has just gone dark, or an empty text. */
export function afterLastReactor(context: ColonyContext, empty: Structure): string {
  const { state } = context;
  if (standing(state, 'reactor').some(({ id }) => id !== empty.id)) return '';
  return structuresOf(state, 'high-kite').length > 0
    ? ' The kites have to carry the town now.'
    : '';
}

/** Whether the last reactor is empty within two years, and nothing can take its place. */
function lastFuelRunsOut(context: ColonyContext, needed: number, others: number): boolean {
  const { state } = context;
  if (standing(state, 'reactor').length === 0) return false;
  if (state.supply.reactorKits > 0 || others >= needed) return false;
  if (state.projects.some(({ kind }) => kind === 'reactor')) return false;
  const years = fuelYears(context);
  const { nextShipDay } = state.supply;
  if (nextShipDay !== null && nextShipDay < state.clock.day + years * DAYS_PER_YEAR) return false;
  return years <= NOTICE_YEARS;
}

/** What else there is: nothing on this world, or too little of it. */
function describeOthers({ facts }: ColonyContext): string {
  const isAlone = GENERATORS.every(
    (kind) => kind === 'reactor' || generatorOutput(facts, kind) < WORTHLESS_KILOWATTS,
  );
  return isAlone
    ? 'Nothing else here makes enough power.'
    : 'What else has been built does not make enough power.';
}

/**
 * Warns before the last reactor goes dark. `needed` is what the town cannot do without, and
 * `others` what everything else makes, in kilowatts.
 */
export function watchFuel(context: ColonyContext, needed: number, others: number): void {
  const { state } = context;
  if (!lastFuelRunsOut(context, needed, others)) return;
  const since = state.clock.day - 5 * DAYS_PER_YEAR;
  if (
    eventsOf(state, 'milestone').some(({ text, day }) => text.startsWith(LAST_FUEL) && day > since)
  )
    return;
  const text = `${LAST_FUEL} ${describeOthers(context)}`;
  record(state, { kind: 'milestone', weight: 2, text, causes: fuelEnds(state) });
}

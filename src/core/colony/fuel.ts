/** The fuel of the reactors: it comes by ship, and here nobody can make any. */

import { eventsOf, record, standing, structuresOf } from './colony.ts';
import { STRUCTURE_TYPES } from './content.ts';
import { DAYS_PER_YEAR, type ColonyContext, type EventCause, type Structure } from './types.ts';

/** Condition at which a reactor is empty. */
export const EMPTY_AT = 0.02;
/** The council speaks of the end this long before it comes. */
const NOTICE_YEARS = 2;

/** Why a reactor stops for good. */
export const FUEL_LASTS: EventCause = {
  fact: 'The fuel of a reactor lasts about fourteen years, and none can be made here.',
};

const LAST_FUEL = 'In two years the last reactor goes dark. Nothing else here makes enough power.';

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
  const reactors = standing(state, 'reactor');
  if (reactors.length === 0 || state.supply.reactorKits > 0 || others >= needed) return false;
  if (state.projects.some(({ kind }) => kind === 'reactor')) return false;
  const fullest = Math.max(...reactors.map(({ condition }) => condition));
  const days = (fullest - EMPTY_AT) * STRUCTURE_TYPES.reactor.lifetimeYears * DAYS_PER_YEAR;
  const { nextShipDay } = state.supply;
  if (nextShipDay !== null && nextShipDay < state.clock.day + days) return false;
  return days <= NOTICE_YEARS * DAYS_PER_YEAR;
}

/**
 * Warns before the last reactor goes dark. `needed` is what the town cannot do without, and
 * `others` what everything else makes, in kilowatts.
 */
export function watchFuel(context: ColonyContext, needed: number, others: number): void {
  const { state } = context;
  if (!lastFuelRunsOut(context, needed, others)) return;
  const since = state.clock.day - 5 * DAYS_PER_YEAR;
  if (eventsOf(state, 'milestone').some(({ text, day }) => text === LAST_FUEL && day > since))
    return;
  record(state, { kind: 'milestone', weight: 2, text: LAST_FUEL, causes: [FUEL_LASTS] });
}

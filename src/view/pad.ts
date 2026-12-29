/** When a ship stands on the pad of a town, and how high it flies above it before and after. */

import type { ColonyState } from '../core/colony/types.ts';

/** Days that a ship takes to come down or leave. */
export const SHIP_DAYS = 25;
/** Days that a ship stands on its pad, and how high it goes. */
const SHIP_STAY = 420;
const SHIP_TOP = 2600;
/**
 * Days for which a ship has stood on its pad when the log says who goes home with it. A step of the
 * colony lasts ten days, and the log speaks at its end. These are the days on which people walk to
 * the ship.
 */
export const BOARDING_DAYS = 6;

/**
 * Days on which a ship touched the ground of the pad. The one that people live in until their houses
 * stand has a place of its own, and then the pad stays empty.
 */
export function touchdownsOf({
  log,
  people,
  ship,
}: Pick<ColonyState, 'log' | 'people'> & Partial<Pick<ColonyState, 'ship'>>): number[] {
  const leaving = new Set(people.map(({ end }) => (end?.kind === 'left' ? end.day : null)));
  const landed = log.filter(({ kind }) => kind === 'ship-arrived');
  const first = ship ? [] : [0];
  return [...first, ...landed.map(({ day }) => day - (leaving.has(day) ? BOARDING_DAYS : 0))];
}

/**
 * How far the ship is away from its pad, from 0 where it stands to 1 where nobody sees it any more.
 * A ship stays until its way home opens, and the last one leaves an empty pad. `flight` is how many
 * days it takes to come down. While years fly, that is more than a ship would need, and one that
 * could not even get away before the next one comes stays where it is.
 */
export function shipAwayOn(
  touchdowns: readonly number[],
  today: number,
  flight = SHIP_DAYS,
): number {
  const next = touchdowns.findIndex((day) => day > today);
  const landed = touchdowns[next < 0 ? touchdowns.length - 1 : next - 1];
  const coming = next < 0 ? Infinity : touchdowns[next]!;
  const left = landed === undefined ? -Infinity : landed + SHIP_STAY;
  if (today <= left || coming - left < 2 * flight) return 0;
  return Math.min(1, (today - left) / flight, (coming - today) / flight);
}

/** Height of a ship above its pad, or null where it is gone. */
export function shipHeightAt(away: number): number | null {
  return away >= 1 ? null : away * away * SHIP_TOP;
}

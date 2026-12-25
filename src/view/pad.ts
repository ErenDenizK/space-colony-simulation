/** When a ship stands on the pad of a town, and how high it flies above it before and after. */

import type { ColonyState } from '../core/colony/types.ts';

/** Days that a ship stands on its pad, days that it takes to come down or leave, and how high it goes. */
const SHIP_STAY = 420;
const SHIP_DAYS = 25;
const SHIP_TOP = 2600;
/**
 * Days for which a ship has stood on its pad when the log says who goes home with it. A step of the
 * colony lasts ten days, and the log speaks at its end. These are the days on which people walk to
 * the ship.
 */
export const BOARDING_DAYS = 6;

/** Days on which a ship touched the ground. */
export function touchdownsOf({ log, people }: ColonyState): number[] {
  const leaving = new Set(people.map(({ end }) => (end?.kind === 'left' ? end.day : null)));
  const landed = log.filter(({ kind }) => kind === 'ship-arrived');
  return [0, ...landed.map(({ day }) => day - (leaving.has(day) ? BOARDING_DAYS : 0))];
}

/**
 * Height of the ship above its pad, or null while there is none. A ship stays until
 * its way home opens, and the last one leaves an empty pad.
 */
export function shipHeightOn(touchdowns: readonly number[], today: number): number | null {
  const landed = touchdowns.findLast((day) => day <= today + SHIP_DAYS);
  if (landed === undefined) return null;
  const since = today - landed;
  if (since > SHIP_STAY + SHIP_DAYS) return null;
  const away = Math.max(0, -since, since - SHIP_STAY) / SHIP_DAYS;
  return away * away * SHIP_TOP;
}

/** What the readings of all four fields share: what they are read from, and how they are worded. */

import type { Sample } from '../../../core/colony/types.ts';
import { DAYS_PER_YEAR } from '../../../core/colony/types.ts';
import type { PlanetFacts } from '../../../core/planet/physics.ts';
import { spoken } from '../../dom.ts';
import type { Measure } from '../measures.ts';
import type { Past } from './past.ts';

/** One day of one colony, as far as the record knows it. */
export interface Moment {
  readonly past: Past;
  readonly facts: PlanetFacts;
  readonly day: number;
  /** Hour of the day in the picture, as a share of it, or null for the mean of the day. */
  readonly clock: number | null;
  /** The last count of the town. There is none in the first hundred days. */
  readonly sample: Sample | undefined;
}

/** A reading without what is the same for all: its field, its alarm, and its reason. */
export type Draft = Pick<Measure, 'name' | 'label' | 'value'> &
  Partial<Pick<Measure, 'unit' | 'when' | 'level' | 'telling' | 'past'>>;

/** On the very day, because the record gives a date to everything that it follows from. */
export const NOW = 'now';
/** The town counts its stores and asks its people every hundred days, and holds nothing between. */
export const COUNTED = 'at the last count';
export const SO_FAR = 'so far';
export const ALWAYS = 'always';
export const MEAN = 'mean of the year';

export const lastYear = (day: number): string =>
  day < DAYS_PER_YEAR ? 'since the landing' : 'in the last year';

export const percent = (share: number): string => String(Math.round(share * 100));

export const amount = (count: number): string => Math.round(count).toLocaleString('en-US');

/** A stretch of time as a short number with its unit. */
export function lasting(days: number): { value: string; unit: string } {
  if (days >= 2 * DAYS_PER_YEAR)
    return { value: spoken(Math.round(days / DAYS_PER_YEAR)), unit: 'years' };
  const whole = Math.round(days);
  return { value: String(whole), unit: whole === 1 ? 'day' : 'days' };
}

/** How long something has been going on. Whoever asks on its first day hears of one day. */
export const lastingSince = (since: number, day: number): { value: string; unit: string } =>
  lasting(Math.max(1, day - since));

/** A mass as a short number with its unit. */
export const mass = (kilograms: number): { value: string; unit: string } =>
  kilograms < 1000
    ? { value: amount(kilograms), unit: 'kg' }
    : { value: spoken(kilograms / 1000), unit: 'tonnes' };

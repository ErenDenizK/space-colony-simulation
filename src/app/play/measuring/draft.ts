/** What the readings of all four fields share: what they are read from, and how they are worded. */

import type { Sample } from '../../../core/colony/types.ts';
import { DAYS_PER_YEAR } from '../../../core/colony/types.ts';
import type { PlanetFacts } from '../../../core/planet/physics.ts';
import { spoken } from '../../dom.ts';
import type { Measure, Saying, Words } from '../measures.ts';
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
  Partial<Pick<Measure, 'unit' | 'when' | 'level' | 'telling' | 'past' | 'says'>>;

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

// How a plain number of the past is said. Whoever points at a year hears it in these words.

export const counted: Saying = (count) => ({ value: amount(count), unit: '' });
export const shared: Saying = (share) => ({ value: percent(share), unit: '%' });
export const inYears: Saying = (years) => ({ value: amount(years), unit: 'years old' });
export const inCelsius: Saying = (degrees) => ({ value: signed(degrees), unit: '°C' });
/** In a unit of its own, with as many digits as a reader needs. */
const finely =
  (unit: string): Saying =>
  (value) => ({ value: spoken(Number(value.toFixed(1))), unit });
export const inWind = finely('m/s');
export const inMeters = finely('m');
/** Kilowatts as a short number with its unit, which stays the same while a town grows. */
export const inWatts: Saying = (kilowatts) =>
  kilowatts < 100
    ? { value: spoken(kilowatts), unit: 'kW' }
    : { value: spoken(kilowatts / 1000), unit: 'MW' };
export const inMegawattHours = finely('MWh');

/** A whole number with a real minus, which is as wide as a digit. */
export const signed = (value: number): string => {
  const whole = Math.round(value);
  return `${whole < 0 ? '−' : ''}${Math.abs(whole)}`;
};

/** A stretch of time as a short number with its unit. */
export function lasting(days: number): Words {
  if (days >= 2 * DAYS_PER_YEAR)
    return { value: spoken(Math.round(days / DAYS_PER_YEAR)), unit: 'years' };
  const whole = Math.round(days);
  return { value: String(whole), unit: whole === 1 ? 'day' : 'days' };
}

/** How long something has been going on. Whoever asks on its first day hears of one day. */
export const lastingSince = (since: number, day: number): Words =>
  lasting(Math.max(1, day - since));

/** A mass as a short number with its unit. */
export const mass = (kilograms: number): Words =>
  kilograms < 1000
    ? { value: amount(kilograms), unit: 'kg' }
    : { value: spoken(kilograms / 1000), unit: 'tonnes' };

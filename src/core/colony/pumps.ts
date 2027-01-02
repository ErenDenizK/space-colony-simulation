/** What the water and oxygen plants have to make in a day, what that costs, and when they rest. */

import { clamp } from '../math.ts';
import { nitrogenCapacity, nitrogenInIce, nitrogenWanted } from './air.ts';
import { living, structuresOf } from './colony.ts';
import {
  OXYGEN_KILOWATT_HOURS,
  OXYGEN_PLANT_OUTPUT,
  WATER_PER_OXYGEN,
  WATER_PLANT_OUTPUT,
} from './content.ts';
import {
  OXYGEN_TARGET_DAYS,
  WATER_TARGET_DAYS,
  dailyNeeds,
  type DailyNeeds,
} from './systems/life-support.ts';
import type { ColonyContext } from './types.ts';

/** Days over which the plants make up for what the tanks lack (invented). */
const REFILL_DAYS = 60;
/** With water for so many days, the plants can rest while the lamps are dark (invented). */
const REST_DAYS = 40;

export interface PumpWork {
  /** Water to win in a day, in kilograms, as far as the plants and their crews can. */
  water: number;
  /** Oxygen to make in a day, in kilograms. */
  oxygen: number;
  /** Power for both, and the part of it that goes into digging. */
  kilowatts: number;
  digging: number;
  /** The part of the digging that the town can do without for some weeks, because its tanks are full. */
  canWait: number;
}

/**
 * The work of the plants today: what is used, and a part of what the tanks lack. Poor ground
 * takes more power for each kilogram, because more of it has to be dug and heated.
 */
export function pumpWork(
  context: ColonyContext,
  daily: DailyNeeds = dailyNeeds(context),
): PumpWork {
  const { state, facts } = context;
  const { stocks, site, labor } = state;
  const people = living(state).length;

  let most = 0;
  for (const { condition } of structuresOf(state, 'oxygen-plant'))
    most += OXYGEN_PLANT_OUTPUT * (0.5 + 0.5 * condition);
  const airTarget = daily.oxygen * OXYGEN_TARGET_DAYS + people * 15;
  const oxygen = Math.min(
    daily.oxygen + Math.max(0, airTarget - stocks.oxygen) / REFILL_DAYS,
    most * (0.4 + 0.6 * labor.coverage.engineer),
  );

  let ground = 0;
  for (const { condition } of structuresOf(state, 'water-plant'))
    ground += WATER_PLANT_OUTPUT * (0.5 + 0.5 * condition);
  const reach = (ground * (0.2 + 0.8 * labor.coverage.miner)) / site.waterEffort;
  const used = daily.water + oxygen * WATER_PER_OXYGEN;
  const target = Math.max(daily.water * WATER_TARGET_DAYS, people * 60);
  const water = Math.min(used + Math.max(0, target - stocks.water) / REFILL_DAYS, reach);

  // Where nitrogen lies in the ice, the same plants dig for both.
  const share = facts.breathable ? 0 : nitrogenInIce(facts);
  const ice =
    share > 0
      ? Math.min(Math.min(nitrogenWanted(context), nitrogenCapacity(context)) / share, reach)
      : 0;
  const dug = Math.max(water, ice);
  const digging = (dug * site.waterEffort * facts.waterKilowattHoursPerKilogram) / 24;
  const full = stocks.water > used * REST_DAYS;
  const needed = state.air.filling < 1 ? ice / Math.max(dug, 1e-9) : 0;
  return {
    water,
    oxygen,
    kilowatts: digging + (oxygen * OXYGEN_KILOWATT_HOURS) / 24,
    digging,
    canWait: full ? digging * clamp(1 - needed, 0, 1) : 0,
  };
}

/**
 * What is left in the stores of a colony on any day, in kilograms, and what it has taken out of its
 * ground.
 *
 * Spare parts are on record in kilograms. Food and water are on record as days of use, so what they
 * weighed follows from who was alive on that day and how many greenhouses worked. How much people
 * were rationed is not on record, so in a famine this may say up to 43% too much of nearly nothing.
 */

import {
  FOOD_USE,
  GREENHOUSE_WATER,
  WATER_LOSS,
  WATER_PLANT_OUTPUT,
} from '../../core/colony/content.ts';
import { DAYS_PER_YEAR, type ColonyState } from '../../core/colony/types.ts';
import { clamp, lerp } from '../../core/math.ts';
import { statusAt } from '../windows.ts';

/** What is kept in crates. */
export const STORES = ['food', 'parts', 'water'] as const;
export type Store = (typeof STORES)[number];
export type Kilograms = Record<Store, number>;

/** What one crate holds. A town of 350 people has about as many of them. */
export const CRATE_KILOGRAMS = 1000;
/** Children under this age eat and drink less, as in the simulation. */
const CHILD = { years: 10, share: 0.6 };
/** Water that is won for each kilogram of oxygen that a person breathes is small against this. */
const DRY_YEAR = 1e-6;

interface Known extends Kilograms {
  day: number;
}

const none = (): Kilograms => ({ food: 0, parts: 0, water: 0 });

/** What people and beds need on a day without rations, in kilograms. */
export function needOn(state: ColonyState, day: number): { food: number; water: number } {
  let eaters = 0;
  for (const { bornDay, arrivedDay, end } of state.people) {
    if (arrivedDay > day || (end && end.day <= day)) continue;
    eaters += (day - bornDay) / DAYS_PER_YEAR < CHILD.years ? CHILD.share : 1;
  }
  const beds = state.structures.filter(
    (one) => one.kind === 'greenhouse' && statusAt(one, day) === 'working',
  ).length;
  return { food: eaters * FOOD_USE, water: eaters * WATER_LOSS + beds * GREENHOUSE_WATER };
}

/** The pair of rows around a day, and how far it lies between them. */
function around<T extends { day: number }>(rows: readonly T[], day: number): [T, T, number] {
  const after = rows.findIndex((row) => row.day > day);
  if (after < 0) return [rows.at(-1)!, rows.at(-1)!, 0];
  if (after === 0) return [rows[0]!, rows[0]!, 0];
  const [from, to] = [rows[after - 1]!, rows[after]!];
  return [from, to, clamp((day - from.day) / (to.day - from.day), 0, 1)];
}

export class StoreRecord {
  private readonly state: ColonyState;
  /** What was in store on each day that is on record, with never two for one day. */
  private readonly known: Known[] = [];
  /** Water taken out of the ground by a day, in kilograms. */
  private readonly taken: { day: number; kilograms: number }[] = [];

  constructor(state: ColonyState) {
    this.state = state;
    const { history, stocks, clock, outcome } = state;
    for (const { day, population, foodDays, waterDays, partsKilograms } of history) {
      // Whoever has gone needs nothing any more, so the last sample of a dead town says 0 days.
      if (population === 0) continue;
      const need = needOn(state, day);
      this.note({
        day,
        food: foodDays * need.food,
        water: waterDays * need.water,
        parts: partsKilograms,
      });
    }
    // The stores of today are on record as they are, and nobody has touched them since the end.
    const { food, water, parts } = stocks;
    this.note({ day: outcome?.day ?? clock.day, food, water, parts });
    this.countWater();
  }

  private note(row: Known): void {
    const last = this.known.at(-1);
    if (last && last.day >= row.day) this.known.pop();
    this.known.push(row);
  }

  /**
   * Adds up what was used and what was laid up. Each time a field ran out, the log says how much had
   * been taken by then, and today it is known exactly, so the sum is fitted between these points.
   */
  private countWater(): void {
    const { state, known, taken } = this;
    let sum = 0;
    known.forEach((row, i) => {
      const before = known[i - 1];
      if (before) {
        const days = row.day - before.day;
        const used = (needOn(state, before.day).water + needOn(state, row.day).water) / 2;
        sum += Math.max(used * days + row.water - before.water, DRY_YEAR);
      }
      taken.push({ day: row.day, kilograms: sum });
    });
    const fixed = state.log.flatMap(({ kind, day, causes }) => {
      const [cause] = causes;
      const fact = cause && 'fact' in cause ? cause.fact : '';
      const [tonnes] = /^\d+(?= tonnes have been taken)/.exec(fact) ?? [];
      return kind === 'deposit' && tonnes ? [{ day, kilograms: Number(tonnes) * 1000 }] : [];
    });
    fixed.push({ day: known.at(-1)!.day, kilograms: state.site.waterTaken });
    let from = { day: -Infinity, kilograms: 0, sum: 0 };
    const rough = taken.map((row) => ({ ...row }));
    const roughAt = (day: number): number => {
      const [a, b, share] = around(rough, day);
      return lerp(a.kilograms, b.kilograms, share);
    };
    for (const { day, kilograms } of fixed) {
      if (day <= from.day) continue;
      const until = roughAt(day);
      const scale = (kilograms - from.kilograms) / Math.max(until - from.sum, DRY_YEAR);
      taken.forEach((row, i) => {
        if (row.day > from.day && row.day <= day)
          row.kilograms = from.kilograms + (rough[i]!.kilograms - from.sum) * scale;
      });
      from = { day, kilograms, sum: until };
    }
  }

  /** What is in store on a day. */
  at(day: number): Kilograms {
    const [from, to, share] = around(this.known, day);
    const all = none();
    for (const store of STORES) all[store] = Math.max(0, lerp(from[store], to[store], share));
    return all;
  }

  /** The most of each that the town has ever had by a day. */
  most(day = Infinity): Kilograms {
    const all = this.at(day);
    for (const row of this.known) {
      if (row.day > day) break;
      for (const store of STORES) all[store] = Math.max(all[store], row[store]);
    }
    return all;
  }

  waterTaken(day: number): number {
    const [from, to, share] = around(this.taken, day);
    return lerp(from.kilograms, to.kilograms, share);
  }

  /** Which share of that water each water plant has won, by the number of its structure. */
  plants(day: number): Map<number, number> {
    const worked = new Map<number, number>();
    let all = 0;
    for (const one of this.state.structures) {
      if (one.kind !== 'water-plant' || one.builtDay >= day) continue;
      let since = Math.max(one.builtDay, 0);
      let isWorking = true;
      let days = 0;
      for (const change of [...one.timeline, { day, status: 'broken' as const }]) {
        const until = Math.min(change.day, day);
        if (isWorking) days += Math.max(0, until - since);
        since = Math.max(since, until);
        isWorking = change.status === 'working';
      }
      worked.set(one.id, days * WATER_PLANT_OUTPUT);
      all += days * WATER_PLANT_OUTPUT;
    }
    for (const [id, output] of worked) worked.set(id, output / Math.max(all, 1));
    return worked;
  }
}

/** Crates that hold so much. A rest that would fill less than half of one is not shown. */
export const cratesFor = (kilograms: number): number => Math.round(kilograms / CRATE_KILOGRAMS);

/** Weight of a cubic meter of clean ice, and the water in one of dry ground, in kilograms. */
const ICE_DENSITY = 917;
const DAMP = 27;
/**
 * Radius of the half ball that a plant has dug for so much water, in meters. Its volume is that of
 * the ground, dirt and all. That it is a half ball is a choice of display.
 */
export function hollowRadius(kilograms: number, iceShare: number): number {
  const volume = kilograms / Math.max(ICE_DENSITY * iceShare, DAMP);
  return Math.cbrt((3 * volume) / (2 * Math.PI));
}

/** How bright the ice in the ground shows, from 0 to 1. Cheap water is bright. */
export const iceLight = (kilowattHoursPerKilogram: number): number =>
  1 / (1 + kilowattHoursPerKilogram / 1.5);

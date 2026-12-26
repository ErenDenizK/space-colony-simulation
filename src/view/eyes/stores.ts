/**
 * What is left in the stores of a colony on any day, in kilograms, and what it has taken out of its
 * ground.
 *
 * There is a sample every 100 days. Spare parts are on record in kilograms. Food and water are on
 * record as days of use, so what they weighed follows from who was alive on that day, how many
 * greenhouses worked, and how much people were rationed. That last number is not on record, but the
 * rule by which the council sets it is known, so it is worked out again.
 *
 * Between two samples, the log says on which day a ship has landed, a fire has burned the stores, or
 * a building was begun. There the stores jump, and only the rest is spread over the days.
 */

import { pluralOf } from '../../core/colony/colony.ts';
import {
  FOOD_USE,
  GREENHOUSE_WATER,
  STRUCTURE_TYPES,
  WATER_LOSS,
  WATER_PLANT_OUTPUT,
} from '../../core/colony/content.ts';
import {
  DAYS_PER_YEAR,
  STEP_DAYS,
  type ColonyEvent,
  type ColonyState,
} from '../../core/colony/types.ts';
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

/** Share of their need that people go without when they are rationed as strictly as they can be. */
const STRICTEST = 0.3;
/** Rations as the council sets them: from which day of use on, how strict at least, how fast eased. */
const RATIONS = { days: 90, perCaution: 120, least: 0.25, easedPerStep: 0.04 };

/** What people and beds need on a day, in kilograms. `rationing` goes from 0 to 1. */
export function needOn(
  state: ColonyState,
  day: number,
  rationing = 0,
): { food: number; water: number } {
  let eaters = 0;
  for (const { bornDay, arrivedDay, end } of state.people) {
    if (arrivedDay > day || (end && end.day <= day)) continue;
    eaters += (day - bornDay) / DAYS_PER_YEAR < CHILD.years ? CHILD.share : 1;
  }
  eaters *= 1 - STRICTEST * rationing;
  const beds = state.structures.filter(
    (one) => one.kind === 'greenhouse' && statusAt(one, day) === 'working',
  ).length;
  return { food: eaters * FOOD_USE, water: eaters * WATER_LOSS + beds * GREENHOUSE_WATER };
}

/**
 * How strictly people were rationed on the day of each sample. The log says when it began. While the
 * stores fall, the council follows how long they last, and once they grow, it lets go step by step.
 */
export function rationingOf({ history, log }: ColonyState): number[] {
  const begins = log
    .filter(({ kind, text }) => kind === 'decision' && text.startsWith('The council rations food'))
    .map(({ day }) => day);
  let strict = 0;
  return history.map(({ day, foodDays, caution }, i) => {
    const before = history[i - 1];
    const days = day - (before?.day ?? 0);
    const begun = begins.some((one) => one > day - days && one <= day);
    if (strict === 0 && !begun) return 0;
    const limit = RATIONS.days + RATIONS.perCaution * caution;
    const isFalling = begun || foodDays <= (before?.foodDays ?? Infinity);
    // On the first day, a smaller need makes the same store last a little longer than the limit.
    const isHungry = begun || (isFalling && foodDays < limit * 1.05);
    const wanted = isHungry ? clamp(1 - foodDays / limit, RATIONS.least, 1) : 0;
    strict = Math.max(wanted, strict - (RATIONS.easedPerStep * days) / STEP_DAYS, 0);
    return strict;
  });
}

/** Something that has changed a store in one day. Kilograms that nobody has noted are null. */
interface Jump {
  day: number;
  store: Store;
  kilograms: number | null;
}

const LABELS = Object.values(STRUCTURE_TYPES).flatMap(({ label, parts }) => [
  { word: ` ${label.toLowerCase()}.`, parts },
  { word: ` ${pluralOf(label)}.`, parts },
]);

/** What the log says about a day on which much came into the stores, or went out of them. */
function jumpsOf({ day, kind, text }: ColonyEvent): Jump[] {
  if (kind === 'ship-arrived')
    return [
      ...(/\bfood\b/.test(text) ? [{ day, store: 'food' as const, kilograms: null }] : []),
      ...(/\bspare/.test(text) ? [{ day, store: 'parts' as const, kilograms: null }] : []),
    ];
  // A colony that gives up part of the town keeps what it can use of it.
  if (text.endsWith('keeps their parts.')) return [{ day, store: 'parts', kilograms: null }];
  // Parts for a building leave the store on the day on which the council decides to build it.
  const [, count] = /^The council decides to build (?:(\d+) |an?|the )/.exec(text) ?? [];
  const built = kind === 'decision' && LABELS.find(({ word }) => text.endsWith(word));
  if (!built || !text.startsWith('The council decides to build')) return [];
  return [{ day, store: 'parts', kilograms: -built.parts * Number(count ?? 1) }];
}

/** The pair of rows around a day, and how far it lies between them. */
function around<T extends { day: number }>(rows: readonly T[], day: number): [T, T, number] {
  const after = rows.findIndex((row) => row.day > day);
  if (after < 0) return [rows.at(-1)!, rows.at(-1)!, 0];
  if (after === 0) return [rows[0]!, rows[0]!, 0];
  const [from, to] = [rows[after - 1]!, rows[after]!];
  return [from, to, clamp((day - from.day) / (to.day - from.day), 0, 1)];
}

/** What lay in one store on a day. */
interface Level {
  day: number;
  kilograms: number;
}

/**
 * The days after one known level up to the next. What jumps between them do not explain is spread
 * evenly. Jumps of unknown size share what an ordinary day, `daily`, does not explain either.
 */
function between(from: Level, to: Level, jumps: readonly Jump[], daily: number): Level[] {
  const days = to.day - from.day;
  if (days <= 0) return [to];
  const all = to.kilograms - from.kilograms;
  const noted = jumps.reduce((sum, { kilograms }) => sum + (kilograms ?? 0), 0);
  const unknown = jumps.filter(({ kilograms }) => kilograms === null).length;
  const brought = unknown > 0 ? Math.max(0, all - noted - daily * days) / unknown : 0;
  const perDay = (all - noted - brought * unknown) / days;
  const rows: Level[] = [];
  let now = from;
  for (const { day, kilograms } of [...jumps].sort((a, b) => a.day - b.day)) {
    const before = Math.max(0, now.kilograms + perDay * (day - now.day));
    now = { day, kilograms: Math.max(0, before + (kilograms ?? brought)) };
    rows.push({ day, kilograms: before }, now);
  }
  return [...rows, to];
}

export class StoreRecord {
  private readonly state: ColonyState;
  /** What was in store on each day that is on record, with never two for one day. */
  private readonly known: Known[] = [];
  /** The same for each store, with the days on which it jumped, once before and once after. */
  private readonly told: Record<Store, Level[]>;
  /** Water taken out of the ground by a day, in kilograms. */
  private readonly taken: { day: number; kilograms: number }[] = [];
  /** How strictly people were rationed on each of those days. */
  private readonly rations: number[] = [];

  constructor(state: ColonyState) {
    this.state = state;
    const { history, stocks, clock, outcome, flows } = state;
    const first = flows['first cargo'];
    if (first) this.note({ day: 0, food: first.food, water: first.water, parts: first.parts }, 0);
    const rationing = rationingOf(state);
    history.forEach(({ day, population, foodDays, waterDays, partsKilograms }, i) => {
      // Whoever has gone needs nothing any more, so the last sample of a dead town says 0 days.
      if (population === 0) return;
      const need = needOn(state, day, rationing[i]);
      this.note(
        {
          day,
          food: foodDays * need.food,
          water: waterDays * need.water,
          parts: partsKilograms,
        },
        rationing[i]!,
      );
    });
    // The stores of today are on record as they are, and nobody has touched them since the end.
    const { food, water, parts } = stocks;
    this.note({ day: outcome?.day ?? clock.day, food, water, parts }, 0);
    this.told = this.tellBetween();
    this.countWater();
  }

  private note(row: Known, rationing: number): void {
    const last = this.known.at(-1);
    if (last && last.day >= row.day) {
      this.known.pop();
      this.rations.pop();
    }
    this.known.push(row);
    this.rations.push(rationing);
  }

  /** Puts what the log knows between the days of the samples. */
  private tellBetween(): Record<Store, Level[]> {
    const { known } = this;
    const jumps = this.state.log.flatMap(jumpsOf);
    const fires = this.state.log
      .filter(({ kind, text }) => kind === 'intervention' && text.startsWith('A fire burns the st'))
      .map(({ day }) => day);
    const levels = (store: Store): Level[] => {
      const rows: Level[] = [{ day: known[0]!.day, kilograms: known[0]![store] }];
      /** What goes in or out on an ordinary day. */
      let daily = 0;
      known.slice(1).forEach((to, i) => {
        const from = known[i]!;
        const inside = (day: number): boolean => day > from.day && day <= to.day;
        const own = jumps.filter((one) => one.store === store && inside(one.day));
        const fire = store === 'parts' ? fires.find(inside) : undefined;
        if (fire !== undefined) {
          const early = own.filter(({ day }) => day < fire);
          const left = early.reduce((sum, { kilograms }) => sum + (kilograms ?? 0), from.parts);
          const ashes = Math.max(0, left + daily * (fire - from.day));
          rows.push(
            ...between(
              { day: from.day, kilograms: from.parts },
              { day: fire, kilograms: ashes },
              early,
              daily,
            ),
            { day: fire, kilograms: 0 },
          );
          const late = own.filter(({ day }) => day >= fire);
          rows.push(...between(rows.at(-1)!, { day: to.day, kilograms: to[store] }, late, 0));
          return;
        }
        const [a, b] = [from, to].map((row) => ({ day: row.day, kilograms: row[store] })) as [
          Level,
          Level,
        ];
        rows.push(...between(a, b, own, daily));
        if (own.every(({ kilograms }) => kilograms !== null)) {
          const known = own.reduce((sum, one) => sum + one.kilograms!, 0);
          daily = Math.min(0, (b.kilograms - a.kilograms - known) / (b.day - a.day));
        }
      });
      return rows;
    };
    return { food: levels('food'), parts: levels('parts'), water: levels('water') };
  }

  /**
   * Adds up what was used and what was laid up. Each time a field ran out, the log says how much had
   * been taken by then, and today it is known exactly, so the sum is fitted between these points.
   */
  private countWater(): void {
    const { state, known, taken, rations } = this;
    let sum = 0;
    known.forEach((row, i) => {
      const before = known[i - 1];
      if (before) {
        const days = row.day - before.day;
        const used =
          (needOn(state, before.day, rations[i - 1]).water +
            needOn(state, row.day, rations[i]).water) /
          2;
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
    const all = none();
    for (const store of STORES) {
      const [from, to, share] = around(this.told[store], day);
      all[store] = Math.max(0, lerp(from.kilograms, to.kilograms, share));
    }
    return all;
  }

  /** The most of each that the town has ever had by a day. */
  most(day = Infinity): Kilograms {
    const all = this.at(day);
    for (const store of STORES)
      for (const row of this.told[store]) {
        if (row.day > day) break;
        all[store] = Math.max(all[store], row.kilograms);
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

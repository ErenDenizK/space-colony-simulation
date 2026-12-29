/**
 * How long nobody has cared for each structure.
 *
 * Everything here depends only on the finished run and the day, so the picture
 * is the same whether a visitor plays forward, plays back, or jumps.
 */

import { clamp, smoothstep } from '../core/math.ts';
import { isRobotsFoundry, ROBOT_DAYS } from '../core/colony/founding.ts';
import { DAYS_PER_YEAR, type ColonyState, type Structure } from '../core/colony/types.ts';

/** Years without care after which a structure looks half neglected. */
const HALF_YEARS = 6;
/** Bends the curve so that 25 years give 0.9, while the first months hardly show. */
const BEND = 1.54;
/** Time in which people clean up most of what gathered before they came back. */
const CLEANING_DAYS = 60;
/** Days in which a ruined structure gives way in the picture. */
const COLLAPSE_DAYS = 240;

/** Steps between 0 and 1 for neglect and for wreckage. More steps rebuild the settlement more often. */
export const NEGLECT_STEPS = 40;
export const WRECK_STEPS = 20;
/** Steps between 0 and 1 for each of the two values of a bed. */
export const BED_STEPS = 7;
/** What one step of straw adds to the packed number. Wreckage and neglect stay below it. */
export const BED_UNIT = 64;

/**
 * A foundry that casts by day and by night stands in the dust that it makes, and robots do not sweep.
 * Each day of that counts for so many days on which nobody comes (invented).
 */
const DUSTY = 3;

/** State of one structure's surface. Both values run from 0 to 1. */
export interface Neglect {
  /** Grows with the years since anyone cared for it. */
  neglect: number;
  /** 0 is whole, 1 is a wreck, or a bare floor where people took it apart. */
  wreck: number;
}

/** How the plants in a greenhouse look. Both values run from 0 to 1. */
export interface Beds {
  /** Share of the way from green to straw. */
  straw: number;
  /** Share of the plants that are cut and not grown back yet. */
  bare: number;
}

/** Neglect after some years without care: 0.5 after 6 years and 0.9 after 25. */
export function neglectAfter(years: number): number {
  if (years <= 0) return 0;
  const aged = Math.pow(years / HALF_YEARS, BEND);
  return aged / (1 + aged);
}

/** Years without care that lead to some neglect. The inverse of `neglectAfter`. */
export function yearsOf(neglect: number): number {
  return neglect <= 0 ? 0 : HALF_YEARS * Math.pow(neglect / Math.max(1 - neglect, 1e-9), 1 / BEND);
}

/**
 * Packs everything into the one number that each instance carries, also how white its walls are
 * with frost. The shader reads it back: `steps = floor(x / BED_UNIT)` holds straw, bare, and frost
 * as three digits to the base `BED_STEPS + 1`, and of the rest `wreck = floor(x / 2) / WRECK_STEPS`, and
 * `neglect = mod(x, 2)`.
 */
export function packNeglect({ neglect, wreck }: Neglect, beds?: Beds | null, hoar = 0): number {
  const fine = Math.round(clamp(neglect, 0, 1) * NEGLECT_STEPS) / NEGLECT_STEPS;
  const worn = 2 * Math.round(clamp(wreck, 0, 1) * WRECK_STEPS) + fine;
  if (!beds && hoar <= 0) return worn;
  const steps = (value = 0): number => Math.round(clamp(value, 0, 1) * BED_STEPS);
  const base = BED_STEPS + 1;
  return BED_UNIT * (steps(beds?.straw) + base * (steps(beds?.bare) + base * steps(hoar))) + worn;
}

/**
 * The same for a raft. It has no plants and no frost, so the places of those hold how old it is and
 * how much of it was mended, both from 0 to 1.
 */
export function packAge(worn: Neglect, age: number, mended: number): number {
  const base = BED_STEPS + 1;
  const steps = Math.round(clamp(age, 0, 1) * (base * base - 1));
  const straw = Math.floor(steps / base) / BED_STEPS;
  return packNeglect(worn, { straw, bare: mended }, (steps % base) / BED_STEPS);
}

/** The wreckage in a packed number, from 0 to 1. */
export function wreckIn(packed: number): number {
  return Math.floor((packed % BED_UNIT) / 2) / WRECK_STEPS;
}

/** Whether some of the plants in a packed state are cut. */
export function isCut(packed: number): boolean {
  return Math.floor(packed / BED_UNIT / (BED_STEPS + 1) + 1e-4) % (BED_STEPS + 1) > 0;
}

/** From `day` on, somebody cares for the structure or nobody does. */
interface Turn {
  day: number;
  cared: boolean;
  /** Days of neglect that had gathered by then. */
  gathered: number;
}

interface Span {
  from: number;
  to: number;
}

/** Days on which at least one person lived in each house, in order and without overlaps. */
function livedIn(state: ColonyState): Map<number, Span[]> {
  const spans = new Map<number, Span[]>();
  for (const person of state.people) {
    person.homes.forEach((home, i) => {
      if (home.house === null) return;
      const to = Math.min(person.end?.day ?? Infinity, person.homes[i + 1]?.day ?? Infinity);
      if (to <= home.day) return;
      const list = spans.get(home.house) ?? [];
      list.push({ from: home.day, to });
      spans.set(home.house, list);
    });
  }
  for (const [house, list] of spans) {
    list.sort((a, b) => a.from - b.from);
    const joined: Span[] = [];
    for (const span of list) {
      const last = joined.at(-1);
      if (last && span.from <= last.to) last.to = Math.max(last.to, span.to);
      else joined.push({ ...span });
    }
    spans.set(house, joined);
  }
  return spans;
}

function gatheredAt(turn: Turn, day: number): number {
  const passed = day - turn.day;
  return turn.cared ? turn.gathered * Math.exp(-passed / CLEANING_DAYS) : turn.gathered + passed;
}

/**
 * How much of a wreck is still there, from 1 down to 0. Where there is no ore, people carry it
 * away over its last year, and on `clearedDay` nothing is left. What was cut loose is cleared on
 * the day of its end, and falls in its own way.
 */
export function leftOfWreck(
  { clearedDay, timeline }: Pick<Structure, 'clearedDay' | 'timeline'>,
  day: number,
): number {
  if (clearedDay === null) return 1;
  const from = Math.max(clearedDay - DAYS_PER_YEAR, timeline.at(-1)!.day);
  return from < clearedDay ? smoothstep(clearedDay, from, day) : 1;
}

/** Answers for one run how neglected each structure looks on any day. */
export class NeglectRecord {
  /** Day on which the last person was gone, or infinity while people live here. */
  readonly endedDay: number;
  private readonly turns = new Map<number, Turn[]>();
  private readonly ruined = new Map<number, number>();
  private readonly homes: Map<number, Span[]>;

  constructor(state: ColonyState) {
    this.endedDay = state.outcome && state.outcome.kind !== 'alive' ? state.outcome.day : Infinity;
    this.homes = livedIn(state);
    for (const structure of state.structures) {
      const before = isRobotsFoundry(state, structure) ? DUSTY * ROBOT_DAYS : 0;
      this.turns.set(structure.id, this.turnsOf(structure, before));
      const ruin = structure.timeline.find((change) => change.status === 'ruined');
      // A reactor without fuel stands as it stood. It only gathers dust.
      if (ruin && ruin.ending !== 'spent') this.ruined.set(structure.id, ruin.day);
    }
  }

  /** `before` counts the days of neglect that had gathered when anybody first saw it. */
  private turnsOf(structure: Structure, before: number): Turn[] {
    const homes = structure.kind === 'house' ? (this.homes.get(structure.id) ?? []) : null;
    const days = [
      structure.builtDay,
      this.endedDay,
      ...structure.timeline.map((change) => change.day),
      ...(homes ?? []).flatMap((span) => [span.from, span.to]),
    ].filter((day) => day >= structure.builtDay && day < Infinity);
    const turns: Turn[] = [];
    for (const day of [...new Set(days)].sort((a, b) => a - b)) {
      const status = structure.timeline.filter((change) => change.day <= day).at(-1)?.status;
      const cared =
        day < this.endedDay &&
        (status ?? 'working') === 'working' &&
        (homes === null || homes.some((span) => span.from <= day && day < span.to));
      const last = turns.at(-1);
      if (last?.cared === cared) continue;
      turns.push({ day, cared, gathered: last ? gatheredAt(last, day) : before });
    }
    return turns;
  }

  /** Looks up a structure by its id. Null stands for what the colony cares for as a whole. */
  at(structure: number | null, day: number): Neglect {
    if (structure === null)
      return { neglect: neglectAfter((day - this.endedDay) / DAYS_PER_YEAR), wreck: 0 };
    let turn: Turn | undefined;
    for (const next of this.turns.get(structure) ?? []) {
      if (next.day > day) break;
      turn = next;
    }
    const gathered = turn ? gatheredAt(turn, day) : 0;
    const ruinedDay = this.ruined.get(structure) ?? Infinity;
    return {
      neglect: neglectAfter(gathered / DAYS_PER_YEAR),
      wreck: ruinedDay < day ? smoothstep(0, COLLAPSE_DAYS, day - ruinedDay) : 0,
    };
  }

  /** Days on which at least one person lived in a house, in order and without overlaps. */
  livedIn(house: number): readonly { from: number; to: number }[] {
    return this.homes.get(house) ?? [];
  }

  /** Day on which the last resident of a house was gone, or null if nobody lived there before `day`. */
  lastResidentDay(house: number, day: number): number | null {
    const before = (this.homes.get(house) ?? []).filter((span) => span.from <= day);
    const last = before.at(-1);
    return last ? Math.min(last.to, day) : null;
  }
}

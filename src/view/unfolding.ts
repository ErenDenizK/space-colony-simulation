/**
 * Lets what happens to a colony take time in the picture, while years pass in seconds.
 *
 * Two things together keep everything whole. While years fly, whatever comes later begins so many
 * days earlier that it still has some seconds, and is done on its day. And no value changes faster
 * than somebody can follow, however the speed of the years changes on the way.
 */

import { STEP_DAYS } from '../core/colony/types.ts';
import { clamp, smoothstep } from '../core/math.ts';
import type { ObjectKind } from './objects/catalog.ts';

/** Seconds of the visitor that a building takes to rise, or a ship to come down. */
export const BUILDING_SECONDS = 2.6;
/** Seconds that a hall of cloth takes to come over a site, stand there, and go again. */
export const COVERED_SECONDS = 6.5;
/** Seconds for what one person sets up: a stone, a battery, a lamp on a pole. */
const SMALL_SECONDS = 1.2;
/** Seconds in which a lamp comes on or goes off. */
export const LAMP_SECONDS = 0.35;
/** Seconds in which a wreck gives way, or people carry it off. */
export const FALLING_SECONDS = 2;
/** Seconds in which the shelves could go from full to empty, and half of those that they stand for. */
export const STORES_SECONDS = 12;
export const STORES_SPAN = 2;
/** Seconds in which the heap of soil would grow by the size that it is designed in. */
export const HEAP_SECONDS = 60;
/** What one person sets up, or a few carry there. Everything else is built. */
const SMALL = new Set<ObjectKind>([
  ...(['stone', 'name-plate', 'boulder', 'mast', 'battery-bank', 'deck-lamp'] as const),
]);
/** What a hall of cloth stands over while people build it. See `sites.ts`. */
const COVERED = new Set<ObjectKind>([
  ...(['house', 'grown', 'greenhouse', 'reactor', 'water-plant', 'oxygen-plant'] as const),
  ...(['foundry', 'workshop', 'electronics-works', 'clinic', 'school'] as const),
]);
export const isCovered = (kind: ObjectKind): boolean => COVERED.has(kind);
/** What is light or slim, and goes up from its feet with all of its parts. */
const OPENS = new Set<ObjectKind>([
  ...SMALL,
  ...(['solar-field', 'heat-well', 'high-kite', 'stores-rack'] as const),
]);
/** So much of the work is over when a tall thing lies on the ground, ready to be raised. */
const LIES_READY = 0.3;

/**
 * How a thing looks with a share of the work done: how tall it is, how much of its walls stands, and
 * how far it leans, in radians.
 */
export function standing(
  kind: ObjectKind,
  share: number,
): { tall: number; built: number; lean: number } {
  // `Town` draws a hall out by itself.
  if (kind === 'site-tent') return { tall: 1, built: 1, lean: 0 };
  if (OPENS.has(kind)) return { tall: share, built: 1, lean: 0 };
  if (kind !== 'wind-turbine') return { tall: 1, built: share, lean: 0 };
  // People put it together on the ground, and then pull it up around its foot.
  return {
    tall: Math.min(1, share / LIES_READY),
    built: 1,
    lean: (Math.PI / 2) * smoothstep(1, LIES_READY, share),
  };
}

/** So few seconds that the next picture shows all of it. */
export const AT_ONCE = 1e-6;
/** Seconds of the visitor that a thing takes to rise. */
export const secondsFor = (kind: ObjectKind): number =>
  isCovered(kind) ? COVERED_SECONDS : SMALL.has(kind) ? SMALL_SECONDS : BUILDING_SECONDS;
/** While the years stand still, what changes is drawn again so soon, in seconds. */
const FIRST_STEP = 0.1;
/**
 * While the years stand still, the picture goes on as long as the day is as close as this to the
 * last one. A colony that lives by the calendar may tell of one step before or after its clock.
 */
const SAME_TIME_DAYS = STEP_DAYS;
/** After a longer pause, the years have stood still, in seconds. */
const PAUSE_SECONDS = 1;
/** Time over which the speed of the years is averaged, in seconds. */
const PACE_SECONDS = 0.35;
/** So much faster than on average `smoothstep` rises in its middle. */
const STEEPEST = 1.5;

/** How fast the days pass for whoever looks. */
export class Pace {
  /** Days that pass in a second of the visitor. */
  private speed = 0;
  private day: number | null = null;
  private passed = 0;

  /**
   * Goes on to a day. `passed` counts the seconds for which somebody has been looking. Returns the
   * seconds since the last moment, or null if the picture is a new one: the first, or after a jump.
   */
  moveTo(day: number, passed: number, isPlaying: boolean): number | null {
    const { day: before } = this;
    const waited = passed - this.passed;
    // Minutes may pass without a moment while nothing changes. What changes next begins only now.
    const seconds = isPlaying && waited <= PAUSE_SECONDS ? waited : Math.min(waited, FIRST_STEP);
    this.day = day;
    this.passed = passed;
    const isNew =
      before === null ||
      waited < 0 ||
      (isPlaying ? day < before : Math.abs(day - before) > SAME_TIME_DAYS);
    if (isNew) {
      this.speed = 0;
      return null;
    }
    const now = isPlaying && seconds > 0 ? (day - before) / seconds : isPlaying ? this.speed : 0;
    this.speed += (now - this.speed) * (1 - Math.exp(-seconds / PACE_SECONDS));
    return seconds;
  }

  /** Days that pass in so many seconds, and never fewer than `least`. */
  days(seconds: number, least: number): number {
    return Math.max(least, this.speed * seconds);
  }
}

/** What only wavers around a value has not changed for whoever looks. */
export class Steady {
  private value: number | null = null;

  /** Keeps what it said last until the truth is more than `margin` away. */
  near(truth: number, margin: number): number {
    if (this.value === null || Math.abs(truth - this.value) > margin) this.value = truth;
    return this.value;
  }
}

/** The only name of something that there is once. */
export const ONLY: readonly string[] = ['it'];

/**
 * Shares that follow what they should be, each no faster than somebody can see.
 *
 * Every share belongs to a name. A town that grows hands over a new list of names, and then each
 * share goes on from where it was, and what was not there before begins at 0.
 */
export class Following {
  /** Whether everything is where it should be. */
  isSettled = true;
  private names: readonly string[] = [];
  private values = new Float64Array(0);

  at(row: number): number {
    return this.values[row] ?? 1;
  }

  /**
   * Goes toward `wanted` for some seconds, or there at once with null. A name may have several
   * shares, one after the other. `secondsOf` tells how long the whole way takes from 0 to 1. What
   * only `holds` waits where it is, instead of going back.
   */
  follow(
    names: readonly string[],
    wanted: ArrayLike<number>,
    seconds: number | null,
    secondsOf: (row: number) => number,
    holds: (row: number) => boolean = () => false,
  ): Float64Array {
    this.isSettled = true;
    if (seconds === null || this.names.length === 0) {
      this.names = names;
      this.values = Float64Array.from(wanted);
      return this.values;
    }
    if (names !== this.names) this.rename(names, wanted.length / names.length);
    for (let row = 0; row < wanted.length; row += 1) {
      const now = this.values[row]!;
      const way = wanted[row]! - now;
      if (way === 0 || (way < 0 && holds(row))) continue;
      const most = (STEEPEST * seconds) / secondsOf(row);
      this.values[row] = now + clamp(way, -most, most);
      if (Math.abs(way) > most) this.isSettled = false;
    }
    return this.values;
  }

  private rename(names: readonly string[], shares: number): void {
    const { names: before, values } = this;
    const rows = new Map(before.map((name, row) => [name, row]));
    this.names = names;
    this.values = new Float64Array(names.length * shares);
    names.forEach((name, row) => {
      const old = rows.get(name);
      if (old === undefined) return;
      this.values.set(values.subarray(old * shares, (old + 1) * shares), row * shares);
    });
  }
}

/** Lets what comes while somebody looks take its time, although its day is over already. */
export class Arrivals {
  /** Seconds that had passed when something came, by its name. */
  private readonly since = new Map<string, number>();

  /** Notes that something begins to come now. */
  begin(name: string, passed: number): void {
    this.since.set(name, passed);
  }

  /** How much of a thing may stand by now if it takes some seconds to come, from 0 to 1. */
  share(name: string, passed: number, seconds: number): number {
    const since = this.since.get(name);
    if (since === undefined) return 1;
    const share = passed < since ? 1 : smoothstep(0, seconds, passed - since);
    if (share >= 1) this.since.delete(name);
    return share;
  }

  /** Everything is there. */
  end(): void {
    this.since.clear();
  }

  get isSettled(): boolean {
    return this.since.size === 0;
  }
}

/** How much of something stands that is done on `doneDay` and takes some days. */
export function risenBy(doneDay: number, day: number, days: number): number {
  return smoothstep(doneDay - days, doneDay, day);
}

/** How much of something is left that has to be gone on `goneDay`, when that takes some days. */
export function leftBefore(goneDay: number, day: number, days: number): number {
  return 1 - smoothstep(goneDay - days, goneDay, day);
}

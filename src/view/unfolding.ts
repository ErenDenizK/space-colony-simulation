/**
 * Lets what happens to a colony take time in the picture, while years pass in seconds.
 *
 * Two things together keep everything whole. While years fly, whatever comes later begins so many
 * days earlier that it still has some seconds, and is done on its day. And no value changes faster
 * than somebody can follow, however the speed of the years changes on the way.
 */

import { clamp, smoothstep } from '../core/math.ts';
import type { ObjectKind } from './objects/catalog.ts';

/** Seconds of the visitor that a building takes to rise, or a ship to come down. */
export const BUILDING_SECONDS = 2.6;
/** Seconds in which a scaffold goes up around a site, is covered with cloth, and goes again. */
export const COVERED_SECONDS = 10.4;
/** Poles around what is higher than this are longer, so all of it takes longer. In meters. */
const COVERED_METERS = 6;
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
/** What people build behind cloth. See `sites.ts`. */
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
/** Seconds of the visitor that a thing of some height takes to rise. */
export function secondsFor(kind: ObjectKind, heightMeters = 0): number {
  if (isCovered(kind)) return COVERED_SECONDS * Math.max(1, heightMeters / COVERED_METERS);
  return SMALL.has(kind) ? SMALL_SECONDS : BUILDING_SECONDS;
}
/** The seconds to give to `Following`, so that a thing never rises faster than it should. */
export const paceOf = (kind: ObjectKind, heightMeters: number): number =>
  secondsFor(kind, heightMeters) * (isCovered(kind) ? STEEPEST / COVERED_STEEPEST : 1);
/** After a longer pause, nobody remembers what the picture looked like. */
const FORGOTTEN_SECONDS = 1;
/** Time over which the speed of the years is averaged, in seconds. */
const PACE_SECONDS = 0.35;
/** So much faster than on average `smoothstep` rises in its middle. */
const STEEPEST = 1.5;
/** The same for work behind cloth. Each part of a scaffold sets out softly, so the whole goes evenly. */
const COVERED_STEEPEST = 1.15;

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
    const seconds = passed - this.passed;
    this.day = day;
    this.passed = passed;
    const isNew =
      before === null ||
      seconds < 0 ||
      seconds > FORGOTTEN_SECONDS ||
      (isPlaying ? day < before : Math.abs(day - before) > 1);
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

/** Shares that follow what they should be, each no faster than somebody can see. */
export class Following {
  /** Whether everything is where it should be. */
  isSettled = true;
  private values = new Float64Array(0);

  at(row: number): number {
    return this.values[row] ?? 1;
  }

  /**
   * Goes toward `wanted` for some seconds, or there at once with null. `secondsOf` tells how long
   * the whole way takes from 0 to 1. What only `holds` waits where it is, instead of going back.
   */
  follow(
    wanted: ArrayLike<number>,
    seconds: number | null,
    secondsOf: (row: number) => number,
    holds: (row: number) => boolean = () => false,
  ): Float64Array {
    this.isSettled = true;
    if (seconds === null || wanted.length !== this.values.length) {
      this.values = Float64Array.from(wanted);
      return this.values;
    }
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
}

/** How much of something stands that is done on `doneDay` and takes some days. */
export function risenBy(doneDay: number, day: number, days: number): number {
  return smoothstep(doneDay - days, doneDay, day);
}

/** The same for work behind cloth, which goes on evenly. */
export function coveredBy(doneDay: number, day: number, days: number): number {
  return clamp(1 + (day - doneDay) / days, 0, 1);
}

/** How much of something is left that has to be gone on `goneDay`, when that takes some days. */
export function leftBefore(goneDay: number, day: number, days: number): number {
  return 1 - smoothstep(goneDay - days, goneDay, day);
}

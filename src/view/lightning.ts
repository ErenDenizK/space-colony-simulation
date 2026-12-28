/**
 * Where lightning lights the picture at a moment. `core/planet/lightning.ts` says when a cloud flashes.
 * Here, each flash gets a place: in the band of rain over the town, or in one of the lows that wind over
 * the planet. The eye in the street and the one in space ask the same list, so both see the same storm.
 */

import { clamp, lerp, smoothstep, TAU } from '../core/math.ts';
import {
  brightnessAt,
  FLASH_SLOT,
  flashIn,
  lightningOf,
  stillGlow,
  stormyAt,
  strikeOf,
  wanderedAt,
  type Flash,
  type Lightning,
} from '../core/planet/lightning.ts';
import type { PlanetFacts } from '../core/planet/physics.ts';
import type { Liquid } from '../core/planet/showers.ts';
import { lowsOn, type Course } from '../core/planet/weather-course.ts';
import { passedOver, turnedBy, type Front } from '../core/planet/weather-systems.ts';
import type { Shower } from './rain.ts';
import type { SiteFrame, Vector } from './terrain.ts';
import type { CloudMap } from './clouds.ts';
import { around, WeatherField } from './weather-field.ts';
import { rankOf } from './weather-ranks.ts';

/** How much faster than a visitor the calendar goes: a week passes in an hour. */
const CALENDAR_HASTE = 168;
/** Seconds of a visitor in which a day passes. */
export const DAY_SECONDS = 86_400 / CALENDAR_HASTE;

/** Storm clouds in a low that flash at the same time, against the one over a town (estimate). */
const CLOUDS_IN_LOW = 2;
/** Where in a low they stand, in its radii: along its arms and not in its calm middle. */
const IN_LOW = { from: 0.3, to: 1.05 };
/**
 * Flashes in one slot at most, and how far away in radians one still lights the sky of the town. There, only
 * one flash counts at a time, because the whole sky answers to it and fast flicker can bring on a seizure.
 * From space they are small spots, and three of them stay below the area at which that limit begins.
 */
const MOST_AT_ONCE = 3;
const IN_SIGHT = 0.33;
/** So much deeper than its border a cloud has to be there, as a share of the sky. */
const DEEP = 0.12;
/** How far the light wanders inside of a cloud during one flash, in heights of the base of the cloud. */
const WANDERS = 1.5;

/** Lightning in the picture. */
export interface Lit {
  /** Place in meters, as the town sees it: x to the east, y up, and z to the south. */
  at: Vector;
  /** How bright it is, 1 for a usual flash at its peak. */
  power: number;
  /** Whether it comes down to the ground, and what its shape follows from, from 0 to 1. */
  strikes: boolean;
  shape: number;
}

/** The weather in which it flashes. */
export interface StormySky {
  seed: number;
  day: number;
  /** Seconds of the visitor, and whether they are those of the calendar. */
  second: number;
  isLiving: boolean;
  /** Whether nobody should see anything flash. */
  isStill: boolean;
  shower: Shower | null;
  band: { front: Front; way: number } | null;
  /** The storms on a day. All flashes of a slot follow from the day on which it begins. */
  coursesOn: (day: number) => readonly Course[];
  clouds: CloudMap;
  frame: SiteFrame;
  /** How far the weather has gone around the planet, see `WeatherMap.turn`. */
  turn: number;
  /** In meters of the picture. */
  radius: number;
  base: number;
}

/** A flash with its place: over the town, or as a direction that goes along with the weather. */
interface Placed {
  flash: Flash;
  /** Meters east and south of the town, or null. */
  near: readonly [number, number] | null;
  /** Direction from the middle of the planet: as the town sees it, or on the map of the weather. */
  direction: Vector;
  drifts: boolean;
}

/** A place so many radians away from the town, in a direction as the town sees it. */
function awayFrom(east: number, south: number): Vector {
  const angle = Math.hypot(east, south);
  if (angle < 1e-9) return [0, 1, 0];
  const s = Math.sin(angle) / angle;
  return [east * s, Math.cos(angle), south * s];
}

/** A direction so many radians beside another one. */
function beside([x, y, z]: Vector, angle: number, turn: number): Vector {
  // Any two directions that stand upright on it and on each other will do.
  const flat = Math.max(Math.hypot(x, z), 1e-6);
  const [ex, ez] = [-z / flat, x / flat];
  const north: Vector = [y * ez, z * ex - x * ez, -y * ex];
  const [s, c] = [Math.sin(angle), Math.cos(angle)];
  const [a, b] = [s * Math.cos(turn), s * Math.sin(turn)];
  return [x * c + ex * a + north[0] * b, y * c + north[1] * b, z * c + ez * a + north[2] * b];
}

export class LightningSky {
  private readonly lightning: Lightning | null;
  private known: { key: string; placed: readonly Placed[] } = { key: '', placed: [] };

  constructor(facts: PlanetFacts, liquid: Liquid | null) {
    this.lightning = lightningOf(facts, liquid);
  }

  /** Color of a flash, as bright as white, or null where none is known. */
  get color(): Lightning['color'] | null {
    return this.lightning?.color ?? null;
  }

  /** All that is alight at a moment. */
  at(sky: StormySky): Lit[] {
    if (!this.lightning) return [];
    return sky.isStill ? this.stillOver(sky) : this.flashesOver(sky);
  }

  private flashesOver(sky: StormySky): Lit[] {
    const slot = Math.floor(sky.second / FLASH_SLOT);
    const key = [
      sky.seed,
      slot,
      sky.isLiving ? '' : sky.day,
      sky.shower?.begins ?? sky.shower?.part ?? '',
    ].join(' ');
    // A flash ends within its slot, so nothing but these can be alight.
    if (this.known.key !== key) this.known = { key, placed: this.placedIn(slot, sky) };
    return this.known.placed.flatMap((one) => {
      const power = brightnessAt(one.flash, sky.second);
      return power > 0.004 ? [this.litBy(one, power, sky)] : [];
    });
  }

  /** The flashes of one slot. All of them follow from the weather with which it begins. */
  private placedIn(slot: number, sky: StormySky): Placed[] {
    const lightning = this.lightning!;
    const { seed, shower, band } = sky;
    const begins = slot * FLASH_SLOT;
    const day = sky.isLiving ? begins / DAY_SECONDS : sky.day;
    const placed: Placed[] = [];
    if (shower && band && Number.isFinite(shower.part)) {
      const part = shower.part - ((sky.day - day) * 24) / shower.hours;
      const flash = flashIn(
        [seed, 'town'],
        slot,
        lightning.perMinute * stormyAt(part) * shower.shown,
      );
      const near = flash && this.inBand(flash, part, band, sky);
      if (near) placed.push({ flash, near, direction: [0, 1, 0], drifts: false });
    }
    for (const { key, center, wide, strength, drifts } of this.lowsOver(sky, day)) {
      const often = CLOUDS_IN_LOW * lightning.perMinute * strength * strength;
      const flash = flashIn([seed, ...key], slot, often);
      if (!flash) continue;
      const [turn, far] = flash.luck;
      const away = wide * lerp(IN_LOW.from, IN_LOW.to, Math.sqrt(far));
      placed.push({
        flash,
        near: null,
        direction: beside(center, away, turn * TAU),
        drifts,
      });
    }
    const field = placed.some(({ near }) => !near) ? fieldOf(sky, day) : null;
    return calmed(
      placed.filter((one) => one.near || (field && isCloudy(one, field, sky, day))),
      sky,
    );
  }

  /** All lows of a day: those of the planet on its map, and those of the storm as the town sees them. */
  private lowsOver(
    { clouds: { kind }, coursesOn, seed }: StormySky,
    day: number,
  ): {
    key: readonly (string | number)[];
    center: Vector;
    wide: number;
    strength: number;
    drifts: boolean;
  }[] {
    const planet = lowsOn([...kind.key, seed], kind.parameters, kind.winds, day).map((low, i) => ({
      key: ['low', i],
      center: [
        Math.cos(low.latitude) * Math.cos(low.longitude),
        Math.sin(low.latitude),
        Math.cos(low.latitude) * Math.sin(low.longitude),
      ] as Vector,
      wide: low.radius,
      strength: low.strength,
      drifts: true,
    }));
    const storms = coursesOn(day).flatMap(({ front, way, lows }) => {
      const [s, c] = [Math.sin(way), Math.cos(way)];
      return lows.map(({ ahead, strength }, i) => ({
        key: ['storm', i],
        center: awayFrom(
          front.reach * (ahead * s + front.turns * c),
          front.reach * (ahead * c - front.turns * s),
        ),
        wide: front.reach,
        strength,
        drifts: false,
      }));
    });
    return [...storms, ...planet];
  }

  /** A place for a flash in the band of rain over the town, or null where its luck finds none. */
  private inBand(
    flash: Flash,
    part: number,
    { front, way }: NonNullable<StormySky['band']>,
    { radius, base }: StormySky,
  ): [number, number] | null {
    const { angle, away } = strikeOf(flash);
    const [s, c] = [Math.sin(way), Math.cos(way)];
    const reaches = (away * base) / radius / front.reach;
    for (let i = 0; i < 6; i += 1) {
      const turn = angle + (i * TAU) / 6;
      const [x, z] = [Math.sin(turn), Math.cos(turn)];
      const there = passedOver(
        front,
        (x * s + z * c) * reaches,
        front.turns * (x * c - z * s) * reaches,
        turnedBy(part),
      );
      if (there > 0.02 && there < 0.95) return [x * away * base, z * away * base];
    }
    return null;
  }

  private litBy(one: Placed, power: number, sky: StormySky): Lit {
    const { flash, near } = one;
    const { radius, base, second } = sky;
    const strikes = flash.strikes && near !== null;
    // What strikes the ground has one place. What stays above wanders through the cloud.
    const goes = strikes ? 0 : WANDERS * base * (wanderedAt(flash, second) - 0.5);
    const toward = flash.luck[2] * TAU;
    const [east, south] = [goes * Math.sin(toward), goes * Math.cos(toward)];
    const high = radius + 1.15 * base;
    const [x, y, z] = near
      ? awayFrom((near[0] + east) / radius, (near[1] + south) / radius)
      : townward(one, sky);
    return {
      at: near
        ? [x * high, y * high - radius, z * high]
        : [x * high + east, y * high - radius, z * high + south],
      power,
      strikes,
      shape: flash.luck[2],
    };
  }

  /** The light of storms for somebody who wants no flashes. It rests, as all of the picture does then. */
  private stillOver(sky: StormySky): Lit[] {
    const { perMinute } = this.lightning!;
    return this.lowsOver(sky, sky.day).flatMap(({ center, strength, drifts, wide }, i) => {
      const luck = (i * 0.381966) % 1;
      const power = stillGlow(perMinute * strength);
      if (power < 0.01) return [];
      const direction = beside(center, 0.6 * wide, luck * TAU);
      const flash: Flash = { begins: 0, strikes: false, power, luck: [0, 0, 0, 0] };
      return [this.litBy({ flash, near: null, direction, drifts }, power, sky)];
    });
  }
}

/** The clouds of a day, on the same map from which the picture draws them. */
const fieldOf = (
  { clouds: { kind, ranks }, coursesOn, seed }: StormySky,
  day: number,
): WeatherField =>
  new WeatherField({ ...kind, key: [...kind.key, seed] }, day, coursesOn(day), ranks);

/** Whether a deep cloud is where the luck of a flash has put it. */
function isCloudy(
  { direction, drifts }: Placed,
  field: WeatherField,
  { clouds: { kind }, frame }: StormySky,
  day: number,
): boolean {
  const there = drifts ? direction : around(alongAxes(direction, frame), -kind.winds.drift * day);
  return rankOf(field.normalAt(there)) > 1 - kind.coverage + DEEP;
}

/** The strongest flash that the town sees, and the strongest ones beyond its horizon. */
function calmed(placed: readonly Placed[], sky: StormySky): Placed[] {
  const strongest = [...placed].sort((a, b) => b.flash.power - a.flash.power);
  const isInSight = (one: Placed): boolean =>
    one.near !== null || townward(one, sky)[1] > Math.cos(IN_SIGHT);
  const over = strongest.find(isInSight);
  const beyond = strongest.filter((one) => !isInSight(one));
  return over ? [over, ...beyond.slice(0, MOST_AT_ONCE - 1)] : beyond.slice(0, MOST_AT_ONCE);
}

/** Direction of a flash that lies in a low, from the center of the planet, as the town sees it. */
const townward = ({ direction, drifts }: Placed, { turn, frame }: StormySky): Vector =>
  drifts ? seenFromTown(around(direction, -turn), frame) : direction;

/** A direction as the town sees it, along the axes of the planet. */
const alongAxes = ([x, y, z]: Vector, { east, up, south }: SiteFrame): Vector =>
  [0, 1, 2].map((i) => east[i]! * x + up[i]! * y + south[i]! * z) as unknown as Vector;

/** A direction along the axes of the planet, as the town sees it. */
function seenFromTown([x, y, z]: Vector, { east, up, south }: SiteFrame): Vector {
  const along = (axis: Vector): number => axis[0] * x + axis[1] * y + axis[2] * z;
  return [along(east), along(up), along(south)];
}

/**
 * How bright a flash still is beside the light of the star: whole by night, and little under an open sky
 * by day, where nobody sees it. `sine` is that of the star over the place, and `dark` how far clouds have
 * closed the sky there.
 */
export const besideDay = (sine: number, dark: number): number =>
  lerp(1, 0.08 + 0.5 * clamp(dark, 0, 1), smoothstep(-0.12, 0.12, sine));

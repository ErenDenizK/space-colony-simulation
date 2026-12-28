/**
 * Lightning: on which worlds it flashes, how often, in which color, and when.
 *
 * A cloud charges itself where grains of ice and drops of cold water collide in rising air. So lightning
 * needs water, and it becomes far more frequent where air rises faster. In clouds of methane and of
 * sulfuric acid nobody has found any, and dust storms on Mars only spark over centimeters. There, the sky
 * stays dark. See `docs/decisions/0084-one-weather.md` for the sources.
 *
 * When a cloud flashes is drawn by lot from the seed of the colony and the moment alone, so any moment can
 * be asked for, in any order. Like the steps of a person, a flash keeps its natural pace while the calendar
 * hurries: it is counted in seconds of the visitor, and an hour with ten flashes in a minute shows ten in
 * each minute that somebody looks.
 */

import { clamp, exp, log, power, sin, smoothstep, TAU } from '../math.ts';
import { RandomStream, type KeyPart } from '../random.ts';
import type { PlanetFacts } from './physics.ts';
import { LIQUIDS, vaporPascals, type Liquid } from './showers.ts';

/**
 * Colors of a spark in a gas, as bright as white. Estimates after known lines, and not measured colors:
 * nitrogen glows in violet bands and blue-green lines, a channel in carbon dioxide in lines of oxygen and
 * carbon over an even ground, and hydrogen in its red line at 656 nm (Borucki and others 1996).
 */
const SPARKS = {
  n2: [0.78, 0.74, 1.75],
  co2: [0.88, 1, 1.3],
  h2: [1.75, 0.72, 1.15],
  o2: [0.9, 0.95, 1.4],
} as const;

/** Share of the warmth of its vapor that a cloud turns to speed. It gives Earth air that rises at 20 m/s (estimate). */
const LIFTED = 0.04;
/** Storm clouds tower to so many scale heights of their vapor, as in `showers.ts`. */
const TOWERS = 3;
/** Rising air gets colder by this share of what dry air does, and the air below is so full of vapor (estimates). */
const MOIST_LAPSE = 0.66;
const HUMID = 0.75;
/**
 * Flashes in a minute of one storm cloud, from the speed of its air in meters per second (Price and Rind
 * 1992, from an excerpt). It was found on Earth, so on other worlds it is only a first guess.
 */
const FLASHES = { each: 5e-6, power: 4.54 };
/** Colder than this near the ground, no drop is left in a cloud, only ice. In kelvins (estimate). */
const FROZEN = { from: 248, to: 262 };

/** The lightning of a world. */
export interface Lightning {
  /** Red, green, and blue, as bright as white. */
  color: readonly [number, number, number];
  /** Flashes in a minute of a storm cloud at its hardest. */
  perMinute: number;
  /** Speed of the air that rises in it, in meters per second. */
  lift: number;
}

/** What lightning is like in the storms of a planet, or null where none is known or likely. */
export function lightningOf(facts: PlanetFacts, liquid: Liquid | null): Lightning | null {
  if (liquid !== 'water') return null;
  const { temperatureKelvin: kelvin, airDensity } = facts.site;
  const { vaporHeat, gasConstant } = LIQUIDS.water;
  const heatOfAir = (3.5 * 8314) / facts.meanMolarMass;
  const lapse = (MOIST_LAPSE * facts.gravity) / heatOfAir;
  const top = (TOWERS * gasConstant * kelvin * kelvin) / (vaporHeat * lapse);
  const vapor = (HUMID * vaporPascals('water', kelvin)) / (gasConstant * kelvin);
  const warmer = ((vapor / airDensity) * vaporHeat) / heatOfAir;
  const lift = Math.sqrt((2 * LIFTED * facts.gravity * top * warmer) / kelvin);
  const perMinute =
    FLASHES.each * power(lift, FLASHES.power) * smoothstep(FROZEN.from, FROZEN.to, kelvin);
  if (perMinute < LEAST) return null;
  return { color: sparkIn(facts.air), perMinute, lift };
}
/** Fewer flashes in a minute than this are none that anybody would meet. */
const LEAST = 0.01;

/** Color of a spark in a mixture of gases. */
export function sparkIn(air: PlanetFacts['air']): Lightning['color'] {
  const sum = [0, 0, 0];
  let all = 0;
  for (const gas of ['n2', 'co2', 'h2', 'o2'] as const) {
    all += air[gas];
    SPARKS[gas].forEach((value, i) => (sum[i]! += value * air[gas]));
  }
  if (all <= 0) return [1, 1, 1];
  const [r, g, b] = sum.map((value) => value / all) as [number, number, number];
  const bright = 0.2126 * r + 0.7152 * g + 0.0722 * b;
  return [r / bright, g / bright, b / bright];
}

/**
 * Seconds of which each holds one flash of a cloud at most, and the part of them in which it may begin.
 *
 * Fast flicker can bring on a seizure. No more than three flashes in a second is the limit (WCAG 2.3.1).
 * A flash here has two peaks, so any second holds two at most, however hard the storm is.
 */
export const FLASH_SLOT = 2;
const BEGINS_WITHIN = 0.6;
/** Seconds after which nothing is left of a flash. */
const FADES = 1.35;

/** Lightning on its way through a cloud. */
export interface Flash {
  /** Second at which it begins. */
  begins: number;
  /** Whether it comes down to the ground. The others stay inside of the cloud. */
  strikes: boolean;
  /** How bright it is, 1 for a usual one. */
  power: number;
  /** Luck for its place and its shape, each from 0 to 1. */
  luck: readonly [number, number, number, number];
}

/** Share of all flashes that reach the ground. On Earth it is about a quarter (from memory). */
const STRIKING = 0.25;

/** The flash of a cloud in one slot of time, or null. `perMinute` tells how often it flashes then. */
export function flashIn(key: readonly KeyPart[], slot: number, perMinute: number): Flash | null {
  if (perMinute <= 0) return null;
  const lot = new RandomStream(...key, 'flash', slot);
  if (lot.uniform() >= (Math.min(perMinute, MOST) * FLASH_SLOT) / 60) return null;
  return {
    begins: slot * FLASH_SLOT + lot.uniform() * BEGINS_WITHIN,
    strikes: lot.uniform() < STRIKING,
    power: lot.logBetween(0.6, 1.5),
    luck: [lot.uniform(), lot.uniform(), lot.uniform(), lot.uniform()],
  };
}
/** Flashes in a minute at most. Real clouds can do more, but the eye should rest between two of them. */
const MOST = 15;

/** One peak: a steep rise within `rises` seconds, and a slow end. */
const peakAt = (since: number, rises: number, falls: number): number =>
  since <= 0 ? 0 : since < rises ? smoothstep(0, rises, since) : exp((rises - since) / falls);

/** Seconds from the first peak of a flash to the second one. */
const againAt = ({ luck }: Flash): number => 0.36 + 0.14 * luck[3];

/**
 * How bright a flash is at a second, from 0 to about its power. A stroke comes at once, and a second one
 * runs down the same channel. What stays in the cloud swells and wanders on. Both end softly.
 */
export function brightnessAt(flash: Flash, second: number): number {
  const since = second - flash.begins;
  if (since <= 0 || since >= FADES) return 0;
  const [rises, falls] = flash.strikes ? [0.05, 0.13] : [0.16, 0.2];
  const both =
    peakAt(since, rises, falls) +
    (0.45 + 0.25 * flash.luck[2]) * peakAt(since - againAt(flash), rises, 1.3 * falls);
  return flash.power * both * (1 - smoothstep(0.6 * FADES, FADES, since));
}

/** How far a flash has wandered through its cloud, from 0 to 1. */
export const wanderedAt = (flash: Flash, second: number): number =>
  smoothstep(0, 0.9, second - flash.begins);

/**
 * How hard a shower flashes while so much of it has passed over the town, from 0 to 1. Its cloud flashes
 * before the first drop falls, and most when it rains hardest.
 */
export const stormyAt = (part: number): number =>
  smoothstep(-0.45, 0.2, part) * (1 - smoothstep(0.6, 1.2, part));

/** Distances of near and far flashes, in heights of the base of the cloud, and the share that is near. */
const NEAR = { share: 0.05, from: 0.7, to: 1.6 };
const FAR = { from: 2, to: 6.5 };

/**
 * Where a flash of the cloud over the town is, as seen from there: an angle around y, and the distance
 * in heights of the base of the cloud. Most are far away, and one in twenty is near.
 */
export function strikeOf({ luck }: Flash): { angle: number; away: number } {
  const [turn, far] = luck;
  const isNear = far < NEAR.share;
  const { from, to } = isNear ? NEAR : FAR;
  const share = isNear ? far / NEAR.share : (far - NEAR.share) / (1 - NEAR.share);
  return { angle: turn * TAU, away: from * exp(share * log(to / from)) };
}

/** Speed at which a glow wanders to and fro, for whoever wants a picture that rests: once in so many seconds. */
const BREATHES = 14;
/**
 * The light of a storm cloud without its flashes, as bright as they are on average, for somebody who
 * cannot bear them. It swells and sinks slowly.
 */
export const stillGlow = (perMinute: number, second: number, luck: number): number =>
  0.12 *
  clamp(Math.sqrt(perMinute / 4), 0, 1.4) *
  (0.7 + 0.3 * sin(TAU * (second / BREATHES + luck)));

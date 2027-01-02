/**
 * Drops of one moment, from the numbers of a planet.
 *
 * When it rains, and how wet the ground is, comes from `core/planet/showers.ts`, or from whoever
 * asks the lab for it. One number says how wet the town is: the water that stands on open ground, in
 * millimeters. The ground, the puddles, and the walls all read it. What falls is a second one, and
 * what runs off the roofs a third.
 */

import { smoothstep } from '../core/math.ts';
import {
  dryingBy,
  dryingIn,
  GUSTS,
  HOLDS,
  LIQUIDS,
  standingWater,
  waterAfter,
  type DryingAir,
  type Liquid,
  type Wetness,
} from '../core/planet/showers.ts';

/** Diameter of the largest drops that hold together, in meters. See `sound/water.ts`. */
const LARGEST = { water: 0.0065, methane: 0.0095 } as const;
/** Drag of the largest drops, which their own wind flattens. */
const DROP_DRAG = 0.83;
/**
 * Marshall and Palmer 1948: 8,000 drops per cubic meter and millimeter of diameter, which get fewer
 * by e for each 1/4.1 mm at 1 mm of rain per hour, and by less in harder rain.
 */
const CROWD = 8e6;
const THINNING = { perMeter: 4100, power: -0.21 };
/**
 * Wind among the houses, against that at 10 m. Below the roofs of a village it is about a third, because
 * walls hold it back (Macdonald 2000, for loosely built quarters). So the rain comes down steeply there,
 * and wets only the outer edge of a porch.
 */
const BETWEEN_HOUSES = 0.3;
/** Optical depth of the cloud above a shower. A layer that rains for hours has about 50. */
const CLOUD_DEPTH = 50;
/** Length of the waves that a large drop sends out over a puddle, in meters. See `shaders/rained.ts`. */
const RING_METERS = 0.04;
/** On Earth, waves of water that long run at so many meters per second. */
const RING_SPEED = 0.272;
/** How far roofs still drip some minutes after a shower that the lab asks for. */
const ROOF_MINUTES = 12;

/** What a visitor of the lab asks for. */
export interface RainMoment {
  /** Millimeters that fall in an hour, now or until it stopped. */
  rate: number;
  /** Minutes for which it has been falling. */
  minutes: number;
  /** Minutes since it stopped, or 0 while it falls. */
  since?: number;
  /** Optical depth of the cloud above it. A layer that rains for hours has about 50. */
  cloud?: number;
}

/** What a planet says about its rain. */
export interface RainFacts {
  /** In meters per second squared. */
  gravity: number;
  /** In kilograms per cubic meter. */
  airDensity: number;
  windMetersPerSecond: number;
  /** Light of the star at the ground, in watts per square meter. */
  light: number;
  /** The air that dries the ground. Without it, all worlds dry alike. */
  dries?: DryingAir;
}

export interface Shower {
  /** Millimeters per hour that fall now. */
  rate: number;
  /**
   * The same where this shower falls hardest. The size of its drops follows from this and not from
   * `rate`. If drops grew while it falls harder, all of them would change their speed at once, and jump.
   */
  peak: number;
  /**
   * Millimeters of water that stand on open ground now. The one number that all wet things read. Where
   * `WATER_ANSWERS`, the first `SKIN` millimeters of it lie in the soil, and only the rest stands.
   */
  water: number;
  /** Millimeters that run off the roofs in an hour. */
  eaves: number;
  /** How far its cloud has closed the sky over the town, from 0 to 1. */
  closes: number;
  /** When its first drop fell, in hours of the colony. Undefined for one that the lab asks for. */
  begins?: number | undefined;
  /** How much of it has passed over the town, and how much of its cloud the picture shows, from 0 to 1. */
  part: number;
  /** How far the deck of the storm is torn behind that cloud, from 0 to 1. */
  tears: number;
  shown: number;
  /** Hours for which it falls. */
  hours: number;
  liquid: Liquid;
  /** Speed of small waves on puddles, against those of water on Earth. */
  haste: number;
  /** Diameter that the drops exceed by this on average, in meters. */
  meanDiameter: number;
  largestDiameter: number;
  /** Drops in a cubic meter for each meter of diameter, before they get fewer with size. */
  crowd: number;
  /** Speed of the largest drops, in meters per second. */
  largestSpeed: number;
  /** Wind among the houses, in meters per second. */
  wind: number;
  /** The same as `crowd` where it falls hardest. How thin a drop is drawn follows from this. */
  crowdAtPeak: number;
  /** Light that rain takes from a ray, per meter, where it falls hardest. */
  extinction: number;
  /** Share of the light above it that the cloud lets through. */
  cloudLets: number;
  cloudDepth: number;
}

/**
 * Speed of a falling drop. The shape of the curve is that of water on Earth (Atlas et al. 1973:
 * 9.65 - 10.3 exp(-0.6 mm) meters per second), stretched to the largest drop of this world.
 */
export function fallSpeed(meters: number, { largestDiameter, largestSpeed }: Shower): number {
  const size = (6.5 * meters) / largestDiameter;
  return largestSpeed * Math.max(1.043 * (1 - 1.067 * Math.exp(-0.6 * size)), 0.02);
}

/** How many drops thicker than `meters` hang in a cubic meter. */
export const dropsAbove = (meters: number, { crowd, meanDiameter }: Shower): number =>
  crowd * meanDiameter * Math.exp(-meters / meanDiameter);

/** How many drops thicker than `meters` hit a square meter in a second. */
export function hitsAbove(meters: number, shower: Shower): number {
  let sum = 0;
  const step = shower.largestDiameter / 60;
  for (let d = meters + step / 2; d < shower.largestDiameter; d += step)
    sum += shower.crowd * Math.exp(-d / shower.meanDiameter) * fallSpeed(d, shower) * step;
  return sum;
}

/**
 * The thinnest drop that is drawn, so that there are never more than `most` of them. `many` counts those
 * that are thicker, for the rain of this moment. The answer follows from the hardest rain of the shower
 * and stays the same all the time, or every drop would change its size.
 */
export function thinnestOf(
  { rate, crowd, crowdAtPeak, largestDiameter }: Shower,
  least: number,
  many: (meters: number) => number,
  most: number,
): number {
  if (rate <= 0) return least;
  const atPeak = (meters: number): number => (many(meters) * crowdAtPeak) / crowd;
  let [low, high] = [least, largestDiameter];
  if (atPeak(low) <= most) return least;
  for (let i = 0; i < 20; i += 1) {
    const middle = (low + high) / 2;
    if (atPeak(middle) > most) low = middle;
    else high = middle;
  }
  return high;
}

/**
 * Speed of waves so short that weight and surface tension both pull them flat, in meters per second,
 * for a length in meters.
 */
export function rippleSpeed(meters: number, gravity: number, liquid: Liquid): number {
  const { tension, kilogramsPerCubicMeter } = LIQUIDS[liquid];
  const waves = (2 * Math.PI) / meters;
  return Math.sqrt(gravity / waves + (tension * waves) / kilogramsPerCubicMeter);
}

/** The weather of one moment, and how much of the cloud of its shower the picture shows. */
export type Shown = Omit<Wetness, 'begins'> & { begins?: number; shown?: number };

/** The drops of a shower, and the water that it has brought so far. */
export function fallingNow(
  { begins, rate, peak: hardest, water, eaves, closes, tears, part, hours, shown = 1 }: Shown,
  liquid: Liquid,
  facts: RainFacts,
  cloud = CLOUD_DEPTH,
): Shower {
  // Below that, there are too few drops to say how they differ. The rain of this moment has no part in it:
  // a gust would change how large all drops are and how fast they fall, and each would leap to where it
  // would be had it fallen like that for hours.
  const peak = Math.max(hardest, 0.1);
  const largestDiameter = LARGEST[liquid];
  const larger = largestDiameter / LARGEST.water;
  const meanDiameter = larger / (THINNING.perMeter * Math.pow(peak, THINNING.power));
  const { kilogramsPerCubicMeter: density } = LIQUIDS[liquid];
  const shower: Shower = {
    begins,
    rate,
    peak,
    water,
    eaves,
    closes,
    part,
    tears,
    hours,
    shown: Number.isFinite(part) ? shown : 0,
    liquid,
    haste: rippleSpeed(RING_METERS, facts.gravity, liquid) / RING_SPEED,
    meanDiameter,
    largestDiameter,
    crowd: CROWD,
    largestSpeed: Math.sqrt(
      (4 * density * facts.gravity * largestDiameter) / (3 * facts.airDensity * DROP_DRAG),
    ),
    wind: facts.windMetersPerSecond * BETWEEN_HOUSES,
    crowdAtPeak: CROWD,
    extinction: 0,
    // A cloud that throws light forward by 0.85 and takes none. See `bases.ts` for the same law.
    cloudLets: 1 / (1 + 0.75 * (1 - 0.85) * cloud),
    cloudDepth: cloud,
  };
  // As many drops as it takes to bring down that much water in an hour.
  let falls = 0;
  let covers = 0;
  const step = largestDiameter / 200;
  for (let d = step / 2; d < largestDiameter; d += step) {
    const many = shower.crowd * Math.exp(-d / meanDiameter) * step;
    falls += many * (Math.PI / 6) * d ** 3 * fallSpeed(d, shower);
    covers += many * (Math.PI / 4) * d ** 2;
  }
  shower.crowd *= rate / 3.6e6 / falls;
  shower.crowdAtPeak *= (peak * (1 + GUSTS)) / 3.6e6 / falls;
  // A drop bends as much light aside as it blocks.
  shower.extinction = (2 * covers * peak) / 3.6e6 / falls;
  return shower;
}

/** The shower that somebody asks the lab for: even rain on dry ground, and then a pause. */
export function showerOf(
  { rate, minutes, since = 0, cloud = CLOUD_DEPTH }: RainMoment,
  liquid: Liquid,
  facts: RainFacts,
): Shower {
  const drying = dryingBy(facts.light, liquid);
  const soil = facts.dries && dryingIn(liquid, facts.dries);
  const passes = (before: number, hours: number, falling: number): number =>
    soil ? waterAfter(before, hours, falling, soil) : standingWater(before, hours, falling, drying);
  const falls = since > 0 ? 0 : rate;
  const wetness: Shown = {
    rate: falls,
    peak: rate,
    water: passes(passes(0, minutes / 60, rate), since / 60, 0),
    eaves: since > 0 ? rate * Math.exp(-since / ROOF_MINUTES) : rate,
    closes: falls > 0 ? 1 : 0,
    // Its middle, where it falls hardest. The lab knows no cloud that comes or goes.
    part: falls > 0 ? 0.4 : -Infinity,
    hours: Math.max(minutes / 60, 0.1),
    tears: 0,
  };
  return fallingNow(wetness, liquid, facts, cloud);
}

/** Water that a storm leaves on the ground between its showers, for years that pass too fast to see one. */
export const dampOf = (strength: number): number => 0.45 * HOLDS * smoothstep(0.05, 0.7, strength);

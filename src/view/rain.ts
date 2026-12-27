/**
 * Rain of one moment and the water that it leaves, from the numbers of a planet. A trial.
 *
 * One number says how wet the town is: the water that stands on open ground, in millimeters. Rain
 * fills it, and seeping and drying empty it. The ground, the puddles, the roofs, and what drips from
 * them all read this number. How hard it rains is a second one, and it is only what falls.
 */

import { clamp } from '../core/math.ts';
import type { Footing } from '../core/planet/footing.ts';

/** Diameter of the largest drops that hold together, in meters. See `sound/water.ts`. */
const LARGEST = { water: 0.0065, methane: 0.0095 } as const;
const DENSITY = { water: 1000, methane: 447 } as const;
/** Heat that turns a kilogram of it to vapor, in joules. */
const VAPOR_HEAT = { water: 2.45e6, methane: 5.1e5 } as const;
/** Drag of the largest drops, which their own wind flattens. */
const DROP_DRAG = 0.83;
/**
 * Marshall and Palmer 1948: 8,000 drops per cubic meter and millimeter of diameter, which get fewer
 * by e for each 1/4.1 mm at 1 mm of rain per hour, and by less in harder rain.
 */
const CROWD = 8e6;
const THINNING = { perMeter: 4100, power: -0.21 };
/** Wind between houses 2 m above the ground, against that at 10 m: a log law over a rough village. */
const ROUGHNESS = 0.3;
const BETWEEN_HOUSES = Math.log(2 / ROUGHNESS) / Math.log(10 / ROUGHNESS);
/** Share of the standing water that seeps away or runs off in an hour (estimate for trodden soil). */
const SEEPING = 4;
/** Share of the star's light that dries the ground after a shower (estimate). */
const DRYING = 0.6;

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
}

export interface Shower {
  /** Millimeters per hour that fall now. */
  rate: number;
  /** Millimeters of water that stand on open ground now. The one number that all wet things read. */
  water: number;
  /** Diameter that the drops exceed by this on average, in meters. */
  meanDiameter: number;
  largestDiameter: number;
  /** Drops in a cubic meter for each meter of diameter, before they get fewer with size. */
  crowd: number;
  /** Speed of the largest drops, in meters per second. */
  largestSpeed: number;
  /** Wind among the houses, in meters per second. */
  wind: number;
  /** Light that rain takes from a ray, per meter. */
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

/** Water on the ground after some hours of rain and some hours without, in millimeters. */
export function standingWater(
  before: number,
  hours: number,
  rate: number,
  dryingPerHour: number,
): number {
  const rests = (rate - dryingPerHour) / SEEPING;
  return Math.max(0, rests + (before - rests) * Math.exp(-SEEPING * hours));
}

export function showerOf(
  { rate, minutes, since = 0, cloud = 50 }: RainMoment,
  liquid: NonNullable<Footing['liquid']>,
  facts: RainFacts,
): Shower {
  const largestDiameter = LARGEST[liquid];
  const larger = largestDiameter / LARGEST.water;
  const meanDiameter = larger / (THINNING.perMeter * Math.pow(Math.max(rate, 0.1), THINNING.power));
  const shower: Shower = {
    rate: since > 0 ? 0 : rate,
    water: 0,
    meanDiameter,
    largestDiameter,
    crowd: CROWD,
    largestSpeed: Math.sqrt(
      (4 * DENSITY[liquid] * facts.gravity * largestDiameter) /
        (3 * facts.airDensity * DROP_DRAG),
    ),
    wind: facts.windMetersPerSecond * BETWEEN_HOUSES,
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
  const share = rate / 3.6e6 / falls;
  shower.crowd *= share;
  // A drop bends as much light aside as it blocks.
  shower.extinction = since > 0 ? 0 : 2 * covers * share;
  const drying = ((facts.light * DRYING) / (VAPOR_HEAT[liquid] * DENSITY[liquid])) * 3.6e6;
  shower.water = standingWater(
    standingWater(0, minutes / 60, rate, drying * shower.cloudLets),
    since / 60,
    0,
    drying,
  );
  return shower;
}

/** Share of the ground on which some water shows, for drops that spread `film` millimeters thin. */
export const covered = (water: number, film: number): number =>
  clamp(1 - Math.exp(-water / film), 0, 1);

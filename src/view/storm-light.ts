/**
 * The light of a storm, as it follows from the planet. A trial: three directions, one of them at a time.
 *
 * All of them share two rules. Light that comes down through a cloud has crossed the water in it, and
 * water keeps red. Light of a low star has crossed the air that this planet really has above it, which is
 * more than the air of the small planet in the picture.
 *
 * - `bow`: the star shines in beneath the edge of the cloud, and what drops throw on nearly straight still
 *   counts for its beam. Drops turn a part of it back: a bow around the point opposite to the star.
 * - `water`: whatever meets a drop is lost for the beam, so only light that came down through the cloud is left.
 * - `flash`: the same, at the moment at which the cloud lights itself.
 */

import { clamp } from '../core/math.ts';
import { LIQUIDS, showerClimate, type Liquid } from '../core/planet/showers.ts';
import type { PlanetFacts } from '../core/planet/physics.ts';
import type { Rgb } from './look.ts';

export type StormLight = 'none' | 'bow' | 'water' | 'flash';

/** Which one is drawn. The lab sets it before it builds a world. */
export const stormLight: { kind: StormLight } = { kind: 'none' };

/**
 * Share of a beam that water takes per meter, for red, green, and blue light of about 610, 545, and 455 nm
 * (Pope and Fry 1997, from memory). Methane keeps red in the same order, about half as much (estimate).
 */
const KEEPS: Record<Liquid, Rgb> = {
  water: [0.27, 0.053, 0.0095],
  methane: [0.13, 0.03, 0.006],
};
/** Radius of a drop in a deep cloud, in meters (estimate). */
const CLOUD_DROP = 15e-6;
/** Mean over a shower of how hard it falls, against its hardest moment. See `showers.ts`. */
const MEAN_FALL = 0.6;

/**
 * Color that a deep cloud leaves to the light which gets through it. Light wanders through it from drop to
 * drop, so its way in water is far longer than the water is deep, and it grows with the square root of what
 * a drop keeps (diffusion in a thick cloud: x / sinh x). `peak` is what falls in an hour, in millimeters.
 */
export function throughWater(facts: PlanetFacts, liquid: Liquid, peak: number): Rgb {
  const meters = (peak * MEAN_FALL * showerClimate(facts, liquid).hours) / 1000;
  return KEEPS[liquid].map((keeps) => {
    // 3 (1 - g) tau times 1.26 keeps, with tau = 1.5 meters / radius and g = 0.85.
    const x = meters * Math.sqrt((3 * 0.15 * 1.26 * 1.5 * keeps) / CLOUD_DROP);
    return x < 1e-3 ? 1 : x / Math.sinh(x);
  }) as unknown as Rgb;
}

/** Light that a deep cloud lets through, against one of an ordinary shower with a centimeter of water (estimate). */
export function throughDepth(facts: PlanetFacts, liquid: Liquid, peak: number): number {
  const millimeters = peak * MEAN_FALL * showerClimate(facts, liquid).hours;
  return Math.min(1, (10 / Math.max(millimeters, 1)) ** 0.4);
}

/** How many times as much air a ray crosses as one from straight above. `round` is radius over scale height. */
export function airOnWay(sine: number, round: number): number {
  const t = Math.max(sine, 0) * Math.sqrt(round / 2);
  // Chapman's function, with a close bound for the error function in it (Abramowitz and Stegun 7.1.13).
  return (Math.sqrt(2 * round) * 1) / (t + Math.sqrt(t * t + 4 / Math.PI));
}

/** Share of the light a drop meets that no longer counts for the beam. */
export const LOST = { none: 0, bow: 0.18, water: 1, flash: 1 } as const;

/** Bend of light in a drop, for the three colors, against that of yellow light, as shares of what is above 1. */
const SPREADS = [-0.004, 0.0045, 0.0195] as const;

/** Angle of the bow around the point opposite to the star after one mirror inside of a drop, or after two. */
export function bowAngles(liquid: Liquid, mirrors: 1 | 2): Rgb {
  return SPREADS.map((spread) => {
    const n = 1 + (LIQUIDS[liquid].refraction - 1) * (1 + spread);
    const m = (mirrors + 1) ** 2;
    const meets = Math.acos(Math.sqrt((n * n - 1) / (m - 1)));
    const bends = Math.asin(Math.sin(meets) / n);
    const turned = 2 * meets - 2 * (mirrors + 1) * bends + mirrors * Math.PI;
    return Math.abs(mirrors === 1 ? Math.PI - turned : turned - Math.PI);
  }) as unknown as Rgb;
}

/** Color of a spark in a gas, as bright as white (estimates from pictures of discharges, not measured). */
const SPARKS: Record<string, Rgb> = {
  n2: [0.72, 0.66, 1.9],
  co2: [0.8, 1.0, 1.35],
  h2: [1.9, 0.66, 1.1],
  ch4: [0.75, 1.08, 1.25],
  o2: [0.95, 0.95, 1.3],
};

/** Color of lightning in the air of a planet. */
export function sparkOf(facts: PlanetFacts): Rgb {
  const sum: [number, number, number] = [0, 0, 0];
  let all = 0;
  for (const [gas, share] of Object.entries(facts.air as unknown as Record<string, number>)) {
    const color = SPARKS[gas];
    if (!color || !(share > 0)) continue;
    all += share;
    color.forEach((c, i) => (sum[i]! += c * share));
  }
  return all > 0 ? (sum.map((c) => c / all) as unknown as Rgb) : [1, 1, 1];
}

/**
 * Flashes in a minute over land, from how high its clouds tower (Price and Rind 1992, from memory). Open
 * sea has hardly any.
 */
export function flashesPerMinute(towerKilometers: number, overSea: boolean): number {
  const h = clamp(towerKilometers, 0, 25);
  return overSea ? 6.4e-4 * h ** 1.73 : 3.44e-5 * h ** 4.9;
}

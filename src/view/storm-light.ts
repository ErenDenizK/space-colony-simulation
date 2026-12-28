/**
 * What a storm makes of the light of its star, as it follows from the liquid that falls and from the size
 * of its drops. Lightning is in `lightning.ts`. See `docs/decisions/0084-one-weather.md`.
 */

import type { PlanetFacts } from '../core/planet/physics.ts';
import { LIQUIDS, showerClimate, type Liquid } from '../core/planet/showers.ts';
import type { Rgb } from './look.ts';

/**
 * Share of a beam that a meter of the liquid takes, for red, green, and blue light of about 610, 545, and
 * 455 nm (water: Pope and Fry 1997, from memory). Methane keeps red in the same order, about half as much
 * (estimate).
 */
const KEEPS: Record<Liquid, Rgb> = {
  water: [0.27, 0.053, 0.0095],
  methane: [0.13, 0.03, 0.006],
};
/** Radius of a drop in a deep cloud, in meters (estimate). */
const CLOUD_DROP = 15e-6;
/** Mean over a shower of how hard it falls, against its hardest moment. See `showers.ts`. */
const MEAN_FALL = 0.6;
/** Millimeters in an ordinary cloud of rain, and how fast deeper ones get darker (estimates). */
const ORDINARY = { millimeters: 10, power: 0.4 };

/**
 * Share of the light that a deep cloud leaves, against an ordinary one that keeps no color. Light wanders
 * through it from drop to drop, so its way in water is far longer than the water is deep, and it grows
 * with the square root of what a drop keeps (diffusion in a thick cloud: x / sinh x). `peak` is what falls
 * in an hour where it falls hardest, in millimeters.
 */
export function throughWater(facts: PlanetFacts, liquid: Liquid, peak: number): Rgb {
  const millimeters = peak * MEAN_FALL * showerClimate(facts, liquid).hours;
  const depth = Math.min(1, (ORDINARY.millimeters / Math.max(millimeters, 1)) ** ORDINARY.power);
  return KEEPS[liquid].map((keeps) => {
    // 3 (1 - g) tau times 1.26 keeps, with tau = 1.5 meters / radius and g = 0.85.
    const x = (millimeters / 1000) * Math.sqrt((3 * 0.15 * 1.26 * 1.5 * keeps) / CLOUD_DROP);
    return depth * (x < 1e-3 ? 1 : x / Math.sinh(x));
  }) as unknown as Rgb;
}

/** Bend of light in a drop, for the three colors, against that of yellow light, as shares of what is above 1. */
const SPREADS = [-0.004, 0.0045, 0.0195] as const;

/**
 * Angle of a bow around the point opposite to the star, in radians, for red, green, and blue: after one
 * mirror inside of a drop, or after two (Descartes). Water has its bow at 42 degrees, methane at 49.
 */
export function bowAngles(liquid: Liquid, mirrors: 1 | 2): Rgb {
  return SPREADS.map((spread) => {
    const n = 1 + (LIQUIDS[liquid].refraction - 1) * (1 + spread);
    const m = (mirrors + 1) ** 2;
    const meets = Math.acos(Math.sqrt((n * n - 1) / (m - 1)));
    const bends = Math.asin(Math.sin(meets) / n);
    const turned = 2 * meets - 2 * (mirrors + 1) * bends + mirrors * Math.PI;
    return Math.abs(turned - Math.PI);
  }) as unknown as Rgb;
}

/** Wavelength in the middle of the light, in meters. */
const YELLOW = 5.6e-7;

/**
 * Half the width of an edge in the bow, in radians. The disc of the star blurs it, and so do small drops,
 * because light bends around them (Airy). In a fog of tiny drops, only a white bow is left.
 * `meanDiameter` is that of the drops that the hardest rain has, in meters.
 */
export function bowBlur(starRadius: number, meanDiameter: number): number {
  // Large drops stop more light, so the usual one is three times as thick as the mean.
  const drop = 1.5 * meanDiameter;
  return Math.hypot(starRadius, 0.75 * (YELLOW / drop) ** (2 / 3));
}

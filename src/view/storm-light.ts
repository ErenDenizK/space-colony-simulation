/**
 * What a storm makes of the light of its star, as it follows from the liquid that falls and from the size
 * of its drops. Lightning is in `lightning.ts`. See `docs/decisions/0084-one-weather.md`.
 */

import { lerp, smoothstep } from '../core/math.ts';
import { LIQUIDS, type Liquid } from '../core/planet/showers.ts';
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
/**
 * A cloud holds as much water at once where it is deepest as falls there in so many hours when it rains
 * hardest (estimate). A shower brings more than that, because rising air refills it all the time. Storm
 * clouds on Earth hold 5 to 20 millimeters, and up to 30 in their core (from memory).
 */
export const HELD_HOURS = 0.85;
/** Millimeters in an ordinary cloud of rain, and how fast deeper ones get darker (estimates). */
export const ORDINARY = { millimeters: 10, power: 0.4 };

/**
 * Share of the light that a deep cloud leaves, against an ordinary one that keeps no color. Light wanders
 * through it from drop to drop, so its way in water is far longer than the water is deep, and it grows
 * with the square root of what a drop keeps (diffusion in a thick cloud: x / sinh x). `peak` is what falls
 * in an hour where it falls hardest, in millimeters.
 */
export function throughWater(liquid: Liquid, peak: number): Rgb {
  const millimeters = peak * HELD_HOURS;
  const depth = Math.min(1, (ORDINARY.millimeters / Math.max(millimeters, 1)) ** ORDINARY.power);
  return KEEPS[liquid].map((keeps) => {
    // 3 (1 - g) tau times 1.26 keeps, with tau = 1.5 meters / radius and g = 0.85.
    const x = (millimeters / 1000) * Math.sqrt((3 * 0.15 * 1.26 * 1.5 * keeps) / CLOUD_DROP);
    return depth * (x < 1e-3 ? 1 : x / Math.sinh(x));
  }) as unknown as Rgb;
}

/**
 * Parts of a shower between which its cloud gets as deep as it is at all, and between which it gets thin
 * again. Its color follows from its depth, so its front and its rear are gray and only its core is teal.
 */
export const DEEPENS = { from: -0.12, to: 0.32, thins: 0.72, ends: 1.1 } as const;
/** Power of the depth with which color deepens: a thin cloud has nearly none (between x squared and x). */
export const DEEPENING = 1.6;

/** How deep the cloud of a shower is at a part of it, from 0 to 1. */
export const deepAt = (part: number): number =>
  smoothstep(DEEPENS.from, DEEPENS.to, part) * (1 - smoothstep(DEEPENS.thins, DEEPENS.ends, part));

/**
 * How many times as much light as in its core gets through a cloud where it gets thin behind. `core` is
 * the share that its core lets through. Its front is as dark as its core, because fresh cloud is thickest.
 */
export const thinsAt = (core: number, part: number): number =>
  1 / lerp(1, Math.max(core, 0.01), smoothstep(DEEPENS.thins, DEEPENS.ends, part));

/** What is left of a light where the cloud is only `deep` as deep as in its core. */
export function throughPart(core: Rgb, deep: number): Rgb {
  const most = Math.max(...core);
  return core.map((share) => most * (share / most) ** (deep ** DEEPENING)) as unknown as Rgb;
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

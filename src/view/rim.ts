/**
 * How thin the air looks from space.
 *
 * The planets of the picture are small, and their air is deep enough to fall through: next to the
 * radius, that of Maren reaches about 20 times as high as that of the Earth. From the ground
 * nobody can tell. From orbit it is a wide blue ring around a ball. So while an eye rises out of the
 * air, all of the air sinks closer to the ground, and with it whatever hangs there: clouds, sheets
 * of ice and haze, and steam. As much air as before lies over each place, so only what is seen from
 * the side changes, and the tables of the light stay as they are.
 */

import { lerp, smoothstep } from '../core/math.ts';
import type { CloudLook, Look } from './look.ts';

/** Scale height of the air as a share of the radius that a rim needs no thinning for. */
const FINE = 0.008;
/**
 * The air sinks while the eye rises between these heights: the first in heights of the air, the
 * second in radii or in heights of the air, whichever is more. Below, nothing changes.
 */
const RISES = { from: 1.2, radii: 0.9, airs: 3 };
/** Meters between the highest land and the clouds, so that no hill cuts holes into them. */
const OVER_LAND = 60;

/** How high the surface of a planet lies above its radius, in meters: land, or the sea above it. */
export interface SurfaceHeights {
  mean: number;
  /** All but one hundredth of it lies lower. */
  high: number;
}

/** What the shaders need for `airHeight`: how many times thinner, meters, and how far it has come. */
export type Thinning = readonly [times: number, shift: number, share: number];

export const NOT_THINNED: Thinning = [1, 0, 0];

/** How many times thinner than on the ground the air looks from orbit. A thick one stays thicker. */
export function thinnest({ gas, radius }: Pick<Look, 'gas' | 'radius'>): number {
  return Math.sqrt(Math.max(1, gas.scaleHeight / radius / FINE));
}

/** How thin the air looks to an eye at a height, over a surface that lies so high on average. */
export function thinningAt(
  altitude: number,
  look: Pick<Look, 'gas' | 'radius' | 'airTop'>,
  { mean }: SurfaceHeights,
): Thinning {
  const from = RISES.from * look.airTop;
  const to = Math.max(RISES.radii * look.radius, RISES.airs * look.airTop);
  const share = smoothstep(Math.log(from), Math.log(to), Math.log(Math.max(altitude, 1)));
  if (share <= 0) return NOT_THINNED;
  const times = lerp(1, thinnest(look), share);
  // The air sinks toward the surface and not toward the radius, or none would be left above a sea
  // that lies as high as hills.
  return [times, mean * (times - 1), share];
}

/** Where something that hangs in the air at a height is seen once the air is thinner. */
export function sunk(height: number, [times, shift]: Thinning): number {
  return (height + shift) / times;
}

/** Base and top of the clouds in thinner air. They stay above the land. */
export function sunkClouds(
  { base, top }: Pick<CloudLook, 'base' | 'top'>,
  thinning: Thinning,
  { high }: SurfaceHeights,
): { base: number; top: number } {
  const [times, , share] = thinning;
  if (share <= 0) return { base, top };
  const above = lerp(Math.min(base, high), high, share) + OVER_LAND * share;
  const low = Math.min(base, Math.max(sunk(base, thinning), above));
  // Flattened as much as the air, they would lose their hills and valleys.
  return { base: low, top: low + (top - base) / Math.sqrt(times) };
}

/** Places all over a planet, evenly spread. */
export function* placesAround(count: number): Generator<readonly [number, number, number]> {
  for (let i = 0; i < count; i += 1) {
    const y = 1 - (2 * (i + 0.5)) / count;
    const flat = Math.sqrt(1 - y * y);
    const turn = i * 2.399963229728653;
    yield [flat * Math.cos(turn), y, flat * Math.sin(turn)];
  }
}

/** Sums up heights that were measured at such places. */
export function surfaceHeights(heights: readonly number[]): SurfaceHeights {
  const sorted = [...heights].sort((a, b) => a - b);
  return {
    mean: sorted.reduce((sum, height) => sum + height, 0) / sorted.length,
    high: sorted[Math.floor(0.99 * (sorted.length - 1))]!,
  };
}

/**
 * Numbers of `sheetGrazed`: where it is densest, how wide that is, how steeply it ends, and where.
 * They were fitted to the exact integral, and a test compares both.
 */
export const GRAZED = { at: 0.435, wide: 0.385, steep: 2.96, ends: 0.69 } as const;
/** The same for the share of a sheet that lies below a height: a logistic curve this steep. */
export const SHEET_BELOW = 2.26;

/**
 * How much of a soft sheet around a planet a grazing ray meets, up to a factor that depends on the
 * size of both. `x` is how far below the middle of the sheet the ray comes closest to the planet, in
 * widths of the sheet. The density of the sheet is a Gaussian, `exp(-x * x)`.
 */
export function sheetGrazed(x: number): number {
  const { at, wide, steep, ends } = GRAZED;
  return Math.pow((x - at) ** 2 + wide, -0.25) / (1 + Math.exp(-steep * (x + ends)));
}

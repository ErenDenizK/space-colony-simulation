/**
 * The curve that turns light into the colors of a screen, in plain numbers.
 *
 * It is the arithmetic of `DEVELOP_FRAGMENT`, for everything that has no graphics card: the planet
 * as a sign in the interface, and the tools that work out colors before anybody draws them.
 */

import { lerp, smoothstep } from '../core/math.ts';
import type { Rgb } from './look.ts';

/** What the eye makes of the light, as `Stage.adapt` sets it. */
export interface Development {
  contrast: number;
  /** 1 leaves colors as they are. */
  colorfulness: number;
  /** Brightness that the contrast leaves as it is. */
  pivot: number;
  /** Color that dark places take on beside colored light. */
  shade: Rgb;
}

/** From orbit, no air lies in between, so there is more contrast than on the ground. */
export const ORBIT_CONTRAST = 1.34;
/** The same where no star shines. */
export const DARK_ORBIT_CONTRAST = 1.2;
export const ORBIT_PIVOT = 0.22;
/** Contrast draws color out as well, by this share of what it adds. */
export const CONTRAST_COLORS = 0.8;

/** How much of the opposite of a light's color an eye sees in the shade beside it (invented). */
const COLORED_SHADE = 0.4;
/** Share of a single channel's own curve in the picture. The rest keeps the hue. */
const OWN_SHARE = 0.25;

const each = (value: (channel: 0 | 1 | 2) => number): Rgb => [value(0), value(1), value(2)];

const luminance = (c: Rgb): number => c[0] * 0.2126 + c[1] * 0.7152 + c[2] * 0.0722;

/**
 * Next to yellow light, gray shade looks blue: Goethe saw it, and painters use it. The stronger the
 * color of a star, the more its shade leans the other way, at the same brightness. `share` is how
 * much of that light there is.
 */
export function shadeBeside(light: Rgb, share = 1): Rgb {
  const mean = luminance(light);
  const other = each((c) => Math.pow(mean / Math.max(light[c], 0.05), COLORED_SHADE * share));
  const own = luminance(other);
  return each((c) => other[c] / own);
}

/** The development of a picture from orbit, beside a star of this color or none. */
export function fromOrbit(star: Rgb | null): Development {
  const contrast = star ? ORBIT_CONTRAST : DARK_ORBIT_CONTRAST;
  return {
    contrast,
    colorfulness: 1 + (contrast - 1) * CONTRAST_COLORS,
    pivot: ORBIT_PIVOT,
    shade: star ? shadeBeside(star) : [1, 1, 1],
  };
}

/** Brightness by which the contrast goes. */
export function weigh(red: number, green: number, blue: number): number {
  return 0.25 * red + 0.6 * green + 0.15 * blue;
}

/** By how much each channel is raised or lowered at a brightness: contrast, and the tint of shade. */
export function gainAt(brightness: number, { contrast, pivot, shade }: Development): Rgb {
  const light = Math.max(brightness, 1e-5);
  const raised = Math.pow(light / pivot, contrast - 1);
  const lit = smoothstep(-1.2, 1.4, Math.log2(light / pivot));
  return each((c) => raised * lerp(shade[c], 1, lit));
}

/** Share of the brightest channel that is kept. It falls ever more slowly, so nothing burns out. */
export function shoulderAt(peak: number): number {
  const light = Math.max(peak, 1e-6);
  return (light < 0.5 ? light : 0.5 + (0.5 * (light - 0.5)) / (light + 0.05)) / light;
}

/** How far the brightest channel bleaches the others. Highlights lose color only near white. */
export function bleachAt(peak: number): number {
  return 0.42 * smoothstep(0.55, 6, peak);
}

/** The curve of a channel by itself. */
export function singleAt(light: number): number {
  return Math.min(lerp(light, 1 - Math.exp(-1.15 * light), smoothstep(0.35, 0.9, light)), 1);
}

/** Code of a screen, from 0 to 255, for light from 0 to 1. */
export function encode(value: number): number {
  return 255 * (value < 0.0031308 ? value * 12.92 : 1.055 * Math.pow(value, 1 / 2.4) - 0.055);
}

/** Colors on the screen, from 0 to 255, for light that has been multiplied by the exposure. */
export function develop(light: Rgb, development: Development): Rgb {
  const { colorfulness } = development;
  const brightness = weigh(...light);
  const gain = gainAt(brightness, development);
  const drawn = each(
    (c) => Math.max(brightness + (light[c] - brightness) * colorfulness, light[c] * 0.55) * gain[c],
  );
  const peak = Math.max(...drawn);
  const shoulder = shoulderAt(peak);
  const over = bleachAt(peak);
  const kept = (1 - OWN_SHARE) * shoulder * (1 - over);
  const white = (1 - OWN_SHARE) * shoulder * over * peak;
  return each((c) =>
    encode(Math.min(Math.max(drawn[c] * kept + white + OWN_SHARE * singleAt(drawn[c]), 0), 1)),
  );
}

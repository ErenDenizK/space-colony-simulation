/**
 * Turns light into the colors of a screen, for a very small planet.
 *
 * These are the exposure from orbit, the contrast, and the curve of the large picture
 * (`Stage.adapt` and `DEVELOP_FRAGMENT`), so that a planet has the same colors in both. Powers and
 * exponentials are looked up, because a picture asks for thousands of them.
 */

import { clamp, lerp, smoothstep } from '../../core/math.ts';
import type { Look, Rgb } from '../../view/look.ts';

const CONTRAST = 1.34;
const PIVOT = 0.22;
/** Contrast draws color out as well. */
const COLORFULNESS = 1 + (CONTRAST - 1) * 0.8;
/** Share of a lamp's color that an eye stops seeing, and how blue it finds the shade beside it. */
const ADAPTATION = 0.24;
const COLORED_SHADE = 0.4;

/** Entries of the tables, and the brightest light that they know. */
const SIZE = 1024;
const BRIGHTEST = 16;

const luminance = (c: Rgb): number => c[0] * 0.2126 + c[1] * 0.7152 + c[2] * 0.0722;

const each = (value: (channel: 0 | 1 | 2) => number): Rgb => [value(0), value(1), value(2)];

/** Light of the star as an eye in orbit sees it, which has got used to a part of its color. */
export function starlightOf({ star }: Look): Rgb {
  if (!star) return [0, 0, 0];
  const mean = luminance(star.color);
  return each(
    (c) =>
      star.irradiance * star.color[c] * Math.pow(mean / Math.max(star.color[c], 1e-6), ADAPTATION),
  );
}

/**
 * How far an eye in orbit opens for the lit side of a planet. `sine` is the height of the star over
 * the settlement. The large picture closes the eye further while the star climbs.
 */
export function exposureOf(
  { star, cloudWorld, cloud, ground, surfaceBar }: Look,
  sine: number,
): number {
  if (!star) return 1;
  const pale = 0.16 + (cloudWorld ? 0.32 : 0.5) * luminance(ground.plain) + 0.1 * ground.frost;
  const deck = cloudWorld ? 0 : smoothstep(0.35, 0.8, cloud.coverage);
  return (
    lerp(4, 6, smoothstep(0, 0.05, surfaceBar)) /
    Math.pow(star.irradiance * (0.35 + lerp(pale, 0.78, deck)), 0.85) /
    (1 + 0.8 * (cloudWorld ? 1 : deck) * smoothstep(0.35, 0.85, sine))
  );
}

export class Tone {
  /** By how much each channel is raised or lowered at a brightness: contrast, and the tint of shade. */
  private readonly gain = new Float32Array(SIZE * 3);
  /** The shoulder of the curve, over the brightest channel, and how far that one bleaches the rest. */
  private readonly shoulder = new Float32Array(SIZE);
  private readonly bleach = new Float32Array(SIZE);
  /** The curve of a single channel. */
  private readonly single = new Float32Array(SIZE);
  private readonly encoded = new Float32Array(SIZE);
  /** The last color that was developed, from 0 to 255. */
  red = 0;
  green = 0;
  blue = 0;

  constructor({ star }: Look) {
    const shade = star ? shadeBeside(star.color) : ([1, 1, 1] as const);
    for (let i = 0; i < SIZE; i += 1) {
      const share = i / (SIZE - 1);
      const light = Math.max(share * share * BRIGHTEST, 1e-5);
      const contrast = Math.pow(light / PIVOT, CONTRAST - 1);
      const lit = smoothstep(-1.2, 1.4, Math.log2(light / PIVOT));
      for (let c = 0; c < 3; c += 1) this.gain[i * 3 + c] = contrast * lerp(shade[c]!, 1, lit);
      const mapped = light < 0.5 ? light : 0.5 + (0.5 * (light - 0.5)) / (light + 0.05);
      this.shoulder[i] = mapped / light;
      this.bleach[i] = 0.42 * smoothstep(0.55, 6, light);
      this.single[i] = Math.min(
        lerp(light, 1 - Math.exp(-1.15 * light), smoothstep(0.35, 0.9, light)),
        1,
      );
      const value = share * share;
      this.encoded[i] =
        255 * (value < 0.0031308 ? value * 12.92 : 1.055 * Math.pow(value, 1 / 2.4) - 0.055);
    }
  }

  /** Develops light that has already been multiplied by the exposure. */
  develop(red: number, green: number, blue: number): void {
    const { gain, encoded } = this;
    const light = 0.25 * red + 0.6 * green + 0.15 * blue;
    const at = entryOf(light) * 3;
    const r = Math.max(light + (red - light) * COLORFULNESS, red * 0.55) * gain[at]!;
    const g = Math.max(light + (green - light) * COLORFULNESS, green * 0.55) * gain[at + 1]!;
    const b = Math.max(light + (blue - light) * COLORFULNESS, blue * 0.55) * gain[at + 2]!;
    const top = Math.max(r, g, b);
    const peak = entryOf(top);
    const over = this.bleach[peak]!;
    const kept = 0.75 * this.shoulder[peak]! * (1 - over);
    const white = 0.75 * this.shoulder[peak]! * over * top;
    this.red = encoded[shareOf(r * kept + white + 0.25 * this.single[entryOf(r)]!)]!;
    this.green = encoded[shareOf(g * kept + white + 0.25 * this.single[entryOf(g)]!)]!;
    this.blue = encoded[shareOf(b * kept + white + 0.25 * this.single[entryOf(b)]!)]!;
  }
}

/** Entry of a table for some light. Entries crowd where it is dark, as the steps of a screen do. */
function entryOf(light: number): number {
  return (Math.sqrt(Math.min(light, BRIGHTEST) / BRIGHTEST) * (SIZE - 1) + 0.5) | 0;
}

function shareOf(value: number): number {
  return (Math.sqrt(Math.min(value, 1)) * (SIZE - 1) + 0.5) | 0;
}

/** Next to colored light, gray shade leans to the other side, at the same brightness. */
function shadeBeside(light: Rgb): Rgb {
  const mean = luminance(light);
  const other = each((c) => Math.pow(mean / Math.max(light[c], 0.05), COLORED_SHADE));
  const own = luminance(other);
  return each((c) => clamp(other[c] / own, 0, 4));
}

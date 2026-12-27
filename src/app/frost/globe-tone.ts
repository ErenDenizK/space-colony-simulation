/**
 * Turns light into the colors of a screen, for a very small planet.
 *
 * This is the curve of the large picture (`develop.ts`), so that a planet has the same colors in
 * both. Powers and exponentials are looked up, because a picture asks for thousands of them.
 */

import {
  bleachAt,
  CONTRAST_COLORS,
  encode,
  fromOrbit,
  gainAt,
  ORBIT_CONTRAST,
  shoulderAt,
  singleAt,
  weigh,
} from '../../view/develop.ts';
import type { Look } from '../../view/look.ts';

const COLORFULNESS = 1 + (ORBIT_CONTRAST - 1) * CONTRAST_COLORS;

/** Entries of the tables, and the brightest light that they know. */
const SIZE = 1024;
const BRIGHTEST = 16;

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
    // Where no star shines, the large picture has less contrast than this.
    const development = { ...fromOrbit(star?.color ?? null), contrast: ORBIT_CONTRAST };
    for (let i = 0; i < SIZE; i += 1) {
      const share = i / (SIZE - 1);
      const light = Math.max(share * share * BRIGHTEST, 1e-5);
      this.gain.set(gainAt(light, development), i * 3);
      this.shoulder[i] = shoulderAt(light);
      this.bleach[i] = bleachAt(light);
      this.single[i] = singleAt(light);
      this.encoded[i] = encode(share * share);
    }
  }

  /** Develops light that has already been multiplied by the exposure. */
  develop(red: number, green: number, blue: number): void {
    const { gain, encoded } = this;
    const light = weigh(red, green, blue);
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

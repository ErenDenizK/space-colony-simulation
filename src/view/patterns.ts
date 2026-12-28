/**
 * The two patterns that every world shares: the block of noise that the shaders read, and the short
 * waves of a sea. Together they take over half a second, so the page has them made by a worker and
 * hands them in here. Whoever asks before that, such as a tool, makes them on the spot.
 */

import { DataUtils } from 'three';
import { buildChop } from './sea.ts';
import { buildNoiseBlock } from './world.ts';

/** One size of the short waves, in the half numbers that the graphics card wants. */
export interface ChopImage {
  data: Uint16Array<ArrayBuffer>;
  width: number;
  height: number;
}

export interface Patterns {
  noise: Uint8Array<ArrayBuffer>;
  chop: ChopImage[];
}

/** Places along each side of the block of noise. */
export const NOISE_SIDE = 64;

let noise: Patterns['noise'] | null = null;
let chop: Patterns['chop'] | null = null;

/** The block that every shader reads. Whoever needs the same places on the processor asks here too. */
export function noiseBlock(): Patterns['noise'] {
  return (noise ??= buildNoiseBlock(NOISE_SIDE));
}

/** The short waves, the finest first. */
export function chopImages(): Patterns['chop'] {
  return (chop ??= buildChop().map(({ size, data }) => ({
    data: Uint16Array.from(data, (value) => DataUtils.toHalfFloat(value)),
    width: size,
    height: size,
  })));
}

/** Takes what a worker has made, so that nothing here has to. */
export function takePatterns(made: Patterns): void {
  noise ??= made.noise;
  chop ??= made.chop;
}

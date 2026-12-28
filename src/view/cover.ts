/**
 * How deep loose ground lies over the rock, for the processor. The graphics card finds out for each
 * texel of the ground where plates of rock look out, see `shaders/middle.ts`. Whoever lays pieces of
 * these plates beside them has to know the same places.
 */

import { cutAt } from './shaders/cut.ts';
import { noiseBlock } from './patterns.ts';

/** Texels along each side of the block of noise, and of its first smaller copy, which the shader reads. */
const FULL = 64;
const HALF = FULL / 2;

/** With less bare rock than this in the open ground, no plate is large enough to break apart. */
const LEAST_SHARE = 0.02;

/** That copy, with two of the four numbers of each texel, from 0 to 1. */
let copy: Float32Array | null = null;
function smaller(): Float32Array {
  if (copy) return copy;
  const block = noiseBlock();
  copy = new Float32Array(HALF ** 3 * 2);
  for (let z = 0; z < FULL; z += 1)
    for (let y = 0; y < FULL; y += 1)
      for (let x = 0; x < FULL; x += 1) {
        const from = ((z * FULL + y) * FULL + x) * 4;
        const to = (((z >> 1) * HALF + (y >> 1)) * HALF + (x >> 1)) * 2;
        copy[to]! += block[from]! / (8 * 255);
        copy[to + 1]! += block[from + 1]! / (8 * 255);
      }
  return copy;
}

/** Reads it as the card does: mixed from the eight texels around a place, and without an end. */
function read(place: readonly number[], channel: 0 | 1): number {
  const texels = smaller();
  const at = place.map((value) => value * HALF - 0.5);
  const low = at.map(Math.floor);
  let sum = 0;
  for (let corner = 0; corner < 8; corner += 1) {
    let weight = 1;
    let index = 0;
    for (let axis = 2; axis >= 0; axis -= 1) {
      const up = (corner >> axis) & 1;
      const part = at[axis]! - low[axis]!;
      weight *= up ? part : 1 - part;
      index = index * HALF + ((((low[axis]! + up) % HALF) + HALF) % HALF);
    }
    sum += weight * texels[index * 2 + channel]!;
  }
  return sum;
}

/**
 * How much the rock stands out at a place: about 0 at the edge of an outcrop, more on it, and less
 * around it. `lots` is where this world begins in the noise, and `share` how much of the open ground
 * is rock. The same as `depthOf(share) - depthAt(at)` in the shader.
 */
export function outcropAt(
  lots: readonly [number, number, number],
  share: number,
): (x: number, z: number) => number {
  if (share < LEAST_SHARE) return () => -9;
  const most = (share - 0.5) * 1.15 - 0.1 * (0.5 - share);
  const noise = (x: number, z: number, channel: 0 | 1): number =>
    read(
      cutAt(x, z).map((value, i) => value + lots[i]!),
      channel,
    ) - 0.5;
  return (x, z) => {
    const bentX = x + 7 * Math.sin(z / 31 + 1.4 * Math.sin(x / 53));
    const bentZ = z + 7 * Math.sin(x / 37 + 1.6 * Math.sin(z / 47));
    const depth =
      1.3 * noise(x / 171 + 2, z / 171 + 2, 0) + 0.62 * noise(bentX / 47 + 9, bentZ / 47 + 9, 1);
    return most - depth;
  };
}

/** The ground belongs to the core, so that the rules and the picture know the same land. */

import { Noise } from '../core/land/noise.ts';

export * from '../core/land/noise.ts';

/** Four kinds of smooth noise in one repeating block, from 0 to 1 with an even spread. */
export function buildNoiseBlock(size: number): Uint8Array<ArrayBuffer> {
  const a = new Noise('block', 1);
  const b = new Noise('block', 2);
  const values = [0, 1, 2, 3].map(() => new Float32Array(size * size * size));
  let at = 0;
  for (let z = 0; z < size; z += 1)
    for (let y = 0; y < size; y += 1)
      for (let x = 0; x < size; x += 1) {
        const u = x / size;
        const v = y / size;
        const w = z / size;
        const n = (noise: Noise, f: number, shift: number): number =>
          noise.value(u * f + shift, v * f, w * f, f);
        values[0]![at] = n(a, 4, 0) + 0.5 * n(b, 8, 0) + 0.28 * n(a, 16, 0) + 0.12 * n(b, 32, 0);
        values[1]![at] = n(b, 5, 0) + 0.55 * n(a, 10, 0) + 0.3 * n(b, 20, 0);
        values[2]![at] =
          Math.abs(n(a, 6, 0)) + 0.5 * Math.abs(n(b, 12, 0)) + 0.25 * Math.abs(n(a, 24, 0));
        values[3]![at] = n(a, 9, 0) + 0.5 * n(b, 18, 0);
        at += 1;
      }
  const block = new Uint8Array(size * size * size * 4);
  values.forEach((channel, c) => {
    // Ranks instead of raw values, so that a threshold of 0.3 always covers 30 percent.
    const order = Float32Array.from(channel).sort();
    const last = order.length - 1;
    for (let i = 0; i < channel.length; i += 1) {
      const value = channel[i]!;
      let low = 0;
      let high = last;
      while (low < high) {
        const middle = (low + high) >> 1;
        if (order[middle]! < value) low = middle + 1;
        else high = middle;
      }
      block[i * 4 + c] = Math.round((low / last) * 255);
    }
  });
  return block;
}

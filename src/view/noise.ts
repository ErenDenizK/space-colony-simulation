/** Smooth noise for terrain and air, with its slope. The picture alone uses it, never the simulation. */

import { RandomStream, type KeyPart } from '../core/random.ts';

/** Twelve edge directions of a cube, padded to sixteen, as in Perlin's improved noise. */
const GRADIENTS = new Float64Array(
  [
    [1, 1, 0],
    [-1, 1, 0],
    [1, -1, 0],
    [-1, -1, 0],
    [1, 0, 1],
    [-1, 0, 1],
    [1, 0, -1],
    [-1, 0, -1],
    [0, 1, 1],
    [0, -1, 1],
    [0, 1, -1],
    [0, -1, -1],
    [1, 1, 0],
    [-1, 1, 0],
    [0, -1, 1],
    [0, -1, -1],
  ].flat(),
);

/** Gradient noise in three dimensions. Values stay within about -1 to 1. */
export class Noise {
  private readonly table = new Uint8Array(512);
  /** Slope at the last sampled point. Read it right after `sample`. */
  dx = 0;
  dy = 0;
  dz = 0;

  constructor(...key: KeyPart[]) {
    const random = new RandomStream('noise', ...key);
    const order = Array.from({ length: 256 }, (_, i) => i);
    for (let i = 255; i > 0; i -= 1) {
      const j = random.integer(0, i);
      const swap = order[i]!;
      order[i] = order[j]!;
      order[j] = swap;
    }
    for (let i = 0; i < 512; i += 1) this.table[i] = order[i & 255]!;
  }

  /** The same number as `sample`, without the slope, for about half the work. */
  value(x: number, y: number, z: number, period = 256): number {
    const t = this.table;
    const g = GRADIENTS;
    const fx = Math.floor(x);
    const fy = Math.floor(y);
    const fz = Math.floor(z);
    const rx = x - fx;
    const ry = y - fy;
    const rz = z - fz;
    const wrap = (value: number): number => (((value % period) + period) % period) & 255;
    const x0 = period === 256 ? fx & 255 : wrap(fx);
    const y0 = period === 256 ? fy & 255 : wrap(fy);
    const z0 = period === 256 ? fz & 255 : wrap(fz);
    const x1 = period === 256 ? (x0 + 1) & 255 : wrap(fx + 1);
    const y1 = period === 256 ? (y0 + 1) & 255 : wrap(fy + 1);
    const z1 = period === 256 ? (z0 + 1) & 255 : wrap(fz + 1);

    const a = t[x0]!;
    const b = t[x1]!;
    const aa = t[a + y0]!;
    const ab = t[a + y1]!;
    const ba = t[b + y0]!;
    const bb = t[b + y1]!;
    const g000 = (t[aa + z0]! & 15) * 3;
    const g100 = (t[ba + z0]! & 15) * 3;
    const g010 = (t[ab + z0]! & 15) * 3;
    const g110 = (t[bb + z0]! & 15) * 3;
    const g001 = (t[aa + z1]! & 15) * 3;
    const g101 = (t[ba + z1]! & 15) * 3;
    const g011 = (t[ab + z1]! & 15) * 3;
    const g111 = (t[bb + z1]! & 15) * 3;

    const sx = rx - 1;
    const sy = ry - 1;
    const sz = rz - 1;
    const v000 = g[g000]! * rx + g[g000 + 1]! * ry + g[g000 + 2]! * rz;
    const v100 = g[g100]! * sx + g[g100 + 1]! * ry + g[g100 + 2]! * rz;
    const v010 = g[g010]! * rx + g[g010 + 1]! * sy + g[g010 + 2]! * rz;
    const v110 = g[g110]! * sx + g[g110 + 1]! * sy + g[g110 + 2]! * rz;
    const v001 = g[g001]! * rx + g[g001 + 1]! * ry + g[g001 + 2]! * sz;
    const v101 = g[g101]! * sx + g[g101 + 1]! * ry + g[g101 + 2]! * sz;
    const v011 = g[g011]! * rx + g[g011 + 1]! * sy + g[g011 + 2]! * sz;
    const v111 = g[g111]! * sx + g[g111 + 1]! * sy + g[g111 + 2]! * sz;

    const u = rx * rx * rx * (rx * (rx * 6 - 15) + 10);
    const v = ry * ry * ry * (ry * (ry * 6 - 15) + 10);
    const w = rz * rz * rz * (rz * (rz * 6 - 15) + 10);

    const k1 = v100 - v000;
    const k2 = v010 - v000;
    const k3 = v001 - v000;
    const k4 = v000 - v100 - v010 + v110;
    const k5 = v000 - v010 - v001 + v011;
    const k6 = v000 - v100 - v001 + v101;
    const k7 = -v000 + v100 + v010 - v110 + v001 - v101 - v011 + v111;
    return v000 + u * k1 + v * k2 + w * k3 + u * v * k4 + v * w * k5 + u * w * k6 + u * v * w * k7;
  }

  /** Returns the noise at a point. With a `period`, the pattern repeats after that many cells. */
  sample(x: number, y: number, z: number, period = 256): number {
    const t = this.table;
    const g = GRADIENTS;
    const fx = Math.floor(x);
    const fy = Math.floor(y);
    const fz = Math.floor(z);
    const rx = x - fx;
    const ry = y - fy;
    const rz = z - fz;
    const wrap = (value: number): number => (((value % period) + period) % period) & 255;
    const x0 = period === 256 ? fx & 255 : wrap(fx);
    const y0 = period === 256 ? fy & 255 : wrap(fy);
    const z0 = period === 256 ? fz & 255 : wrap(fz);
    const x1 = period === 256 ? (x0 + 1) & 255 : wrap(fx + 1);
    const y1 = period === 256 ? (y0 + 1) & 255 : wrap(fy + 1);
    const z1 = period === 256 ? (z0 + 1) & 255 : wrap(fz + 1);

    const a = t[x0]!;
    const b = t[x1]!;
    const aa = t[a + y0]!;
    const ab = t[a + y1]!;
    const ba = t[b + y0]!;
    const bb = t[b + y1]!;
    const g000 = (t[aa + z0]! & 15) * 3;
    const g100 = (t[ba + z0]! & 15) * 3;
    const g010 = (t[ab + z0]! & 15) * 3;
    const g110 = (t[bb + z0]! & 15) * 3;
    const g001 = (t[aa + z1]! & 15) * 3;
    const g101 = (t[ba + z1]! & 15) * 3;
    const g011 = (t[ab + z1]! & 15) * 3;
    const g111 = (t[bb + z1]! & 15) * 3;

    const sx = rx - 1;
    const sy = ry - 1;
    const sz = rz - 1;
    const v000 = g[g000]! * rx + g[g000 + 1]! * ry + g[g000 + 2]! * rz;
    const v100 = g[g100]! * sx + g[g100 + 1]! * ry + g[g100 + 2]! * rz;
    const v010 = g[g010]! * rx + g[g010 + 1]! * sy + g[g010 + 2]! * rz;
    const v110 = g[g110]! * sx + g[g110 + 1]! * sy + g[g110 + 2]! * rz;
    const v001 = g[g001]! * rx + g[g001 + 1]! * ry + g[g001 + 2]! * sz;
    const v101 = g[g101]! * sx + g[g101 + 1]! * ry + g[g101 + 2]! * sz;
    const v011 = g[g011]! * rx + g[g011 + 1]! * sy + g[g011 + 2]! * sz;
    const v111 = g[g111]! * sx + g[g111 + 1]! * sy + g[g111 + 2]! * sz;

    const u = rx * rx * rx * (rx * (rx * 6 - 15) + 10);
    const v = ry * ry * ry * (ry * (ry * 6 - 15) + 10);
    const w = rz * rz * rz * (rz * (rz * 6 - 15) + 10);
    const du = 30 * rx * rx * (rx * (rx - 2) + 1);
    const dv = 30 * ry * ry * (ry * (ry - 2) + 1);
    const dw = 30 * rz * rz * (rz * (rz - 2) + 1);

    const k1 = v100 - v000;
    const k2 = v010 - v000;
    const k3 = v001 - v000;
    const k4 = v000 - v100 - v010 + v110;
    const k5 = v000 - v010 - v001 + v011;
    const k6 = v000 - v100 - v001 + v101;
    const k7 = -v000 + v100 + v010 - v110 + v001 - v101 - v011 + v111;

    const blend = (i: number): number => {
      const c000 = g[g000 + i]!;
      const c100 = g[g100 + i]!;
      const c010 = g[g010 + i]!;
      const c110 = g[g110 + i]!;
      const c001 = g[g001 + i]!;
      const c101 = g[g101 + i]!;
      const c011 = g[g011 + i]!;
      const c111 = g[g111 + i]!;
      const low = c000 + u * (c100 - c000) + v * (c010 - c000 + u * (c000 - c100 - c010 + c110));
      const high = c001 + u * (c101 - c001) + v * (c011 - c001 + u * (c001 - c101 - c011 + c111));
      return low + w * (high - low);
    };
    this.dx = blend(0) + du * (k1 + v * k4 + w * k6 + v * w * k7);
    this.dy = blend(1) + dv * (k2 + u * k4 + w * k5 + u * w * k7);
    this.dz = blend(2) + dw * (k3 + v * k5 + u * k6 + u * v * k7);
    return v000 + u * k1 + v * k2 + w * k3 + u * v * k4 + v * w * k5 + u * w * k6 + u * v * w * k7;
  }
}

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

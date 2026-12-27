import { describe, expect, it } from 'vitest';
import { PRESETS } from '../../src/core/planet/presets.ts';
import {
  CUT,
  cutAround,
  cutAt,
  cutGently,
  cutThrough,
  lotsOf,
} from '../../src/view/shaders/cut.ts';
import { buildNoiseBlock } from '../../src/view/world.ts';
import { shaderFunctions } from './glsl.ts';

const SIZE = 64;
const block = buildNoiseBlock(SIZE);

type Place = [x: number, y: number, z: number];

/** The first kind of noise at a place in the block, as a card reads it. */
function noiseAt(place: Place): number {
  const cells = place.map((value) => value * SIZE - 0.5);
  const from = cells.map(Math.floor);
  let sum = 0;
  for (let corner = 0; corner < 8; corner += 1) {
    let weight = 1;
    let index = 0;
    for (let axis = 2; axis >= 0; axis -= 1) {
      const step = (corner >> axis) & 1;
      const share = cells[axis]! - from[axis]!;
      weight *= step ? share : 1 - share;
      index = index * SIZE + ((((from[axis]! + step) % SIZE) + SIZE) % SIZE);
    }
    sum += weight * block[index * 4]!;
  }
  return sum;
}

/** Samples along each period, samples along each side of the picture, and of the piece that is looked for. */
const FINE = 12;
const WIDE = 12 * FINE;
const PIECE = 4 * FINE;

/**
 * How well a piece of a picture, four periods wide, fits anywhere else in it, from 0 to 1. The picture is
 * twelve periods wide. Where it returns, that is 1. By chance alone it is about 0.3.
 */
function returns(cut: (x: number, y: number) => Place): number {
  const picture = Float32Array.from({ length: WIDE * WIDE }, (_, i) =>
    noiseAt(cut((i % WIDE) / FINE + 0.013, Math.floor(i / WIDE) / FINE + 0.021)),
  );
  const fit = (x: number, y: number): number => {
    let [a, b, aa, bb, ab, n] = [0, 0, 0, 0, 0, 0];
    for (let v = 0; v < PIECE; v += 2)
      for (let u = v % 4 ? 1 : 0; u < PIECE; u += 2) {
        const here = picture[v * WIDE + u]!;
        const there = picture[(y + v) * WIDE + x + u]!;
        a += here;
        b += there;
        aa += here * here;
        bb += there * there;
        ab += here * there;
        n += 1;
      }
    return (n * ab - a * b) / Math.sqrt((n * aa - a * a) * (n * bb - b * b));
  };
  let most = 0;
  for (let y = 0; y <= WIDE - PIECE; y += 1)
    for (let x = 0; x <= WIDE - PIECE; x += 1)
      if (Math.hypot(x, y) > 0.7 * FINE) most = Math.max(most, fit(x, y));
  return most;
}

describe('a pattern cut out of the block of noise', () => {
  it('returns as a whole where the third coordinate stays the same', () => {
    expect(returns((x, y) => [x, 0.31, y])).toBeGreaterThan(0.99);
    // A slanted plane alone would nearly do so as well.
    const flat = returns((x, y) => [0.8507 * x - 0.1746 * y, 0.9432 * y, 0.5257 * x + 0.2826 * y]);
    expect(flat).toBeGreaterThan(0.9);
  });

  it('does not return where the plane rises and falls', () => {
    expect(returns(cutAt)).toBeLessThan(0.35);
  });

  it('is cut in the same way by the shader', () => {
    const names = ['riseAt', 'cutAt', 'cutAround', 'cutThrough', 'cutGently'];
    const shader = shaderFunctions(CUT, names, { uLots: ['vec3', [0, 0, 0]] });
    for (let i = 0; i < 60; i += 1) {
      const [x, y, z] = [31.7 * Math.sin(i), 0.37 * i, 58.3 * Math.cos(2.1 * i)];
      for (const [there, here] of [
        [shader.cutAt!([x, y]), cutAt(x, y)],
        [shader.cutAround!([x, y], 184), cutAround(x, y, 184)],
        [shader.cutThrough!([x, y, z]), cutThrough(x, y, z)],
        [shader.cutGently!([x, y, z]), cutGently(x, y, z)],
      ] as [number[], Place][])
        here.forEach((value, axis) => expect(there[axis]).toBeCloseTo(value, 5));
    }
  });

  it('draws nothing out to more than about one and a half times its length for the relief', () => {
    let least = Infinity;
    for (let i = 0; i < 1500; i += 1) {
      const place = [37 * Math.sin(1.1 * i), 29 * Math.cos(0.7 * i), 41 * Math.sin(0.37 * i + 1)];
      const from = cutGently(place[0]!, place[1]!, place[2]!);
      for (let k = 0; k < 60; k += 1) {
        const z = 1 - (2 * (k + 0.5)) / 60;
        const flat = Math.sqrt(1 - z * z);
        const way = [flat * Math.cos(2.4 * k), flat * Math.sin(2.4 * k), z];
        const to = place.map((value, axis) => value + 1e-4 * way[axis]!);
        const there = cutGently(to[0]!, to[1]!, to[2]!);
        const moved = Math.hypot(...there.map((value, axis) => value - from[axis]!)) / 1e-4;
        least = Math.min(least, moved);
      }
    }
    expect(1 / least).toBeLessThan(1.6);
  });

  it('begins somewhere else on every world', () => {
    const begins = PRESETS.map(({ id }) => lotsOf(id));
    for (const [i, one] of begins.entries()) {
      expect(lotsOf(PRESETS[i]!.id)).toEqual(one);
      for (const lot of one) expect(lot >= 0 && lot < 1).toBe(true);
      // The block of noise returns after its own width, so far apart is half of it at most.
      for (const other of begins.slice(i + 1)) {
        const apart = one.map((lot, axis) => 0.5 - Math.abs(Math.abs(lot - other[axis]!) - 0.5));
        expect(Math.hypot(...apart)).toBeGreaterThan(0.1);
      }
    }
  });

  it('begins again without a jump where a pattern that moves begins its way again', () => {
    for (const around of [184, 1610, 5600]) {
      for (const [x, y] of [
        [0.3, 7.7],
        [55.1, 102.9],
        [150.4, 20.2],
      ] as const)
        for (const [right, down] of [
          [around, 0],
          [0, around],
        ] as const) {
          const from = cutAround(x, y, around);
          cutAround(x + right, y + down, around).forEach((value, axis) => {
            const widths = value - from[axis]!;
            expect(Math.abs(widths - Math.round(widths))).toBeLessThan(1e-6);
          });
        }
      expect(returns((x, y) => cutAround(x, y, around))).toBeLessThan(0.35);
    }
  });

  it('does not return on the ground of a planet, wherever a town lies on it', () => {
    // East is one of the axes of the planet, and a plain read returns along it.
    const ground = (latitude: number) => (x: number, y: number) =>
      [40 + y * Math.sin(latitude), 70 - y * Math.cos(latitude), -x] as const;
    const plain = ground(0.7);
    expect(returns((x, y) => [...plain(x, y)])).toBeGreaterThan(0.99);
    for (const latitude of [-0.8, 0, 0.7, 1.4]) {
      const at = ground(latitude);
      expect(
        returns((x, y) => cutThrough(...at(x, y))),
        `${latitude}`,
      ).toBeLessThan(0.37);
      expect(
        returns((x, y) => cutGently(...at(x, y))),
        `${latitude}, gently`,
      ).toBeLessThan(0.75);
    }
  });
});

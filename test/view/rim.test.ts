import { describe, expect, it } from 'vitest';
import { derivePlanet } from '../../src/core/planet/physics.ts';
import { createLook, type Look } from '../../src/view/look.ts';
import {
  NOT_THINNED,
  placesAround,
  sheetGrazed,
  sunk,
  sunkClouds,
  surfaceHeights,
  thinnest,
  thinningAt,
} from '../../src/view/rim.ts';
import { AIR_FRAGMENT } from '../../src/view/shaders/passes.ts';
import { planetNamed } from '../../tools/look/from-orbit.ts';

const lookOf = (name: string): Look => {
  const planet = planetNamed(name);
  return createLook(planet, derivePlanet(planet.parameters));
};
const WORLDS = ['maren', 'titan', 'venus', 'undine', 'trappist-1e', 'mars', 'r14', 'r18', 'r19'];
const LOOKS = new Map(WORLDS.map((name) => [name, lookOf(name)]));
/** Heights as they were measured on these worlds: a land with hills, and a sea that lies high. */
const SURFACES = [
  { mean: 171, high: 752 },
  { mean: 680, high: 680 },
];

describe('air that is seen from space', () => {
  it('is as deep as from the ground for every eye within it', () => {
    for (const look of LOOKS.values())
      for (const altitude of [2, 300, look.airTop, 1.2 * look.airTop])
        expect(thinningAt(altitude, look, SURFACES[0]!)).toEqual(NOT_THINNED);
  });

  it('reaches less far around small planets, and a thick air still stands out', () => {
    for (const [name, look] of LOOKS) {
      const before = look.gas.scaleHeight / look.radius;
      const after = before / thinnest(look);
      expect(after, name).toBeLessThanOrEqual(before);
      expect(after, name).toBeLessThan(0.019);
    }
    const heightOf = (name: string): number => {
      const look = LOOKS.get(name)!;
      return look.gas.scaleHeight / look.radius / thinnest(look);
    };
    expect(heightOf('titan')).toBeGreaterThan(heightOf('maren'));
    expect(heightOf('maren')).toBeGreaterThan(heightOf('mars'));
  });

  it('sinks without a jump while the eye rises, and nothing passes through the land', () => {
    for (const [name, look] of LOOKS)
      for (const surface of SURFACES) {
        let last = sunkClouds(look.cloud, NOT_THINNED, surface);
        let times = 1;
        // Each step is a hundredth higher than the one before, as on about a picture of the way.
        for (let altitude = look.airTop; altitude < 4 * look.radius; altitude *= 1.01) {
          const thinning = thinningAt(altitude, look, surface);
          expect(thinning[0], name).toBeGreaterThanOrEqual(times);
          expect(thinning[0] - times, name).toBeLessThan(0.05);
          times = thinning[0];
          const clouds = sunkClouds(look.cloud, thinning, surface);
          expect(Math.abs(clouds.base - last.base), name).toBeLessThan(0.03 * look.gas.scaleHeight);
          expect(clouds.top, name).toBeGreaterThan(clouds.base);
          expect(clouds.base, name).toBeGreaterThanOrEqual(Math.min(look.cloud.base, surface.high));
          last = clouds;
        }
        expect(times, name).toBeCloseTo(thinnest(look), 5);
      }
  });

  it('stays on the ground that it sinks to, and keeps its order', () => {
    for (const look of LOOKS.values())
      for (const surface of SURFACES) {
        const thinning = thinningAt(4 * look.radius, look, surface);
        expect(sunk(surface.mean, thinning)).toBeCloseTo(surface.mean, 6);
        const heights = look.shells.map(({ height }) => sunk(height, thinning));
        for (const [i, height] of heights.entries())
          expect(height).toBeLessThanOrEqual(look.shells[i]!.height);
        expect([...heights].sort((a, b) => a - b)).toEqual(heights);
      }
  });

  it('holds as much over each place as before', () => {
    const { gas } = LOOKS.get('maren')!;
    const surface = SURFACES[0]!;
    const [times, shift] = thinningAt(1e6, LOOKS.get('maren')!, surface);
    const column = (dense: (height: number) => number): number => {
      let sum = 0;
      for (let height = surface.mean; height < 20 * gas.scaleHeight; height += 1)
        sum += dense(height);
      return sum;
    };
    const before = column((height) => Math.exp(-height / gas.scaleHeight));
    const after = column((height) => times * Math.exp((shift - height * times) / gas.scaleHeight));
    expect(after / before).toBeCloseTo(1, 2);
  });
});

describe('haze beside a planet', () => {
  /** Optical depth from space to the lowest point of a ray that just misses the ground. */
  const hidingAt = ({ gas, haze, radius }: Look): number => {
    const way = (c: 0 | 1 | 2): number =>
      gas.extinction[c] * Math.sqrt(gas.scaleHeight) +
      haze.extinction[c] * Math.sqrt(haze.scaleHeight);
    return Math.sqrt((Math.PI / 2) * radius) * Math.min(way(0), way(1), way(2));
  };

  it('hides what lies behind the horizon only where it is as thick as on Titan', () => {
    // Between 3 and 6, the shader begins to end such rays early, or the horizon shows as a line.
    expect(hidingAt(LOOKS.get('titan')!)).toBeGreaterThan(6);
    for (const name of ['maren', 'undine', 'trappist-1e', 'r14', 'r18', 'r19'])
      expect(hidingAt(LOOKS.get(name)!), name).toBeLessThan(3.5);
  });
});

describe('a sheet of haze that a ray grazes', () => {
  it('is as bright as the exact sum along the ray', () => {
    // At a depth of x widths, the ray rises above its lowest point with the square of the way.
    const exact = (x: number): number => {
      let sum = 0;
      const step = 0.002;
      for (let way = step / 2; way < 12; way += step)
        sum += Math.exp(-((way * way - x) ** 2)) * step;
      return sum;
    };
    const factor = exact(0) / sheetGrazed(0);
    for (let x = -3; x <= 30; x += 0.25)
      expect(Math.abs(exact(x) / factor - sheetGrazed(x)), `at ${x}`).toBeLessThan(0.05);
  });

  it('is nowhere so sudden that it looks like a line', () => {
    let most = 0;
    let step = 0;
    for (let x = -4; x < 8; x += 0.1) {
      most = Math.max(most, sheetGrazed(x));
      step = Math.max(step, Math.abs(sheetGrazed(x + 0.1) - sheetGrazed(x)));
    }
    expect(step / most).toBeLessThan(0.1);
  });

  it('is drawn with the same numbers', () => {
    expect(AIR_FRAGMENT).toContain('graze = x - 0.435');
    expect(AIR_FRAGMENT).toContain('graze * graze + 0.385');
    expect(AIR_FRAGMENT).not.toContain('undefined');
  });
});

describe('the height of a surface', () => {
  it('is measured at places all over the planet', () => {
    const places = [...placesAround(2000)];
    for (const axis of [0, 1, 2] as const) {
      const mean = places.reduce((sum, place) => sum + place[axis], 0) / places.length;
      expect(Math.abs(mean)).toBeLessThan(0.01);
    }
    for (const place of places) expect(Math.hypot(...place)).toBeCloseTo(1, 9);
  });

  it('leaves out only the highest peaks', () => {
    const heights = Array.from({ length: 1001 }, (_, i) => (i * 3) % 1001);
    expect(surfaceHeights(heights)).toEqual({ mean: 500, high: 990 });
  });
});

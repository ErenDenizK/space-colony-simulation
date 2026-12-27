import { describe, expect, it } from 'vitest';
import { derivePlanet } from '../../src/core/planet/physics.ts';
import { RandomStream } from '../../src/core/random.ts';
import { buildCloudMap, type CloudMap } from '../../src/view/clouds.ts';
import { createLook, type Look } from '../../src/view/look.ts';
import { MAPPED, SIZES, WEATHER_MAP_FRAGMENT } from '../../src/view/shaders/weather-map.ts';
import { frameAt } from '../../src/view/terrain.ts';
import { NOISE_TEXELS, noiseLevels, SPREAD, spreadAt } from '../../src/view/weather-map.ts';
import { buildNoiseBlock } from '../../src/view/world.ts';
import { planetNamed } from '../../tools/look/from-orbit.ts';

/** The channel of the noise that the map reads, and its coarser copies. */
const noise = coarserCopies(buildNoiseBlock(NOISE_TEXELS), 3, 4);

function coarserCopies(block: Uint8Array, channel: number, count: number): Float32Array[] {
  const copies = [
    Float32Array.from({ length: block.length / 4 }, (_, i) => block[i * 4 + channel]! / 255),
  ];
  for (let size = NOISE_TEXELS / 2; copies.length < count; size /= 2) {
    const finer = copies.at(-1)!;
    const copy = new Float32Array(size ** 3);
    for (let i = 0; i < copy.length; i += 1) {
      const [x, y, z] = [i % size, Math.floor(i / size) % size, Math.floor(i / size ** 2)];
      for (let k = 0; k < 8; k += 1)
        copy[i]! +=
          finer[
            ((z * 2 + (k >> 2)) * size * 2 + y * 2 + ((k >> 1) & 1)) * size * 2 + x * 2 + (k & 1)
          ]! / 8;
    }
    copies.push(copy);
  }
  return copies;
}

/** Reads the noise between its texels, as the card does. */
function noiseAt(level: number, at: readonly number[]): number {
  const lower = Math.floor(level);
  let sum = 0;
  for (const [copy, share] of [
    [lower, 1 - (level - lower)],
    [lower + 1, level - lower],
  ] as const) {
    if (share === 0) continue;
    const size = NOISE_TEXELS / 2 ** copy;
    const places = at.map((v) => (v - Math.floor(v)) * size - 0.5 + size);
    for (let k = 0; k < 8; k += 1) {
      let weight = share;
      let index = 0;
      for (const axis of [2, 1, 0]) {
        const place = places[axis]!;
        const next = (k >> axis) & 1;
        const between = place - Math.floor(place);
        weight *= next ? between : 1 - between;
        index = index * size + ((Math.floor(place) + next) % size);
      }
      sum += weight * noise[copy]![index]!;
    }
  }
  return sum;
}

function normalOf(rank: number): number {
  const x = Math.min(Math.max(2 * rank - 1, -0.9995), 0.9995);
  const l = Math.log(1 - x * x);
  const t = 2 / (Math.PI * MAPPED.winitzki) + 0.5 * l;
  return Math.sign(x) * Math.sqrt(2 * (Math.sqrt(t * t - l / MAPPED.winitzki) - t));
}

function rankOf(normal: number): number {
  const x = 0.5 * normal * normal;
  const a = MAPPED.winitzki * x;
  return (
    0.5 + 0.5 * Math.sign(normal) * Math.sqrt(1 - Math.exp((-x * (4 / Math.PI + a)) / (1 + a)))
  );
}

const mapped = (name: string): { look: Look; clouds: CloudMap } => {
  const planet = planetNamed(name);
  const look = createLook(planet, derivePlanet(planet.parameters));
  // Where the town lies only turns the map.
  const frame = frameAt([1, 0, 0], look.radius);
  return { look, clouds: buildCloudMap(look, planet.parameters, frame)! };
};

describe('the weather of a planet in every size', () => {
  it('turns ranks into normal values and back', () => {
    for (const rank of [0.001, 0.1, 0.5, 0.77, 0.999])
      expect(rankOf(normalOf(rank))).toBeCloseTo(rank, 6);
    // The approximation is good: these are the real ones.
    expect(normalOf(0.975)).toBeCloseTo(1.96, 2);
    expect(rankOf(1)).toBeCloseTo(0.8413, 3);
    expect(WEATHER_MAP_FRAGMENT).toContain(
      'return 0.5 + 0.5 * sign(normal) * sqrt(1.0 - exp(-x * (4.0 / PI + a) / (1.0 + a)));',
    );
    expect(WEATHER_MAP_FRAGMENT).toContain(
      `return sign(x) * sqrt(2.0 * (sqrt(t * t - l / ${MAPPED.winitzki}) - t));`,
    );
  });

  it('knows how far the noise spreads at each level of detail', () => {
    SPREAD.forEach((spread, i) => {
      const random = new RandomStream('spread');
      let squares = 0;
      for (let k = 0; k < 20_000; k += 1)
        squares +=
          normalOf(noiseAt(i / 2, [random.uniform(), random.uniform(), random.uniform()])) ** 2;
      expect(Math.sqrt(squares / 20_000)).toBeCloseTo(spread, 1.7);
    });
  });

  it('takes the noise about as fine as its own texels', () => {
    // Around Maren, a texel is about 60 m wide.
    const levels = noiseLevels(60);
    expect(levels[0]).toBe(0);
    for (let i = 1; i < SIZES.length; i += 1) {
      expect(levels[i]).toBeGreaterThanOrEqual(levels[i - 1]!);
      expect(levels[i]).toBeLessThanOrEqual(2);
    }
  });

  it('covers the share of the sky that the simulation asks for', () => {
    for (const name of ['maren', 'undine', 'trappist-1e', 'r18', 'r19']) {
      const { look, clouds } = mapped(name);
      const levels = noiseLevels((2 * Math.PI * look.radius) / 4096);
      const random = new RandomStream(name, 'places');
      const places = 40_000;
      let covered = 0;
      for (let i = 0; i < places; i += 1) {
        const up = random.between(-1, 1);
        const row = Math.floor((Math.asin(up) / Math.PI + 0.5) * clouds.height);
        const column = Math.floor(random.uniform() * clouds.width);
        let sum = normalOf(clouds.data[row * clouds.width + column]!);
        let squares = 1;
        SIZES.forEach(({ strength }, k) => {
          const at = [random.uniform(), random.uniform(), random.uniform()];
          sum += (strength * normalOf(noiseAt(levels[k]!, at))) / spreadAt(levels[k]!);
          squares += strength * strength;
        });
        if (rankOf(sum / Math.sqrt(squares)) > 1 - look.cloud.coverage) covered += 1;
      }
      expect(Math.abs(covered / places - look.cloud.coverage), name).toBeLessThan(0.01);
    }
  });

  it('leaves the gap over the town to the map that it begins with', () => {
    expect(MAPPED.gap.from).toBeGreaterThan(800);
    // Without any share of the noise, what comes out is what went in.
    expect(WEATHER_MAP_FRAGMENT).toContain('vec4 share = STRENGTHS * free *');
    expect(WEATHER_MAP_FRAGMENT).toContain(
      'float normal = (normalOf(source(vUv)) + dot(share, waves * uShares)) / sqrt(1.0 + dot(share, share));',
    );
  });
});

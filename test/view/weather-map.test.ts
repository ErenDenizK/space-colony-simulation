import { describe, expect, it } from 'vitest';
import { derivePlanet, lightThrough } from '../../src/core/planet/physics.ts';
import { clamp, smoothstep } from '../../src/core/math.ts';
import { RandomStream } from '../../src/core/random.ts';
import {
  buildCloudMap,
  cloudDepthAt,
  cloudGrowth,
  unevenDepth,
  type CloudMap,
} from '../../src/view/clouds.ts';
import { createLook, type Look } from '../../src/view/look.ts';
import {
  EVEN_REACH,
  MAPPED,
  SIZES,
  SPREAD,
  WEATHER_MAP_FRAGMENT,
} from '../../src/view/shaders/weather-map.ts';
import { frameAt } from '../../src/view/terrain.ts';
import { deckOf, evenness, normalOf, rankOf, shareAt } from '../../src/view/weather-ranks.ts';
import { buildNoiseBlock } from '../../src/view/world.ts';
import { planetNamed } from '../../tools/look/from-orbit.ts';

/** Texels along each side of the block of noise that the graphics card gets. */
const NOISE_TEXELS = 64;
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

const mapped = (name: string): { look: Look; clouds: CloudMap } => {
  const planet = planetNamed(name);
  const look = createLook(planet, derivePlanet(planet.parameters));
  // Where the town lies only turns the map.
  const frame = frameAt([1, 0, 0], look.radius);
  return { look, clouds: buildCloudMap(look, planet.parameters, frame)! };
};

/** What `uEven` adds, read between its texels as the card does. */
function evenAt(lacks: Float32Array, normal: number): number {
  const place = clamp((normal / (2 * EVEN_REACH) + 0.5) * lacks.length - 0.5, 0, lacks.length - 1);
  const before = Math.floor(place);
  const after = Math.min(before + 1, lacks.length - 1);
  return lacks[before]! + (lacks[after]! - lacks[before]!) * (place - before);
}

// What the card makes of all this, only the card can say. `tools/weather.ts` reads its map back.
describe('the weather of a planet in every size', () => {
  it('turns ranks into normal values and back', () => {
    for (const rank of [0.001, 0.1, 0.5, 0.77, 0.999])
      expect(rankOf(normalOf(rank))).toBeCloseTo(rank, 6);
    // The approximation is good: these are the real ones.
    expect(normalOf(0.975)).toBeCloseTo(1.96, 2);
    expect(rankOf(1)).toBeCloseTo(0.8413, 3);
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

  it('knows how far streaks spread, and gives storms the usual spread in depth', () => {
    const { reads, apart, spread, depth, patches } = MAPPED.streaks;
    const random = new RandomStream('streaks');
    let squares = 0;
    for (let k = 0; k < 20_000; k += 1) {
      const from = [random.uniform(), random.uniform(), random.uniform()];
      const way = [0, 1, 2].map(() => normalOf(random.uniform()));
      const step = apart / MAPPED.period / Math.hypot(...way);
      let sum = 0;
      for (let i = 0; i < reads; i += 1)
        sum += normalOf(
          noiseAt(
            0.5,
            from.map((v, axis) => v + way[axis]! * step * i),
          ),
        );
      squares += (sum / reads / SPREAD[1]) ** 2;
    }
    expect(Math.sqrt(squares / 20_000)).toBeCloseTo(spread, 1.5);
    const all = Math.hypot(depth, ...patches.map((patch) => patch.depth));
    expect(Math.abs(all - 1)).toBeLessThan(0.1);
  });

  it('gives all sizes together a spread of 1 in depth', () => {
    expect(Math.hypot(...SIZES.map(({ depth }) => depth))).toBeCloseTo(1, 2);
  });

  it('leaves a deck about half of its heaps, and most of them in patches', () => {
    const left = Math.hypot(...SIZES.map((s, i) => s.depth * MAPPED.deck.heaps[i]!));
    expect(left).toBeGreaterThan(0.35);
    expect(left).toBeLessThan(0.6);
    const { from, to } = MAPPED.deck.patches;
    const second = coarserCopies(buildNoiseBlock(NOISE_TEXELS), 1, 2)[1]!;
    const shares = second.map((value) => smoothstep(from, to, value));
    const patches = shares.reduce((sum, value) => sum + value, 0) / shares.length;
    expect(patches).toBeGreaterThan(0.3);
    expect(patches).toBeLessThan(0.8);
  });

  it('knows a deck from a broken sky', () => {
    const deckAt = (cover: number): number => deckOf(normalOf(1 - cover));
    expect([0.05, 0.3, 0.5].map(deckAt)).toEqual([0, 0, 0]);
    expect([0.65, 0.8, 0.97].map(deckAt)).toEqual([1, 1, 1]);
    expect(deckAt(0.57)).toBeGreaterThan(0.1);
    expect(deckAt(0.57)).toBeLessThan(0.9);
  });

  it('keeps ranks even, though the small sizes only tear borders', () => {
    for (const cover of [0.05, 0.3, 0.49, 0.57, 0.65, 0.8, 0.97]) {
      const edge = normalOf(1 - cover);
      const lacks = evenness(edge);
      const random = new RandomStream('even', `${cover}`);
      const places = 100_000;
      const thresholds = [0.05, 0.25, 0.5, 0.75, 0.95, 1 - cover];
      const below = thresholds.map(() => 0);
      for (let i = 0; i < places; i += 1) {
        const large = normalOf(random.uniform());
        const small = normalOf(random.uniform()) * shareAt(large, edge, random.uniform());
        const rank = rankOf(large + small) + evenAt(lacks, large + small);
        thresholds.forEach((threshold, k) => {
          if (rank < threshold) below[k]! += 1 / places;
        });
      }
      thresholds.forEach((threshold, k) =>
        expect(Math.abs(below[k]! - threshold), `${cover}, ${threshold}`).toBeLessThan(0.005),
      );
    }
  });

  it('would cover too much or too little without that', () => {
    expect(Math.max(...evenness(normalOf(0.5)).map(Math.abs))).toBeGreaterThan(0.02);
  });

  it('leaves the middle of large weather whole', () => {
    // Half a spread inside a cloud and more, the small sizes hardly ever drill a hole.
    expect(shareAt(1.2, 0, 1)).toBeLessThan(1.2 / 4);
    expect(shareAt(0, 0, 0.5)).toBeGreaterThan(0.3);
  });

  it('sends back as much light from heaps and hollows as from an even cloud', () => {
    const back = (depth: number): number => 1 - lightThrough(0, depth, 2 / 3);
    for (const name of ['maren', 'undine', 'trappist-1e', 'r18']) {
      const { look } = mapped(name);
      const growth = cloudGrowth(look.cloud);
      const random = new RandomStream(name, 'heaps');
      let even = 0;
      let uneven = 0;
      for (let i = 0; i < 20_000; i += 1) {
        const depth = cloudDepthAt(random.uniform(), growth);
        even += back(depth);
        uneven += back(unevenDepth(depth, normalOf(random.uniform())));
      }
      expect(Math.abs(uneven / even - 1), name).toBeLessThan(0.02);
    }
  });

  it('uses the same numbers on the graphics card', () => {
    // The gap over the town belongs to the map that this one begins with.
    expect(WEATHER_MAP_FRAGMENT).toContain('mix(rank, even, free)');
    expect(WEATHER_MAP_FRAGMENT).toContain(`float SPREAD[${SPREAD.length}]`);
  });
});

/**
 * The land as an eye far above it sees it, where a pixel is wider than any stone, path, or ripple.
 *
 * Each tone has a cause. Dust lies on level, open ground. Rock looks out on slopes, on walls, and on
 * ridges. The second kind of ground of a world lies in its hollows and lowlands, and on a world with
 * liquid water, what lies low is wet and dark. `lieOf` tells for each corner of the mesh how low it
 * lies, and `tonesOf` how much of the land each kind of ground gets, so that the land as a whole
 * sends back as much light as the simulation reckons with. `shaders/afar.ts` draws it.
 */

import { clamp, lerp, smoothstep } from '../core/math.ts';
import { climateAt, type Look, type Rgb } from './look.ts';
import type { SiteFrame } from './terrain.ts';
import type { TerrainMeshData } from './terrain-mesh.ts';

/**
 * Heights of the eye between which the land goes over into what this file describes, in meters. Around
 * the smallest worlds, an eye only a little higher has the edge of the globe in its picture.
 */
export const AFAR = { from: 4_000, to: 14_000 };

/**
 * How much of the land an eye at a height sees as from orbit, from 0 to 1: `uAfar`. It has no soft ends,
 * because the ring where both meet should cross the land at an even pace.
 */
export const afarShare = (height: number): number =>
  clamp(
    (Math.log(Math.max(height, 1)) - Math.log(AFAR.from)) / Math.log(AFAR.to / AFAR.from),
    0,
    1,
  );

/** The higher, the narrower the ring on the ground where both ways to draw the land are mixed. */
export const FRONT = 10;

/** Which program a part of the ground needs. The land from far above is in none, some, or all of it. */
export type AfarPart = 'none' | 'some' | 'all';

/**
 * The same for a part of the ground whose places are between nearest and farthest meters away from an eye
 * that is so many meters above the ground. Share is `uAfar`. See `afarAt` in the shader.
 */
export function afarPart(
  share: number,
  above: number,
  nearest: number,
  farthest: number,
): AfarPart {
  if (share <= 0) return 'none';
  const at = (away: number): number =>
    share + FRONT * (share - clamp(above / Math.max(away, 1), 0, 1));
  if (at(farthest) <= 0) return 'none';
  return at(nearest) >= 1 ? 'all' : 'some';
}

/**
 * What can draw a part of the ground, the cheapest first. A program that a picture would still have to wait for is
 * passed over, and one that can do more stands in for it. `grounds` work out the skin of the land themselves,
 * and `paged` read it from pages. In both, the first one leaves craters out if none is near. `twinsOf` finds
 * the two of each that also know the land from far above.
 *
 * From orbit, one that also knows the skin draws the same as one that does not. That holds only for the ground
 * itself: a page is another program, and what it makes of the same land differs by up to 63 of 255.
 */
export function drawersOf<T>(
  part: AfarPart,
  paged: readonly T[],
  grounds: readonly T[],
  twinsOf: (ground: T) => Record<'some' | 'all', T> | undefined,
): T[] {
  const both = [paged, grounds];
  const some = both.map((list) => list.flatMap((one) => twinsOf(one)?.some ?? []));
  if (part === 'none') return both.flatMap((list, i) => [...list, ...some[i]!]);
  // From orbit, nobody reads the skin.
  if (part === 'some') return [...some.flat(), ...grounds];
  const all = grounds.flatMap((one) => twinsOf(one)?.all ?? []);
  return [...all, ...some[1]!, ...some[0]!, ...grounds];
}

/**
 * Distances over which a place is compared with the land around it, in meters, and how much a hollow
 * counts beside the height itself, meter for meter. Broad lowlands are of another kind than highlands, and
 * where the land is nearly flat, its shallow dips must not cover it with spots.
 */
const AROUND = [
  { reach: 1_300, weight: 1.6 },
  { reach: 4_500, weight: 1.2 },
] as const;
/** Places looked at in each of these rings. */
const TURNS = 8;
/** The mesh stores the number in what is left of a byte that also marks fallen blocks. */
export const LIE_STEPS = 120;

/**
 * Which part of the land goes over from one kind of ground into the next, as a share of the land. Wind
 * blurs such a border. Without air it stays where it once came to be, as along the seas of the Moon.
 */
export const SOFT = { still: 0.13, windy: 0.3 };
/** How much of the second kind of ground, or of stones, looks out of a sheet of dust. */
export const THIN = 0.14;
/** By how much that share differs from place to place, so that no kind of ground is of one tone. */
export const BLOWN = 0.14;
/**
 * By how much the share of dust differs between two regions of a world, in parts of the land. Winds sweep some of
 * them bare and drop what they carried in others. That makes the dark and the bright regions of Mars, which one sees
 * from far off and which do not follow the heights. They are as wide as so many meters. What is left bare is coarse
 * and dark, and fresh dust is pale. The two numbers give back together what they take, so the land keeps its mean.
 */
export const REGIONS = { differ: 0.95, wide: 47_000, bays: 15_000, darker: 0.63, paler: 1.37 };
/** How much of the second kind of ground shows where it lies. Some dust blows even into a hollow. */
export const FULL = 0.85;
/** Cosines of the slopes between which dust slides off the rock: 8 and 24 degrees. */
export const STEEP = { from: 0.99, to: 0.915 };
/** Crests this high stand bare in air. */
export const CREST = { from: 0.55, to: 0.15 };
/** Rock needs land that is steeper than this, as a multiple of the mean slope. */
export const RUGGED = { from: 0.4, to: 1.3 };
/** Share of rock that a slope shows at most. Dust and rubble lie on every ledge. */
export const BARE = 0.85;
/** What water does to the color of ground. */
export const SOAKED: Rgb = [0.5, 0.56, 0.6];
/** Where wetness begins and where it is complete, counted from the end of the dust. */
export const WET = { from: -0.45, to: 0.35 };

/** Share of light that land sends back on average, without frost: on a dry world, and with a sea. */
export const AIM = { dry: 0.25, sea: 0.2 };
/** There is always some dust, and it never lies everywhere. */
const LEAST_DUST = 0.25;
const MOST_DUST = 0.75;

/** What the shader needs to know of a world. */
export interface LandTones {
  /** Share of the land on which dust lies, before slopes take it away. */
  dust: number;
  /** How wet the lowest land is where no water freezes, from 0 to 1. */
  wet: number;
  /** Mean slope of the mesh, in meters per meter. */
  slope: number;
  /** How deep air and water have cut the land, from 0 to 1. Without them, craters are all its relief. */
  cut: number;
  /** Mean share of light that this land sends back. */
  mean: number;
  /** The mean color itself. */
  color: Rgb;
}

const luminance = (c: Rgb): number => c[0] * 0.2126 + c[1] * 0.7152 + c[2] * 0.0722;

/** Rings of corners around a town, as `buildTerrainMesh` lays them out. */
interface Rings {
  radii: readonly number[];
  segments: number;
  /** Radius of the planet in meters. */
  planet: number;
  /** For each corner, the middle one first. */
  heights: Float32Array;
  isLand: (index: number) => boolean;
}

/**
 * How low each corner lies: 0 on the most exposed crest and 1 in the deepest hollow, spread evenly
 * over all the land. So a threshold of 0.3 always covers 30 percent of the land.
 */
export function lieOf({ radii, segments, planet, heights, isLand }: Rings): Float32Array {
  const rings = radii.length;
  const count = rings * segments + 1;
  const lowness = new Float32Array(count);
  let [sum, squares, weights] = [0, 0, 0];

  /** Ring, with its fraction, at an angle from the town. */
  const ringAt = (angle: number): number => {
    const r = angle * planet;
    let low = 0;
    let high = rings - 1;
    if (r <= radii[0]!) return 0;
    if (r >= radii[high]!) return high;
    while (high - low > 1) {
      const middle = (low + high) >> 1;
      if (radii[middle]! <= r) low = middle;
      else high = middle;
    }
    return low + (r - radii[low]!) / (radii[high]! - radii[low]!);
  };
  const onRing = (ring: number, turn: number): number => {
    const at = (((turn - (ring % 2) * 0.5) % segments) + segments) % segments;
    const j = Math.floor(at);
    const first = 1 + ring * segments;
    return lerp(heights[first + (j % segments)]!, heights[first + ((j + 1) % segments)]!, at - j);
  };
  const heightAt = (angle: number, turn: number): number => {
    const ring = ringAt(angle);
    const low = Math.min(Math.floor(ring), rings - 2);
    return lerp(onRing(low, turn), onRing(low + 1, turn), ring - low);
  };

  for (let i = 0; i < rings; i += 1) {
    const angle = radii[i]! / planet;
    const [sine, cosine] = [Math.sin(angle), Math.cos(angle)];
    /** Where the places of each ring lie, seen from a corner of this one: the angle, and the turn. */
    const places = AROUND.map(({ reach }, k) =>
      Array.from({ length: TURNS }, (_, t) => {
        const way = ((t + 0.5 * k) / TURNS) * 2 * Math.PI;
        // Every other place lies nearer, so that a wave as long as the ring is wide does not vanish.
        const far = (reach * (t % 2 === 0 ? 1 : 0.6)) / planet;
        const there = Math.acos(
          clamp(cosine * Math.cos(far) + sine * Math.sin(far) * Math.cos(way), -1, 1),
        );
        const aside = Math.atan2(
          Math.sin(way) * Math.sin(far) * sine,
          Math.cos(far) - cosine * Math.cos(there),
        );
        return [there, (aside / (2 * Math.PI)) * segments] as const;
      }),
    );
    const next = radii[Math.min(i + 1, rings - 1)]!;
    const last = radii[Math.max(i - 1, 0)]!;
    const area = sine * (next - last);
    for (let j = 0; j < segments; j += 1) {
      const index = 1 + i * segments + j;
      if (!isLand(index)) continue;
      const own = heights[index]!;
      const turn = j + (i % 2) * 0.5;
      let value = -own;
      places.forEach((ring, k) => {
        let mean = 0;
        for (const [there, aside] of ring) mean += heightAt(there, turn + aside) / TURNS;
        value += AROUND[k]!.weight * (mean - own);
      });
      lowness[index] = value;
      sum += value * area;
      squares += value * value * area;
      weights += area;
    }
  }
  if (weights === 0) return lowness.fill(1);
  const mean = sum / weights;
  const spread = Math.sqrt(Math.max(squares / weights - mean * mean, 1e-6));

  // Ranks instead of raw numbers, each corner with the land that belongs to it.
  const BINS = 2048;
  const REACH = 6;
  const bins = new Float64Array(BINS);
  const binOf = (value: number): number =>
    clamp((((value - mean) / spread + REACH) / (2 * REACH)) * BINS, 0, BINS - 1e-6);
  for (let i = 0; i < rings; i += 1) {
    const area =
      Math.sin(radii[i]! / planet) *
      (radii[Math.min(i + 1, rings - 1)]! - radii[Math.max(i - 1, 0)]!);
    for (let j = 0; j < segments; j += 1) {
      const index = 1 + i * segments + j;
      if (!isLand(index)) continue;
      const at = Math.floor(binOf(lowness[index]!));
      bins[at] = bins[at]! + area;
    }
  }
  const below = new Float64Array(BINS + 1);
  for (let i = 0; i < BINS; i += 1) below[i + 1] = below[i]! + bins[i]!;
  const total = below[BINS]!;
  for (let index = 1; index < count; index += 1) {
    if (!isLand(index)) {
      lowness[index] = 1;
      continue;
    }
    const at = binOf(lowness[index]!);
    const bin = Math.floor(at);
    lowness[index] = lerp(below[bin]!, below[bin + 1]!, at - bin) / total;
  }
  lowness[0] = lowness[1]!;
  return lowness;
}

/** What one place of open ground is like. */
export interface Place {
  /** How low it lies, as `lieOf` says, with the raggedness of the noise on top. */
  low: number;
  /** Cosine of its slope. */
  level: number;
  /** 1 on a wall of rock. */
  wall: number;
  /** Chance from 0 to 1 that has blown some dust away or left some more. 0.5 is the mean. */
  blown?: number;
}

/**
 * The color of such a place without frost. The shader has the same formula. A film of dust changes dark
 * ground more than the same dust changes ground that is already pale, so the two mix by factors.
 */
export function toneAt(
  { low, level, wall, blown = 0.5 }: Place,
  { dust, wet, slope, cut }: Omit<LandTones, 'mean' | 'color'>,
  { plain, patch, strata }: Pick<Look['ground'], 'plain' | 'patch' | 'strata'>,
): Rgb {
  const soft = lerp(SOFT.still, SOFT.windy, cut);
  const dark = lerp(THIN, FULL, smoothstep(dust - soft, dust + soft, low)) + BLOWN * (blown - 0.5);
  const soaked = wet * smoothstep(dust + WET.from, dust + WET.to, low);
  const steep = Math.sqrt(Math.max(1 - level * level, 0)) / Math.max(level, 0.2);
  const rugged = smoothstep(RUGGED.from, RUGGED.to, steep / slope);
  const crest = cut * smoothstep(CREST.from, CREST.to, low);
  const bare =
    BARE * Math.max(rugged * Math.max(smoothstep(STEEP.from, STEEP.to, level), crest), wall);
  return [0, 1, 2].map((c) => {
    const rock = strata.reduce((sum, color) => sum + color[c]!, 0) / strata.length;
    const ground = lerp(plain[c]!, patch[c]!, dark) * lerp(1, SOAKED[c]!, soaked);
    return lerp(ground, rock, bare);
  }) as unknown as Rgb;
}

/** A place, how much of the land it stands for, and how free of ice water is there, from 0 to 1. */
export interface Sample extends Place {
  weight: number;
  thawed: number;
}

/** Shares each kind of ground out, so that all of them together send back what they should. */
export function shareOut(look: Look, places: readonly Sample[]): LandTones {
  // It takes a sea and clouds to make rain. Methane wets its ground as well, but smog hides that land.
  const wet =
    look.sea.kind === 'water'
      ? smoothstep(0, 0.25, look.sea.coverage) * smoothstep(0.02, 0.4, look.cloud.coverage)
      : 0;
  const cut = smoothstep(-3.3, -2, Math.log10(Math.max(look.surfaceBar, 1e-9)));
  const mean = (value: (place: Sample) => number): number => {
    let [sum, weights] = [0, 0];
    for (const place of places) {
      sum += place.weight * value(place);
      weights += place.weight;
    }
    return sum / Math.max(weights, 1e-9);
  };
  const slope = Math.max(
    mean(({ level }) => Math.sqrt(Math.max(1 - level * level, 0)) / Math.max(level, 0.1)),
    0.01,
  );
  const colorWith = (dust: number): Rgb => {
    const tones = places.map((place) =>
      toneAt(place, { dust, wet: wet * place.thawed, slope, cut }, look.ground),
    );
    const color: [number, number, number] = [0, 0, 0];
    let weights = 0;
    tones.forEach((tone, i) => {
      for (const c of [0, 1, 2] as const) color[c] += tone[c] * places[i]!.weight;
      weights += places[i]!.weight;
    });
    return color.map((c) => c / Math.max(weights, 1e-9)) as unknown as Rgb;
  };
  const meanWith = (dust: number): number => luminance(colorWith(dust));
  const water = look.sea.kind === 'none' ? 0 : look.sea.coverage;
  const aim = lerp(AIM.dry, AIM.sea, smoothstep(0, 0.2, water));
  let [low, high] = [LEAST_DUST, MOST_DUST];
  // On some worlds the hollows are paler than the plains, and more dust makes the land darker there.
  const rises = meanWith(high) > meanWith(low);
  for (let i = 0; i < 12; i += 1) {
    const dust = (low + high) / 2;
    if (meanWith(dust) < aim === rises) low = dust;
    else high = dust;
  }
  const dust = (low + high) / 2;
  const color = colorWith(dust);
  return { dust, wet, slope, cut, mean: luminance(color), color };
}

/** The tones of the land that a mesh holds. */
export function tonesOf(
  look: Look,
  {
    segments,
    positions,
    normals,
    ground,
    cover,
    sea,
  }: Pick<TerrainMeshData, 'segments' | 'positions' | 'normals' | 'ground' | 'cover' | 'sea'>,
  { distance: middle, east, up, south }: SiteFrame,
): LandTones {
  const places: Sample[] = [];
  for (let index = 1 + segments * 40; index * 3 < positions.length; index += 29) {
    // Behind the rings come the far end of the planet, fallen blocks, and the surf.
    if (cover[index * 4 + 3]! > LIE_STEPS) break;
    if (sea[index]! <= 0) continue;
    const x = positions[index * 3]!;
    const y = positions[index * 3 + 1]! + middle;
    const z = positions[index * 3 + 2]!;
    const r = Math.hypot(x, y, z);
    const level =
      (normals[index * 3]! * x + normals[index * 3 + 1]! * y + normals[index * 3 + 2]! * z) /
      (r * 32767);
    const angle = Math.acos(clamp(y / r, -1, 1));
    const along = (x * east[1] + y * up[1] + z * south[1]) / r;
    places.push({
      low: cover[index * 4 + 3]! / LIE_STEPS,
      level,
      wall: ground[index * 4]! / 255,
      weight:
        Math.sin(angle) * Math.min(angle, 1.3) * (0.02 + 1 - climateAt(look.climate.snow, along)),
      thawed: 1 - climateAt(look.climate.ice, along),
    });
  }
  return shareOut(
    look,
    places.length > 0 ? places : [{ low: 0.5, level: 1, wall: 0, weight: 1, thawed: 1 }],
  );
}

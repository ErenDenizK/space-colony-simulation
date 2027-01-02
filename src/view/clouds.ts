/**
 * What the clouds of a planet are like: how thick they are from their edge to their core, how much light
 * they send back, and what every day of the weather begins with. Where they are on a day comes from
 * `weather-field.ts`, and `weather-map.ts` draws it.
 */

import type { PlanetParameters } from '../core/planet/parameters.ts';
import { lightThrough, type PlanetFacts } from '../core/planet/physics.ts';
import { LAYER_DAYS, windsOf } from '../core/planet/weather-course.ts';
import { clamp, lerp, smoothstep } from '../core/math.ts';
import type { Look } from './look.ts';
import type { SiteFrame, Vector } from './terrain.ts';
import { ranksOf, WeatherField, type Ranks, type WeatherKind } from './weather-field.ts';
import { evenness, normalOf } from './weather-ranks.ts';

/** What stays the same about the weather of a planet, whatever the day. The worker works it out. */
export interface CloudMap {
  kind: WeatherKind;
  /** How values become ranks. See `ranksOf`. */
  ranks: Ranks;
  /** What keeps ranks even once smaller weather is added. See `evenness`. */
  even: Float32Array<ArrayBuffer>;
}

/** Share of the light that the thickest cloud of every sky sends back. */
export const THICKEST = 0.8;
/** Drops throw most light nearly straight on, so only this share of their depth stops a beam. */
export const BEAM = 0.28;
/**
 * Height of the star, as a sine, at which clouds send back what the simulation says. There,
 * `lightThrough` has its simplest form: of all light, `d / (4 / 3 + d)` comes back, with
 * `d = SCATTERED * depth`.
 */
const USUAL_SINE = 2 / 3;
/** Share of the depth of a cloud that counts for light which it turns back. See `lightThrough`. */
const SCATTERED = 0.15;
/** Depth of a cloud that sends back half of the light. */
export const HALFWAY = 4 / 3 / SCATTERED;
/**
 * How much the depth of a cloud differs from one heap to the next hollow: the spread of its
 * logarithm. Real decks lie between 0.5 and 1. Without it, a white cloud is one flat sheet.
 */
export const UNEVEN = 0.7;
/**
 * Exponent that keeps the light of all heaps and hollows together the same. The share of light that
 * comes back is a logistic curve over the logarithm of the depth, and a normal spread flattens such
 * a curve by this factor (D. MacKay's approximation).
 */
export const UNEVEN_STEEPER = Math.sqrt(1 + (Math.PI / 8) * UNEVEN ** 2);
/** How much the tatters at a spot say about its depth, beside its place on the map. */
export const TATTERED = 0.55;
/**
 * How softly the light on a cloud ends where its surface turns away from the star. Clouds are rough,
 * so some of their lumps still face it there. See `litShare`.
 */
export const ROUGHNESS = 0.08;
/** Even in a sky that is thick everywhere, clouds begin thin. */
export const LEAST_GROWTH = 0.15;

/** Share of the light that a cloud sends back at a place in it. See `cloudDepthAt`. */
const sentBackAt = (place: number, growth: number): number =>
  THICKEST * Math.pow(clamp(place, 0, 1), growth);

/**
 * Optical depth at a place within the clouds: 0 at their edge, 1 where they are thickest, evenly
 * spread over all of them. `growth` comes from `cloudGrowth`. The light that comes back grows with
 * the place, and not the depth itself. So nowhere does a veil turn white from one step to the next.
 */
export function cloudDepthAt(place: number, growth: number): number {
  const back = sentBackAt(place, growth);
  return (HALFWAY * back) / (1 - back);
}

/**
 * Depth of a cloud in one of its heaps or hollows, where it is usually so deep. `uneven` is a normal
 * value. On average over all of them, a cloud sends back as much light as an even one.
 */
export function unevenDepth(depth: number, uneven: number): number {
  return HALFWAY * Math.pow(depth / HALFWAY, UNEVEN_STEEPER) * Math.exp(UNEVEN * uneven);
}

/**
 * How clouds grow from their edge to their core, so that all of them together send back as much
 * light as the simulation counts for them. It knows one depth for the whole sky. Above 1, wide veils
 * surround small cores, as in a sky with few clouds. Below 1, clouds are thick nearly everywhere and
 * thin out only around the gaps, as in an overcast sky.
 */
export function cloudGrowth({
  coverage,
  opticalDepth,
}: Pick<Look['cloud'], 'coverage' | 'opticalDepth'>): number {
  if (coverage <= 0) return 1;
  const wanted = (1 - lightThrough(0, coverage * opticalDepth, USUAL_SINE)) / coverage;
  // The mean of a power over evenly spread places is known: THICKEST / (1 + growth).
  return Math.max(THICKEST / Math.max(wanted, 1e-6) - 1, LEAST_GROWTH);
}

/**
 * Light that the surface of a cloud gets, next to one that faces the star. `facing` is how steeply it
 * rises away from the star: 0 on level tops, 1 on a side as steep as a roof.
 */
export function litShare(sine: number, facing: number): number {
  const leaning = Math.sqrt(Math.max(1 - sine * sine, 0));
  const falls = (sine + facing * leaning) / Math.sqrt(1 + facing * facing);
  return 0.5 * (falls + Math.sqrt(falls * falls + ROUGHNESS));
}

/** Works out what every day of the weather of a planet begins with. Null where the sky is clear. */
export function buildCloudMap(
  look: Look,
  parameters: PlanetParameters,
  facts: PlanetFacts,
  { east, up, south }: SiteFrame,
  wind: number,
): CloudMap | null {
  const { coverage } = look.cloud;
  if (coverage <= 0.01) return null;
  const winds = windsOf(parameters, facts, Math.asin(clamp(up[1], -1, 1)), wind);
  const kind = { key: [look.key], parameters, winds, frame: { east, up, south }, coverage };
  return { kind, ranks: ranksOf(kind), even: evenness(normalOf(1 - coverage)) };
}

/**
 * How early clouds form at a place on a day when nothing is under way, in no unit: only the order of
 * places counts. `finest` leaves out swirls that are smaller than this, in radii of the planet, for
 * pictures that could not show them.
 */
export function cloudFieldOf(
  look: Look,
  parameters: PlanetParameters,
): (direction: Vector, finest?: number) => number {
  const field = new WeatherField(
    {
      key: [look.key],
      parameters,
      winds: { drift: 0, belts: 0, home: 0 },
      frame: { east: [1, 0, 0], up: [0, 1, 0], south: [0, 0, 1] },
      coverage: look.cloud.coverage,
    },
    // One of the layers is whole on this day and the other one is empty.
    LAYER_DAYS / 2,
    [],
    null,
  );
  return (direction, finest) => field.rawAt(direction, finest);
}

/**
 * What is left of the clouds where the deck of a storm is torn, on the scale of the map: a share of the
 * border, and more where the weather there was deeper, which leaves tatters.
 */
export const TORN = { share: 0.6, left: 0.6 } as const;

/** The weather at a place where the deck is torn so far. As `withBand` in `shaders/air.ts`. */
export const tornRank = (rank: number, coverage: number, torn: number): number =>
  lerp(rank, (1 - coverage) * (TORN.share + TORN.left * (rank - 0.5)), torn);

/** Cover from which a deck has no gaps any more. */
const CLOSED_FROM = [0.9, 0.97] as const;
/**
 * Meters after which the pattern of the gaps repeats, in heights of the base. Air turns over in cells
 * about a third as wide as it is deep, and five of them fit into the pattern.
 */
const CELLS = 1.8;
/** Value of the pattern, 0.5 on average, from which on air sinks, and how fast that thins a cloud. */
export const SINKS = { from: 0.42, by: 8 } as const;

/**
 * Gaps in the clouds near the town: how far they open, the meters after which they repeat, and how much
 * the clouds grow in return. Without that, half of the cover that the simulation counts on would be
 * gone. The last number fits a count over the spread of the pattern. See `cloudBorder`.
 */
export function gapsIn({ coverage, base }: Look['cloud'], isOn: boolean): [number, number, number] {
  const broken = 1 - smoothstep(...CLOSED_FROM, coverage);
  return [isOn && coverage > 0 ? broken : 0, CELLS * base, 1.17 * coverage];
}

/** Directions from which the light of a star comes in between clouds: straight, and from just beside. */
const BESIDE = [
  [0, 0],
  [1, 0],
  [-1, 0],
  [0, 1],
  [0, -1],
] as const;
/** How far beside, in radii of the planet. */
const ASIDE = 0.012;

/**
 * Share of a star's light that gets past the clouds on its way to a town. `star` is its direction as the
 * town sees it: east, up, and south. `rankAt` tells the weather at a direction in the same frame. The
 * border of the clouds is that of `cloudBorder` in `shaders/air.ts`, without what is small.
 */
export function openToward(rankAt: (toward: Vector) => number, look: Look, star: Vector): number {
  const { base, top, coverage } = look.cloud;
  const along = look.radius * star[1];
  const far = look.radius + (base + top) / 2;
  const way = (Math.sqrt(along ** 2 + far ** 2 - look.radius ** 2) - along) / far;
  let open = 0;
  for (const [x, z] of BESIDE) {
    const [a, b, c] = [
      star[0] * way + x * ASIDE,
      star[1] * way + look.radius / far,
      star[2] * way + z * ASIDE,
    ];
    const long = Math.hypot(a, b, c);
    const border = (rankAt([a / long, b / long, c / long]) - 1 + coverage + 0.06) / 0.46;
    open += (1 - smoothstep(0, 0.7, border)) / BESIDE.length;
  }
  return open;
}

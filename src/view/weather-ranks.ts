/**
 * What the map of the weather has to know about ranks: how far its small sizes move a place, and what
 * keeps the share of the sky under clouds the same in spite of them. The worker works it out with the
 * planet, so nothing here may need the graphics card.
 */

import { clamp, lerp, smoothstep } from '../core/math.ts';
import { EVEN_REACH, MAPPED, SIZES } from './shaders/weather-map.ts';

/** A normal value with the same rank. See `normalOf` in `shaders/weather-map.ts`. */
export function normalOf(rank: number): number {
  const x = clamp(2 * rank - 1, -0.9995, 0.9995);
  const l = Math.log(1 - x * x);
  const t = 2 / (Math.PI * MAPPED.winitzki) + 0.5 * l;
  return Math.sign(x) * Math.sqrt(2 * (Math.sqrt(t * t - l / MAPPED.winitzki) - t));
}
/** The rank of a normal value. */
export function rankOf(normal: number): number {
  const x = 0.5 * normal * normal;
  const a = MAPPED.winitzki * x;
  return (
    0.5 + 0.5 * Math.sign(normal) * Math.sqrt(1 - Math.exp((-x * (4 / Math.PI + a)) / (1 + a)))
  );
}

/** How much of a closed deck a sky is, from 0 to 1, whose clouds begin at a normal value. */
export function deckOf(edge: number): number {
  const { from, to } = MAPPED.deck.edge;
  return smoothstep(-from, -to, -edge);
}

/** How far the small sizes move a place, as the spread of a normal value. `broken` is from 0 to 1. */
export function shareAt(large: number, edge: number, broken: number): number {
  const { border, deck } = MAPPED;
  const closed = deckOf(edge);
  const beside = (large - edge) / lerp(border.width, deck.width, closed);
  return (
    Math.hypot(...SIZES.map(({ strength }, i) => strength * lerp(1, deck.torn[i]!, closed))) *
    lerp(MAPPED.broken.from, MAPPED.broken.to, broken) *
    lerp(border.beyond, 1, Math.exp(-0.5 * beside * beside))
  );
}

/** Steps of `evenness`. */
const EVEN_STEPS = 256;
/**
 * What the sum of large and small weather lacks to be a rank, for sums from `-EVEN_REACH` to
 * `EVEN_REACH`. The large weather is spread evenly and the small one is not the same everywhere, so
 * the share of sums below each value is added up here.
 */
export function evenness(edge: number): Float32Array<ArrayBuffer> {
  const places = 400;
  const kinds = 8;
  const lacks = new Float32Array(EVEN_STEPS);
  const sums = Array.from({ length: places }, (_, i) => normalOf((i + 0.5) / places));
  const shares = sums.map((large) =>
    Array.from({ length: kinds }, (_, k) => shareAt(large, edge, (k + 0.5) / kinds)),
  );
  for (let i = 0; i < EVEN_STEPS; i += 1) {
    const normal = ((i + 0.5) / EVEN_STEPS - 0.5) * 2 * EVEN_REACH;
    let below = 0;
    sums.forEach((large, place) => {
      for (const share of shares[place]!) below += rankOf((normal - large) / share);
    });
    lacks[i] = below / (places * kinds) - rankOf(normal);
  }
  return lacks;
}

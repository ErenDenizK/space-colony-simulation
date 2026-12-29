import { type Color, type Vector3 } from 'three';
import { blend, PALETTE, shade } from '../../kit/palette';
import { clamp01, lerp, smoothstep } from '../../kit/shapes';
import { FROST, snowShare } from './snow';
import type { House } from './traits';

/** The canvas ends in a rope that the end frame grips, like the edge of a sail in its track. */
export const END_EDGE = 0.998;

/**
 * The undyed cloth of this house at one place. It carries what the ground throws up: a band at the
 * foot that thins out in tongues, and dust that the wind has left in the folds.
 */
export function clothPaint(
  house: House,
): (position: Vector3, crease: number, tone?: number, normal?: Vector3) => Color {
  const { footing, traits } = house;
  // Sunlight yellows it over the years.
  const cloth = blend(PALETTE.canvas, PALETTE.ballast, 0.24 * traits.wear);
  // Nothing splashes on a deck. There the foot only grays where people walk past.
  const stain =
    footing === 'ice' ? FROST : footing === 'deck' ? PALETTE.ballast : PALETTE.canvasSoil;
  const reach = lerp(0.35, 1.15, traits.dust) * (footing === 'deck' ? 0.6 : 1);
  const strength = lerp(0.2, 0.95, traits.dust) * (footing === 'deck' ? 0.4 : 1);
  return (position, crease, tone = 1, normal) => {
    const { x, y, z } = position;
    const along = x + z * 0.7 + traits.seed;
    const top = 0.42 + reach * (1 + 0.2 * Math.sin(along * 3.1));
    const splash = strength * (1 - smoothstep(0.36, top, y)) ** 1.5;
    const caught = crease * 0.22 * traits.dust;
    const color = blend(shade(cloth, tone * (1 - crease * 0.17)), stain, clamp01(splash + caught));
    return footing === 'ice' && normal ? blend(color, FROST, snowShare(position, normal)) : color;
  };
}

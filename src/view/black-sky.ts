/**
 * The day of a world without air, in three ways to look at it, and its night close to the ground.
 *
 * Where no air scatters the light of a star, the sky is black at noon. The star is a small hard disc, a
 * shadow gets only what lit ground throws into it, and the stars are there all day. An eye cannot hold all of
 * that at once: lit ground is a million times brighter than the band of the galaxy. So the ways differ in
 * what the eye has settled for, and each keeps the order of the lights as it is.
 *
 * Nothing here knows a world by its name. All of it fades with the air, by `bareShare`. None of it counts
 * unless somebody asks for it: the picture of today is the normal one.
 */

import { lerp, smoothstep } from '../core/math.ts';
import type { Look, Rgb } from './look.ts';

/**
 * - `glare`: the eye has settled for the ground, which is nearly white. The sky is black and empty.
 * - `stars`: a hand hides the glare. The band of the galaxy stands over lit ground, and the star has its crown.
 * - `lamps`: the eye has settled for the shade. Ground is dark silver, and lamps burn in the long shadows.
 */
export const BLACK_SKIES = ['glare', 'stars', 'lamps'] as const;
export type BlackSky = (typeof BLACK_SKIES)[number];
/** What an address asks for, or null for the picture of today. */
export const blackSkyOf = (name: string | null): BlackSky | null =>
  BLACK_SKIES.find((one) => one === name) ?? null;

/** Optical depths of all the air, straight up in blue light, between which a sky turns from black to lit. */
const LIT_SKY = { from: 0.004, to: 0.04 };

/** How far a world has the sky of one without air, from 0 to 1. */
export function bareShare({ gas, haze, cloudWorld, cloud }: Look): number {
  if (cloudWorld) return 0;
  const depth = gas.extinction[2] * gas.scaleHeight + haze.extinction[2] * haze.scaleHeight;
  return 1 - smoothstep(LIT_SKY.from, LIT_SKY.to, depth + cloud.coverage * cloud.opticalDepth);
}

/** What a way to look at such a day changes. Everything is 0, or 1 for a factor, where nothing changes. */
export interface BlackDay {
  /** Stops by which the eye opens further. */
  stops: number;
  /** Contrast on top of the usual one. */
  contrast: number;
  /** Brightness of a bright star, of the brightest place in the band, and of lit ground in the inner crown. */
  stars: number;
  band: number;
  crown: number;
  /** How many times brighter lamps are against the eye, and whether people have them on by day. */
  lamps: number;
  burns: number;
  /** Share of the light on level ground that walls, slopes, and hills send on into a shadow. */
  thrown: number;
}

export const NO_BLACK_DAY: BlackDay = {
  ...{ stops: 0, contrast: 0, stars: 0, band: 0, crown: 0 },
  ...{ lamps: 1, burns: 0, thrown: 0 },
};

/** All of these are chosen by eye, on two worlds. */
const WAYS: Record<BlackSky, BlackDay> = {
  glare: { ...NO_BLACK_DAY, stops: 1, contrast: 0.12, crown: 0.25, thrown: 0.05 },
  stars: { ...NO_BLACK_DAY, stops: -0.35, stars: 5, band: 0.2, crown: 1, thrown: 0.03 },
  lamps: {
    ...{ stops: -1.7, contrast: 0.06, stars: 1.6, band: 0.012, crown: 0.5 },
    ...{ lamps: 5, burns: 1, thrown: 0.04 },
  },
};

/** One of the ways on a world with so little air, `daylight` from 0 in the night to 1 by day. */
export function blackDay(way: BlackSky | null, bare: number, daylight: number): BlackDay {
  const share = way ? bare * smoothstep(0.15, 0.7, daylight) : 0;
  if (!way || share <= 0) return NO_BLACK_DAY;
  const whole = WAYS[way];
  const part = (key: keyof BlackDay): number => lerp(NO_BLACK_DAY[key], whole[key], share);
  return {
    ...{ stops: part('stops'), contrast: part('contrast'), stars: part('stars') },
    ...{ band: part('band'), crown: part('crown'), lamps: part('lamps') },
    ...{ burns: whole.burns * bare, thrown: part('thrown') },
  };
}

/**
 * Light that lit land sends into a shadow on level ground, from every side alike. It has the color of the star
 * and of the soil, so shade on red ground is red and not blue.
 *
 * @param light Light of the star on a surface that faces it.
 * @param sine How high it stands. Slopes and walls face a low star, so they still send something.
 */
export function thrownInto(light: Rgb, ground: Rgb, sine: number, share: number): Rgb {
  const lit = share * Math.max(sine, 0.12 * smoothstep(-0.02, 0.05, sine));
  return [0, 1, 2].map((c) => (light[c]! * ground[c]! * lit) / Math.PI) as unknown as Rgb;
}

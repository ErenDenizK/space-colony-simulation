/**
 * The day of a world without air, in three ways to look at it, and its night close to the ground.
 *
 * Where no air scatters the light of a star, the sky is black at noon. The star is a small hard disc, a
 * shadow gets only what lit ground throws into it, and the stars are there all day. An eye cannot hold all of
 * that at once: lit ground is a million times brighter than the band of the galaxy. So the ways differ in
 * what the eye has settled for, and each keeps the order of the lights as it is.
 *
 * Nothing here knows a world by its name. By day, all of it fades with the air, by `bareShare`. None of it
 * counts unless somebody asks for it: the picture of today is the normal one. Whoever asks for any of it also
 * gets the finer stars and band of `black-sky-drawn.ts`, at every hour and on every world, so that no two skies
 * ever have to change places while somebody looks.
 */

import { lerp, smoothstep } from '../core/math.ts';
import type { Look } from './look.ts';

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
  /** How far this way has the say, from 0 by night, in orbit, and in air to 1. */
  rules: number;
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
  /** Share of the color of lamps that the eye has got used to, so that a white star looks blue to it. */
  cools: number;
  /** Share of the light on level ground that walls, slopes, and hills send on into a shadow. */
  thrown: number;
}

export const NO_BLACK_DAY: BlackDay = {
  ...{ rules: 0, stops: 0, contrast: 0, stars: 0, band: 0, crown: 0 },
  ...{ lamps: 1, burns: 0, thrown: 0, cools: 0 },
};

/** All of these are chosen by eye, on two worlds. */
const WAYS: Record<BlackSky, Omit<BlackDay, 'rules'>> = {
  glare: { ...NO_BLACK_DAY, stops: 1.45, contrast: 0.14, crown: 0.2, thrown: 0.14 },
  stars: { ...NO_BLACK_DAY, stops: 0.1, stars: 9, band: 0.48, crown: 2.2, thrown: 0.09 },
  lamps: {
    ...{ stops: -1.1, contrast: 0.04, stars: 2, band: 0.03, crown: 0.5 },
    ...{ lamps: 9, burns: 1, thrown: 0.08, cools: 0.3 },
  },
};

/** One of the ways on a world with so little air, `daylight` from 0 in the night to 1 by day. */
export function blackDay(way: BlackSky | null, bare: number, daylight: number): BlackDay {
  const share = way ? bare * smoothstep(0.08, 0.42, daylight) : 0;
  if (!way || share <= 0) return NO_BLACK_DAY;
  const whole = WAYS[way];
  const part = (key: Exclude<keyof BlackDay, 'rules'>): number =>
    lerp(NO_BLACK_DAY[key], whole[key], share);
  return {
    rules: share,
    ...{ stops: part('stops'), contrast: part('contrast'), stars: part('stars') },
    ...{ band: part('band'), crown: part('crown'), lamps: part('lamps') },
    ...{ burns: whole.burns * bare, thrown: part('thrown'), cools: part('cools') },
  };
}

/**
 * Light of a night from one side and from everywhere, as factors for an eye near the ground that asks for shape.
 * What comes from one side counts almost six times as much against the rest as it does today.
 */
const SIDED = { beam: 3.4, dome: 0.6 };
/** All of that on level ground against today, whatever lights the night. Chosen by eye. */
const SIDED_LEVEL = 1.5;

/**
 * @param dome Share of the light on level ground that comes from everywhere, see `NightLamp`.
 * @param near 1 for an eye near the ground, and 0 for one in orbit, for which nothing changes.
 */
export function sidedNight(dome: number, near: number): { beam: number; dome: number } {
  const level = (1 - dome) * SIDED.beam + dome * SIDED.dome;
  const factor = (own: number): number => lerp(1, (SIDED_LEVEL * own) / level, near);
  return { beam: factor(SIDED.beam), dome: factor(SIDED.dome) };
}

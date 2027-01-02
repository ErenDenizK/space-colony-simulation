/**
 * How far an eye in orbit opens.
 *
 * It opens for the brightest large thing in view, as somebody with a camera would, and that thing
 * then looks nearly white. All else keeps its place below it: the land is darker than the clouds,
 * and the sea is darker than the land. Where nearly everything is that bright, as on a planet under
 * snow, the eye closes further, or nothing could be told apart in all that white.
 *
 * Under a low star the picture is darker, as in a photograph. The eye follows only a little.
 */

import { lerp, smoothstep } from '../core/math.ts';
import { lightThrough } from '../core/planet/physics.ts';
import { lightAtSite, skyAbove, type AirTables } from './air.ts';
import { cloudGrowth, cloudDepthAt } from './clouds.ts';
import { weigh } from './develop.ts';
import type { Look, Rgb } from './look.ts';

/**
 * Share of a lamp's color that an eye stops seeing after some minutes. A real eye forgets about
 * two thirds of it. The picture forgets far less: what the star sends is the first thing that its
 * light has to tell.
 */
export const ADAPTATION = 0.24;
/** What a sheet that sends back all light is developed from, under a star straight above. */
const WHITE = 1.05;
/** How far the eye follows a dark world. At 1, every world would look equally bright. */
const FOLLOWED = 0.24;
/** No world is so dark that the eye opens further than for this. */
const DARKEST = 0.05;
/**
 * Light that a planet may send back on average, after the exposure and under a star straight above.
 * It is what a light meter goes by. It closes the eye by up to one stop on worlds under snow, ice, or
 * closed clouds, by a few percent on Mars, and not at all where dark sea lies between the clouds.
 */
const EVEN = 0.42;
/** A closed deck has hills and valleys, and with all their shade it sends back only this share. */
const DECK = 0.6;
/** Heights of the star between which the eye opens for a dark view, and by how many stops at most. */
const LOW_STAR = { from: 0.75, to: -0.1, stops: 0.5 };
/** Clouds that cover less than this are no large thing. */
const FEW_CLOUDS = { from: 0.012, to: 0.05 };
/** Where in a cloud its brightness is measured, and under which height of the star. */
const CORE = { place: 0.9, sine: 0.8 };
/** What thick smog sends back. */
const SMOG = 0.4;

export const luminance = (c: Rgb): number => c[0] * 0.2126 + c[1] * 0.7152 + c[2] * 0.0722;

/** By how much an eye strengthens or weakens each channel after it has got used to a light. */
export function adaptedBy(white: Rgb, share: number): Rgb {
  const mean = luminance(white);
  return white.map((c) => Math.pow(mean / Math.max(c, 1e-6), share)) as unknown as Rgb;
}

/** Sine of the height at which a star gives the light that people there call white. */
export const WHITE_SINE = 0.5;
/** What the star and the sky together send to a wall that faces the star, per unit of its light. */
export function lightOnWalls(look: Look, tables: AirTables, sine: number): Rgb {
  const { direct, sky } = lightAtSite(look, tables, look.floatHeight, sine);
  return [0, 1, 2].map((i) => direct[i]! * 0.7 + sky[i]! + 1e-6) as unknown as Rgb;
}

/** Share of the color of a morning that an eye stops seeing, as the white balance of a camera does. */
const MORNING_FORGOTTEN = 0.4;

/**
 * By how much an eye strengthens or weakens each channel because the star stands lower than at noon.
 * It follows a part of the way only, so mornings and evenings stay warm, but white walls do not turn
 * to mustard, and the sky away from the star stays blue. Smog keeps its orange. The last minutes before
 * the star sets are too short for an eye to follow, so a sunset has all of its color.
 */
export function adaptedToLowStar(look: Look, tables: AirTables, sine: number): Rgb {
  const share = MORNING_FORGOTTEN * (1 - look.smog) * smoothstep(0.02, 0.12, sine);
  const noon = lightOnWalls(look, tables, WHITE_SINE);
  const now = lightOnWalls(look, tables, Math.min(sine, WHITE_SINE));
  return adaptedBy(now.map((c, i) => c / noon[i]!) as unknown as Rgb, share);
}

/** Depths of dust overhead between which it takes over an evening. Below the first, a sky is as good as clean. */
const DUST_COUNTS = { from: 0.02, to: 0.08 };
/** Shares of dust in all that turns light aside. Where gas lies as deep as dust, it alone colors the evening. */
const DUST_RULES = { from: 0.5, to: 0.7 };

/**
 * How far an evening belongs to fine dust, from 0 to 1. There has to be enough of it, more than of the gas, and
 * the star has to be low, or has just set. The haze of a storm has none left, see `hazeIn`.
 */
export function dustyEvening({ haze, gas }: Pick<Look, 'haze' | 'gas'>, sine: number): number {
  const dust = (haze.bent?.dust ?? 0) * haze.extinction[1] * haze.scaleHeight;
  if (dust <= 0) return 0;
  const clean = gas.extinction[1] * gas.scaleHeight;
  return (
    haze.bent!.dust *
    smoothstep(DUST_COUNTS.from, DUST_COUNTS.to, dust) *
    smoothstep(DUST_RULES.from, DUST_RULES.to, dust / (dust + clean)) *
    smoothstep(0.38, 0.12, sine) *
    smoothstep(-0.14, -0.04, sine)
  );
}

/** Where beside the star its glow has to be blue, in radians. */
const HEART_BESIDE = 0.1;
/** Blue against red there, between which a heart opens at all, and between which the whole eye closes for it. */
const IS_BLUE = { from: 0.9, to: 1.15 };
const DEEPLY_BLUE = { from: 1.3, to: 2 };

/**
 * How far a blue heart opens around the star, and how far the eye closes for it, both from 0 to 1. A red star
 * in the same dust has nothing blue to show, and its evening stays as it is. `light` is the color of the star.
 */
export function blueHeart(
  look: Look,
  airs: readonly { tables: AirTables; haze: Look['haze'] }[],
  sine: number,
  light: Rgb,
): { opens: number; closes: number } {
  const found = { opens: 0, closes: 0 };
  for (const { tables, haze } of airs) {
    const here = { ...look, haze };
    const evening = dustyEvening(here, sine);
    if (evening <= 0) continue;
    const [red, , blue] = skyAbove(here, tables, sine, HEART_BESIDE, evening);
    const bluer = (blue * light[2]) / Math.max(red * light[0], 1e-12);
    const opens = (evening * smoothstep(IS_BLUE.from, IS_BLUE.to, bluer)) / airs.length;
    found.opens += opens;
    found.closes += opens * smoothstep(DEEPLY_BLUE.from, DEEPLY_BLUE.to, bluer);
  }
  return found;
}

/** How bright a blue heart may be shown before the eye holds it back (chosen by eye). */
export const HEART_SHOWN = 0.15;
/** What is left of the light in an eye that looks into a deeply blue heart (chosen by eye). */
const HEART_LEAVES = 0.65;
/** Cosines of the angles from the star between which it begins to close, and has closed: 50 and 10 degrees. */
const LOOKS_THERE = { from: Math.cos((50 * Math.PI) / 180), to: Math.cos((10 * Math.PI) / 180) };

/** By how much an eye closes for a blue heart, by the cosine of the angle between its view and the star. */
export const closedForHeart = (closes: number, cosine: number): number =>
  HEART_LEAVES ** (closes * smoothstep(LOOKS_THERE.from, LOOKS_THERE.to, cosine));

/** Light of the star as an eye in orbit sees it, which has got used to a part of its color. */
export function starlightInSpace({ star }: Pick<Look, 'star'>): Rgb {
  if (!star) return [0, 0, 0];
  const seen = adaptedBy(star.color, ADAPTATION);
  return star.color.map((c, i) => star.irradiance * c * seen[i]!) as unknown as Rgb;
}

/**
 * Mean over the lit side of what `ClimateLook` holds for each belt. A locked planet always turns the
 * same side to its star.
 */
function inLight(belts: ArrayLike<number>, locked: boolean): number {
  const lit = Array.from(belts).slice(locked ? belts.length >> 1 : 0);
  return lit.reduce((sum, share) => sum + share, 0) / lit.length;
}

/** Share of the light that the brightest large thing on a planet sends back. */
export function brightestOf(look: Look, locked: boolean): number {
  const { ground, cloud, cloudWorld, climate } = look;
  const few = smoothstep(FEW_CLOUDS.from, FEW_CLOUDS.to, cloud.coverage);
  const core = few > 0 ? cloudDepthAt(CORE.place, cloudGrowth(cloud)) : 0;
  return Math.max(
    luminance(ground.plain),
    cloudWorld ? 0 : luminance(ground.frostColor) * inLight(climate.snow, locked),
    few * (1 - lightThrough(0, core, CORE.sine)) * luminance(cloud.color),
    SMOG * look.smog,
    DARKEST,
  );
}

/** Share of the light that a whole planet sends back, land, sea, and clouds together. */
export function meanOf(look: Look, locked: boolean): number {
  const { ground, cloud, cloudWorld, sea, climate } = look;
  if (cloudWorld) return DECK * luminance(ground.plain);
  const snow = inLight(climate.snow, locked);
  const land = lerp(luminance(ground.plain), luminance(ground.frostColor), snow);
  const water = sea.kind === 'none' ? 0 : sea.coverage;
  const wet = lerp(luminance(sea.color), luminance(sea.iceColor), inLight(climate.ice, locked));
  // Light that the clouds let by crosses them twice, down and up again.
  const through = lightThrough(0, cloud.coverage * cloud.opticalDepth, 2 / 3);
  return lerp(land, wet, water) * through * through + (1 - through) * luminance(cloud.color);
}

/** By how much an eye in orbit opens further where the star stands low in the middle of its view. */
export function openedFor(sine: number): number {
  return Math.pow(2, LOW_STAR.stops * smoothstep(LOW_STAR.from, LOW_STAR.to, sine));
}

/** Factor between light and what the curve of `develop.ts` gets, for an eye in orbit. 1 without a star. */
export function exposureInSpace(look: Look, locked: boolean): number {
  if (!look.star) return 1;
  const white = Math.min(
    WHITE * Math.pow(brightestOf(look, locked), -FOLLOWED),
    EVEN / meanOf(look, locked),
  );
  return (white * Math.PI) / weigh(...starlightInSpace(look));
}

/** Share of a planet under water that no ice covers. */
export function openSeaShare({ sea, climate }: Look): number {
  const frozen = climate.ice.reduce((sum, share) => sum + share, 0) / climate.ice.length;
  return sea.kind === 'none' ? 0 : sea.coverage * (1 - frozen);
}

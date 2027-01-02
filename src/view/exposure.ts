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
import { lightAtSite, sidesOf, skyAbove, type AirTables } from './air.ts';
import { cloudGrowth, cloudDepthAt } from './clouds.ts';
import { weigh } from './develop.ts';
import { dustIn } from './grains.ts';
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

/** Share of the tint of a dusty evening that an eye stops seeing (chosen by eye). */
const DUST_FORGOTTEN = 0.35;
/**
 * What is left of green then. Blue that has gathered around the star is missing in all the rest of the sky, which
 * would look olive. So the sky keeps its rose, and the heart its violet (chosen by eye).
 */
const GREEN_LEFT = 0.92;

/** Depths of dust overhead between which it takes over an evening. Below the first, a sky is as good as clean. */
const DUST_COUNTS = { from: 0.02, to: 0.08 };
/** Shares of dust in all that turns light aside. Where gas lies four times as deep, it alone colors the evening. */
const DUST_RULES = { from: 0.2, to: 0.5 };

/**
 * How far an evening belongs to fine dust, from 0 to 1. There has to be enough of it, more than a little beside
 * the gas, and the star has to be low. The haze of a storm has none left, see `hazeIn`.
 */
export function dustyEvening({ haze, gas }: Pick<Look, 'haze' | 'gas'>, sine: number): number {
  const share = dustIn(haze);
  if (share <= 0) return 0;
  const dust = share * haze.extinction[1] * haze.scaleHeight;
  const clean = gas.extinction[1] * gas.scaleHeight;
  return (
    share *
    smoothstep(DUST_COUNTS.from, DUST_COUNTS.to, dust) *
    smoothstep(DUST_RULES.from, DUST_RULES.to, dust / (dust + clean)) *
    smoothstep(0.38, 0.12, sine)
  );
}

/** The same over a town, where several airs follow each other while a storm rises. */
export const dustyEveningIn = (
  { gas }: Look,
  airs: readonly Pick<Look, 'haze'>[],
  sine: number,
): number =>
  airs.reduce((sum, { haze }) => sum + dustyEvening({ haze, gas }, sine), 0) / airs.length;

/**
 * By how much an eye strengthens each channel that the dust has taken out of the whole sky. That sky is the
 * lamp of such an evening, so a part of its rust is forgotten, and what comes from the star itself turns blue
 * beside it: the heart around it, and every face that looks there. `white` is what the eye sees as white by day,
 * and `dusty` how far the evening belongs to the dust.
 */
export function adaptedToDust(
  look: Look,
  tables: AirTables,
  sine: number,
  white: Rgb,
  dusty = dustyEvening(look, sine),
): Rgb {
  const { sky } = lightAtSite(look, tables, look.floatHeight, Math.max(sine, -0.02));
  const seen = sky.map((c, i) => c * white[i]! + 1e-6) as unknown as Rgb;
  const [warm, , cold] = adaptedBy(seen, DUST_FORGOTTEN * dusty);
  // An eye follows from warm to cold, and hardly from green to violet. Else the star would turn teal.
  return [warm, Math.sqrt(warm * cold) * GREEN_LEFT ** dusty, cold];
}

/** Share of the glow of fine dust that stands so wide around the star that no ridge or roof before it hides it. */
export const SPILLS = 0.6;
/** How much more the band above a low star gives a face that looks there than level ground. See `duskOver`. */
const BAND_FACES = 3.3;

/**
 * How much of the light of the whole sky comes from the glow above a low star, for each channel. It falls on
 * level ground at a flat angle, and fully on every wall, slope, and person that looks there.
 */
export function glowInSky(look: Look, tables: AirTables, sine: number): Rgb {
  const low = Math.max(sine, 0.03);
  const { direct, sky } = lightAtSite(look, tables, look.floatHeight, low);
  const { halo } = sidesOf(tables, low);
  return halo.map((c, i) =>
    Math.min(0.85, (SPILLS * c * direct[i]!) / (Math.max(sky[i]!, 1e-9) * BAND_FACES)),
  ) as unknown as Rgb;
}

/** How far from the star its glow is still a large thing in the picture, in radians. */
const GLOW_BESIDE = 0.1;
/** About as bright as it may be shown there, where 1 is white (chosen by eye). */
const GLOW_SHOWN = 1.3;

/**
 * By how much an eye closes because fine dust glows around the star, from 0 to 1. The glow keeps its color
 * only as long as it is not white, and only the star itself may be brighter than that.
 */
export function closedForGlow(
  look: Look,
  airs: readonly { tables: AirTables; haze: Look['haze'] }[],
  sine: number,
  white: Rgb,
  exposure: number,
): number {
  let bright = 0;
  for (const { tables, haze } of airs) {
    const seen = skyAbove({ ...look, haze }, tables, sine, GLOW_BESIDE);
    bright += Math.max(...seen.map((c, i) => c * white[i]!)) / airs.length;
  }
  return 1 / Math.hypot(1, (bright * exposure) / GLOW_SHOWN);
}

/** Light that a face turned to the glow gets from it, against what it gets from star and sky together (chosen by eye). */
const ARRIVES = 0.55;
/** Blue against red in the glow, between which it counts as blue. */
const IS_BLUE = { from: 1, to: 1.6 };

/**
 * Light of a blue glow on whatever faces it. An artistic choice: real faces get more of it than the picture can
 * show, but all colors of it together, and so it would hardly look blue on them. Its color, and where it is at all,
 * follow from the same dust, gas, and star as the glow itself. `light` is that of the star as the eye sees it.
 */
export function glowArriving(
  look: Look,
  airs: readonly { tables: AirTables; haze: Look['haze'] }[],
  sine: number,
  light: Rgb,
): Rgb {
  const dusty = look.glowArrives ? dustyEveningIn(look, airs, sine) : 0;
  const share = dusty * smoothstep(-0.08, 0.03, sine);
  if (share <= 0) return [0, 0, 0];
  const glow: [number, number, number] = [0, 0, 0];
  let faces = 0;
  for (const { tables, haze } of airs) {
    const { direct, sky } = lightAtSite(look, tables, look.floatHeight, sine);
    const seen = skyAbove({ ...look, haze }, tables, sine, GLOW_BESIDE);
    for (const c of [0, 1, 2] as const) glow[c] += seen[c] * light[c];
    const face = light.map((c, i) => c * (0.7 * direct[i]! + sky[i]!)) as unknown as Rgb;
    faces += luminance(face) / airs.length;
  }
  const blue = smoothstep(IS_BLUE.from, IS_BLUE.to, glow[2] / Math.max(glow[0], 1e-9));
  const sent = (ARRIVES * share * blue * faces) / Math.max(luminance(glow), 1e-9);
  return glow.map((c) => c * sent) as unknown as Rgb;
}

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

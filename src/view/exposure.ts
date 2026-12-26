/**
 * How far an eye in orbit opens.
 *
 * It opens for the brightest large thing in view, as somebody with a camera would, and that thing
 * then looks nearly white. All else keeps its place below it: the land is darker than the clouds,
 * and the sea is darker than the land. The height of the star does not count, so a low star gives a
 * dark picture, as in a photograph.
 */

import { smoothstep } from '../core/math.ts';
import { lightThrough } from '../core/planet/physics.ts';
import { cloudCore, cloudDepthAt } from './clouds.ts';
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
/** Clouds that cover less than this are no large thing. */
const FEW_CLOUDS = { from: 0.012, to: 0.05 };
/** Where in a cloud its brightness is measured, and under which height of the star. */
const CORE = { place: 0.9, sine: 0.8 };
/** What thick smog sends back. */
const SMOG = 0.4;

const luminance = (c: Rgb): number => c[0] * 0.2126 + c[1] * 0.7152 + c[2] * 0.0722;

/** By how much an eye strengthens or weakens each channel after it has got used to a light. */
export function adaptedBy(white: Rgb, share: number): Rgb {
  const mean = luminance(white);
  return white.map((c) => Math.pow(mean / Math.max(c, 1e-6), share)) as unknown as Rgb;
}

/** Light of the star as an eye in orbit sees it, which has got used to a part of its color. */
export function starlightInSpace({ star }: Pick<Look, 'star'>): Rgb {
  if (!star) return [0, 0, 0];
  const seen = adaptedBy(star.color, ADAPTATION);
  return star.color.map((c, i) => star.irradiance * c * seen[i]!) as unknown as Rgb;
}

/** Share of the lit side that lies under snow. A locked planet always turns the same side to its star. */
function snowInLight({ climate }: Look, locked: boolean): number {
  const band = locked ? climate.snow.slice(climate.snow.length >> 1) : climate.snow;
  return band.reduce((sum, share) => sum + share, 0) / band.length;
}

/** Share of the light that the brightest large thing on a planet sends back. */
export function brightestOf(look: Look, locked: boolean): number {
  const { ground, cloud, cloudWorld } = look;
  const few = smoothstep(FEW_CLOUDS.from, FEW_CLOUDS.to, cloud.coverage);
  const core = few > 0 ? cloudDepthAt(CORE.place, cloudCore(cloud)) : 0;
  return Math.max(
    luminance(ground.plain),
    cloudWorld ? 0 : luminance(ground.frostColor) * snowInLight(look, locked),
    few * (1 - lightThrough(0, core, CORE.sine)) * luminance(cloud.color),
    SMOG * look.smog,
    DARKEST,
  );
}

/** Factor between light and what the curve of `develop.ts` gets, for an eye in orbit. 1 without a star. */
export function exposureInSpace(look: Look, locked: boolean): number {
  if (!look.star) return 1;
  const white = WHITE * Math.pow(brightestOf(look, locked), -FOLLOWED);
  return (white * Math.PI) / weigh(...starlightInSpace(look));
}

/** Share of a planet under water that no ice covers. */
export function openSeaShare({ sea, climate }: Look): number {
  const frozen = climate.ice.reduce((sum, share) => sum + share, 0) / climate.ice.length;
  return sea.kind === 'none' ? 0 : sea.coverage * (1 - frozen);
}

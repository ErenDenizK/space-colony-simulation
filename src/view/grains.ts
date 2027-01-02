/**
 * How large the grains of dust are that stay up in the air, and how light bends around them.
 *
 * Fine dust throws blue light nearly straight on, and red light wider. So a low star behind it stands in a
 * blue heart, and the rest of the sky keeps the color of the dust. How wide that heart is follows from the
 * size of the grains, and that from how fast they fall on this world.
 */
import { lerp } from '../core/math.ts';
import type { PlanetFacts } from '../core/planet/physics.ts';
import type { Medium, Rgb } from './look.ts';

/**
 * Days that a grain takes to fall through one height of the air, for the size that is still up long after a
 * storm. Chosen: 60 days would give Mars grains of 1.4 micrometers, close to the 1.5 that were measured there
 * (from memory). The double gives finer grains, whose blue is wide enough to be seen in a picture.
 */
const DAYS_UP = 120;
/** Rock, in kilograms per cubic meter. */
const DENSITY = 2650;
/** Middle of what each color stands for, in micrometers. */
const WAVES: Rgb = [0.61, 0.545, 0.455];
/** Radius of the smallest and the largest grains that are drawn. Larger ones would only show as a white star. */
const SIZES = { from: 0.3, to: 6 } as const;
/** Half of all light that a grain takes from a beam goes around it and never enters it (Babinet). */
const AROUND = 0.5;
/**
 * How much more blue light than red bends around the grains, as a power of the wave. Among them are many that
 * are smaller than a wave of light, and red hardly notices those. One size of grain alone would make the heart
 * 1.8 times as blue as its star, and before this law it was 3 times. So the pale halo of a cool star turned
 * white. Chosen so that hardly any halo is less blue than it was.
 */
const FINEST = 3.5;
/** What each color has of the `share` of blue. */
export const BENDS = WAVES.map((wave) => (WAVES[2] / wave) ** FINEST) as unknown as Rgb;

/** Radius of a grain that falls so slowly, in micrometers (Stokes, with Cunningham's slip for thin air). */
export function grainMicrometers({
  site: { pressureBar, temperatureKelvin },
  gravity,
  meanMolarMass,
  scaleHeightKilometers,
}: Pick<PlanetFacts, 'site' | 'gravity' | 'meanMolarMass' | 'scaleHeightKilometers'>): number {
  // Air, nitrogen, and carbon dioxide are all within a third of this.
  const viscosity = 1.5e-5 * (temperatureKelvin / 300) ** 0.75;
  const pascals = Math.max(pressureBar * 1e5, 1);
  const freeWay =
    (viscosity / pascals) *
    Math.sqrt((Math.PI * 8.314 * temperatureKelvin) / ((2 * meanMolarMass) / 1000));
  const speed = (scaleHeightKilometers * 1000) / (DAYS_UP * 86_400);
  // Speed is k r (r + 1.26 way), solved for the radius.
  const k = (2 * DENSITY * gravity) / (9 * viscosity);
  const half = 0.63 * freeWay;
  const radius = 1e6 * (Math.sqrt(half * half + speed / k) - half);
  return Math.min(SIZES.to, Math.max(SIZES.from, radius));
}

/** Light that bends around grains in a medium. */
export interface Bent {
  /** How strongly it goes straight on, from 0 to 1. The shorter the wave, the more. */
  forward: Rgb;
  /** Its share of the blue light that is lost, and the other colors have less of it, see `BENDS`. */
  share: number;
}

/** `dust` is the share of dust in the haze. A lobe is as high in its middle as that of a disc of this size. */
export function bentAround(micrometers: number, dust: number): Bent {
  const forward = WAVES.map((wave) => {
    const round = ((2 * Math.PI * micrometers) / wave) ** 2;
    return 1 - (Math.sqrt(1 + 8 * round) - 1) / (2 * round);
  }) as unknown as Rgb;
  return { forward, share: AROUND * dust };
}

/** Share of light that turns by an angle of this cosine, per steradian (Henyey and Greenstein). */
export const lobe = (g: number, cosine: number): number =>
  (1 - g * g) / (4 * Math.PI * Math.pow(1 + g * g - 2 * g * cosine, 1.5));

/** Of the light that haze scatters, how much has only bent around a grain. */
const aroundIn = (albedo: Rgb, { share }: Bent, channel: number): number =>
  (share * BENDS[channel]!) / Math.max(albedo[channel]!, share);

/** Mean cosine of the angle by which light turns that goes through a grain, as a share of its `forward`. */
export const THROUGH = 0.75;

/** How haze turns light aside in one channel, by the cosine of the angle. The shaders use the same mix. */
export function hazePhase(
  { albedo, forward, bent }: Medium,
  channel: number,
  cosine: number,
): number {
  const through = 0.82 * lobe(forward[channel]!, cosine) + 0.18 * lobe(-0.25, cosine);
  if (!bent || bent.share <= 0) return through;
  const around = aroundIn(albedo, bent, channel);
  return lerp(through, lobe(bent.forward[channel]!, cosine), around);
}

/** The part of it that only bends around grains. Its lobe is narrow, so whoever adds up a sky asks for it apart. */
export function bentPhase({ albedo, bent }: Medium, channel: number, cosine: number): number {
  if (!bent || bent.share <= 0) return 0;
  const around = aroundIn(albedo, bent, channel);
  return around * lobe(bent.forward[channel]!, cosine);
}

/** Share of the scattered light that goes straight on, as if nothing had met it. */
export function straightOn({ albedo, forward, bent }: Medium, channel: number): number {
  const through = THROUGH * forward[channel]!;
  if (!bent || bent.share <= 0) return through;
  const around = aroundIn(albedo, bent, channel);
  return lerp(through, bent.forward[channel]!, around);
}

/** What of it is left where something else than dust joins the haze. `share` is that of the old haze. */
export const bentLeft = (bent: Bent | undefined, share: number): Bent | undefined =>
  bent && { ...bent, share: bent.share * share };

/** Share of fine dust in a haze, from 0 to 1. */
export const dustIn = ({ bent }: Medium): number => (bent?.share ?? 0) / AROUND;

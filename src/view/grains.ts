/**
 * How large the grains of dust are that stay up in the air, and how light bends around them.
 *
 * Fine dust throws blue light nearly straight on, and red light wider. So a low star behind it stands in a
 * blue heart, and the rest of the sky keeps the color of the dust. How wide that heart is follows from the
 * size of the grains, and that from how fast they fall on this world.
 */
import { lerp, smoothstep } from '../core/math.ts';
import type { PlanetFacts } from '../core/planet/physics.ts';
import { weigh } from './develop.ts';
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
const BENDS = WAVES.map((wave) => (WAVES[2] / wave) ** FINEST) as unknown as Rgb;
/**
 * Cosines of the angles from the star between which its heart begins and is whole: 50 and 20 degrees. Everything
 * outside is the picture as it is without dust that bends light, and the land and the sky there stay as loved.
 */
const HEART = { from: Math.cos((50 * Math.PI) / 180), to: Math.cos((20 * Math.PI) / 180) };

/** How strongly the eye holds back what is too bright there. At 0.5, all of it would be equally bright (chosen). */
const HOLDS = 0.28;
/** How much stronger colors get where it does. A darker sky would else look dull, rust and blue alike (chosen). */
const DEEPENS = 0.3;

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
  /** Share of fine dust in the haze, from 0 to 1. Only that bends light where one can see it. */
  dust: number;
}

/** A lobe is as high in its middle as that of a disc of this size. */
export function bentAround(micrometers: number, dust: number): Bent {
  const forward = WAVES.map((wave) => {
    const round = ((2 * Math.PI * micrometers) / wave) ** 2;
    return 1 - (Math.sqrt(1 + 8 * round) - 1) / (2 * round);
  }) as unknown as Rgb;
  return { forward, dust };
}

/** Share of light that turns by an angle of this cosine, per steradian (Henyey and Greenstein). */
export const lobe = (g: number, cosine: number): number =>
  (1 - g * g) / (4 * Math.PI * Math.pow(1 + g * g - 2 * g * cosine, 1.5));

/** How much a direction belongs to the heart around a star, by the cosine of the angle between them. */
export const heartAt = (cosine: number): number => smoothstep(HEART.from, HEART.to, cosine);

/** How haze turns light aside in one channel, by the cosine of the angle, as it does at every hour. */
export const hazePhase = (forward: number, cosine: number): number =>
  0.82 * lobe(forward, cosine) + 0.18 * lobe(-0.25, cosine);

/**
 * The same on an evening that belongs to fine dust by this share, see `dustyEvening`. Only in the heart around
 * the star, the part of the light is told apart that bends around grains.
 */
export function eveningPhase(
  { albedo, forward, bent }: Medium,
  channel: number,
  cosine: number,
  evening: number,
): number {
  const usual = hazePhase(forward[channel]!, cosine);
  if (!bent || evening <= 0) return usual;
  const around = (AROUND * BENDS[channel]!) / Math.max(albedo[channel]!, AROUND);
  return lerp(usual, lobe(bent.forward[channel]!, cosine), around * evening * heartAt(cosine));
}

/** What of it is left where something else joins the haze. `share` is that of the old haze. */
export const bentLeft = (bent: Bent | undefined, share: number): Bent | undefined =>
  bent && { ...bent, dust: bent.dust * share };

/**
 * Light of the sky around a star as an eye sees it, which closes there for a glow brighter than `limit`. So the
 * glow keeps its color, which would else burn out to white. `heart` is how far it belongs to an open heart. The eye
 * is ahead of it, or the glow of a heart that only begins to open would outshine a red star.
 */
export function heldBack(light: Rgb, heart: number, limit: number): Rgb {
  const gray = weigh(...light);
  const holds = 1 - (1 - heart) ** 3;
  const held = lerp(1, (1 + (gray / limit) ** 2) ** -HOLDS, holds);
  return light.map(
    (c) => held * Math.max(gray + (c - gray) * (1 + DEEPENS * holds), 0.5 * c),
  ) as unknown as Rgb;
}

/** `eveningPhase` for a program that walks through the air, and how the eye holds back what it sees there. */
export const HEART_PROGRAM = /* glsl */ `
uniform vec4 uHazeBent; // how strongly light goes straight on that bends around grains, and how far a blue heart opens
uniform float uHeartLimit; // brightness from which on the eye holds light back around the star
float heartAt(float cosine) { return uHazeBent.w <= 0.0 ? 0.0 : uHazeBent.w * smoothstep(${HEART.from.toFixed(5)}, ${HEART.to.toFixed(5)}, cosine); }
vec3 eveningPhase(vec3 usual, float cosine, float heart) {
  if (heart <= 0.0) return usual;
  vec3 around = vec3(${BENDS.map((part) => (AROUND * part).toFixed(4)).join(', ')}) / max(uHazeAlbedo, vec3(${AROUND.toFixed(2)}));
  return mix(usual, vec3(lobe(uHazeBent.r, cosine), lobe(uHazeBent.g, cosine), lobe(uHazeBent.b, cosine)), around * heart);
}
vec3 heldBack(vec3 light, float heart) {
  if (heart <= 0.0) return light;
  float gray = dot(light, vec3(0.25, 0.6, 0.15));
  float over = gray / uHeartLimit;
  float rest = 1.0 - heart;
  float holds = 1.0 - rest * rest * rest;
  vec3 deeper = max(mix(vec3(gray), light, 1.0 + ${DEEPENS.toFixed(2)} * holds), 0.5 * light);
  return deeper * mix(1.0, pow(1.0 + over * over, -${HOLDS.toFixed(3)}), holds);
}
`;

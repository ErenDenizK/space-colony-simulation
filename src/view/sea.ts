/**
 * The sea in the picture: which waves run on it, and where they are at any moment.
 *
 * The longest waves, down to about a third of the length that carries the most energy, are a short
 * list. The shader and `swellAt` add them up with the same formula, so a raft can ride them. All
 * shorter waves live in one repeating texture that only bends the light.
 */

import { TAU, clamp, lerp, smoothstep } from '../core/math.ts';
import {
  LIQUID_METHANE,
  OPEN_SEA_FETCH_METERS,
  SEA_WATER,
  meanSquareSlope,
  whitecapShare,
  windSea,
  type Liquid,
  type WaveCauses,
} from '../core/planet/waves.ts';
import type { PlanetFacts } from '../core/planet/physics.ts';
import { RandomStream } from '../core/random.ts';
import type { Rgb, SeaLook } from './look.ts';
import { runUp } from './shore.ts';

/** Number of long waves. The shader counts on it. */
export const SWELL_WAVES = 10;
/** Number of times that the texture of short waves is laid over the sea. */
export const CHOP_LAYERS = 4;
/** Two more layers, stretched, stand for the long waves where the eye is far away. */
export const FAR_LAYERS = 2;

/** Everything about a sea that no weather changes. */
export interface SeaCauses {
  /** Wind on a calm day, in meters per second. */
  wind: number;
  gravity: number;
  airDensity: number;
  liquid: Liquid;
  fetchMeters: number;
  /** Depth of a usual storm here, as an optical depth. */
  stormDepth: number;
  /** Direction in which the waves travel, as an angle around y, as for headings. */
  heading: number;
  /** Share of the light that the liquid mirrors when it comes from straight above. */
  mirror: number;
  /** Share of red, green, and blue that a meter of the liquid swallows, as a power of e. */
  swallow: Rgb;
}

/** Wind of a full storm, in units of the wind on a calm day (invented). */
const STORM_WIND = 1.8;

/** How much of a storm's sea still arrives from far away on a calm day (invented). */
const OLD_SWELL = 0.035;
const OLD_SWELL_LIMIT_METERS = 0.35;

export function seaCauses(
  look: Pick<SeaLook, 'kind'>,
  facts: PlanetFacts,
  heading: number,
  fetchMeters: number,
): SeaCauses | null {
  if (look.kind === 'none') return null;
  const methane = look.kind === 'methane';
  return {
    wind: facts.site.windMetersPerSecond,
    gravity: facts.gravity,
    airDensity: facts.site.airDensity,
    liquid: methane ? LIQUID_METHANE : SEA_WATER,
    fetchMeters: clamp(fetchMeters, 1000, OPEN_SEA_FETCH_METERS),
    stormDepth: facts.stormOpticalDepth,
    heading,
    // From the refractive indices, 1.34 and about 1.28 (textbook values).
    mirror: methane ? 0.015 : 0.021,
    // Clear sea water swallows red within a few meters (Pope and Fry 1997, from memory). What
    // drifts in it near a shore swallows all colors, and most of it blue (invented).
    swallow: methane ? [0.16, 0.24, 0.42] : [0.5, 0.24, 0.27],
  };
}

/** Slope of the beach for which people work out how far a storm reaches, in meters per meter. */
const USUAL_BEACH = 0.1;

/** How high the worst storm of a sea climbs an open beach, in meters above the still water. */
export function stormReach(look: Pick<SeaLook, 'kind'>, facts: PlanetFacts): number {
  const causes = seaCauses(look, facts, 0, OPEN_SEA_FETCH_METERS);
  if (!causes) return 0;
  const { heightMeters, lengthMeters } = seaState(causes, seaScale(causes), causes.stormDepth);
  return runUp(heightMeters, lengthMeters, USUAL_BEACH);
}

/** How hard the wind pushes the ice on a frozen sea, from 0 without wind to 1 (invented). */
export function icePush({ airDensity, wind }: Pick<SeaCauses, 'airDensity' | 'wind'>): number {
  return smoothstep(0, 60, airDensity * wind * wind);
}

/**
 * Height to which ice climbs a shore, in meters (invented). Wind pushes slabs of it far up. Without
 * wind, a sheet still grows a little each time a crack in it fills and freezes, and lifts its rim.
 */
export function iceReach({ site }: PlanetFacts): number {
  const push = icePush({ airDensity: site.airDensity, wind: site.windMetersPerSecond });
  return lerp(0.5, 2.2, push);
}

/** The wind over the sea while a storm of some optical depth hangs there. */
export function windIn(causes: SeaCauses, storm: number): number {
  const share = clamp(storm / Math.max(causes.stormDepth, 0.1), 0, 1.25);
  return causes.wind * (1 + (STORM_WIND - 1) * share);
}

/** One long wave. Its height is a cosθ + ½ k a² cos 2θ, which has narrow crests and wide troughs. */
export interface Wave {
  /** Wave vector along x and z, in radians per meter. */
  x: number;
  z: number;
  /** Half of its height, in meters. */
  amplitude: number;
  /** In radians per second. */
  frequency: number;
  /** In radians, at the start of time. */
  phase: number;
}

/** What the wind has made of a sea at some moment. */
export interface SeaState {
  swell: readonly Wave[];
  /** Height of the highest third of the waves, in meters, old swell included. */
  heightMeters: number;
  /** Length of the waves that carry the most energy, in meters. */
  lengthMeters: number;
  /** Mean square slope of each layer of short waves, and of the ripples that no layer holds. */
  chop: readonly number[];
  ripples: number;
  /** Share of the sea under whitecaps. */
  whitecaps: number;
  /** How far foam is drawn out along the wind, from 0 to 1. */
  streaks: number;
}

/** Turns away from the wind, in radians, for the long waves. Short ones spread wider. */
const TURNS = [0.12, -0.36, 0.31, -0.08, 0.58, -0.7, 0.24, -0.45, 0.78, -0.2];

/** Share of a wind sea's energy in waves slower than `frequency` (Pierson and Moskowitz 1964). */
function energyBelow(frequency: number, peak: number): number {
  const ratio = peak / frequency;
  return Math.exp(-1.25 * ratio * ratio * ratio * ratio);
}

/** Lengths of waves and sizes of the texture that stay the same in every weather. */
export interface SeaScale {
  /** Borders between the long waves, as angular frequencies. */
  borders: readonly number[];
  /** Width of one copy of the texture for each layer, in meters. */
  tiles: readonly number[];
}

export function seaScale(causes: SeaCauses): SeaScale {
  const { gravity } = causes;
  const calm = windSea(causesIn(causes, 0));
  const storm = windSea(causesIn(causes, causes.stormDepth));
  const frequencyOf = (length: number): number =>
    Math.sqrt((TAU * gravity) / clamp(length, 12, 420));
  // Where the usual wind raises nothing, the waves of a storm set the scale.
  const usual = calm.peakWavelengthMeters || storm.peakWavelengthMeters * 0.4 || 30;
  const slowest = 0.8 * frequencyOf(Math.max(storm.peakWavelengthMeters, usual));
  const fastest = 1.8 * frequencyOf(usual);
  const step = Math.pow(fastest / slowest, 1 / SWELL_WAVES);
  const borders = Array.from({ length: SWELL_WAVES + 1 }, (_, i) => slowest * Math.pow(step, i));
  const shortest = (TAU * gravity) / (fastest * fastest);
  const widest = CHOP_SLOWEST * shortest;
  return { borders, tiles: [1, 1 / 1.37, 1 / 9.3, 1 / 83, 8, 5.7].map((share) => widest * share) };
}

function causesIn(causes: SeaCauses, storm: number): WaveCauses {
  return {
    windMetersPerSecond: windIn(causes, storm),
    gravity: causes.gravity,
    airDensity: causes.airDensity,
    fetchMeters: causes.fetchMeters,
    liquid: causes.liquid,
  };
}

/** The sea under a storm of some optical depth. 0 is calm weather. */
export function seaState(causes: SeaCauses, scale: SeaScale, storm = 0): SeaState {
  const { gravity, heading } = causes;
  const now = causesIn(causes, storm);
  const waves = windSea(now);
  const worst = windSea(causesIn(causes, causes.stormDepth));
  const old = Math.min(worst.significantHeightMeters * OLD_SWELL, OLD_SWELL_LIMIT_METERS);
  const peak = waves.peakPeriodSeconds > 0 ? TAU / waves.peakPeriodSeconds : Infinity;
  const energy = (waves.significantHeightMeters / 4) ** 2;
  let steepness = 0;
  const swell = TURNS.map((turn, i): Wave => {
    const [from, to] = [scale.borders[i]!, scale.borders[i + 1]!];
    const frequency = Math.sqrt(from * to);
    let own = Number.isFinite(peak)
      ? energy * (energyBelow(to, peak) - (i === 0 ? 0 : energyBelow(from, peak)))
      : 0;
    // Two waves from storms far away are left even in still air.
    if (i === 1 || i === 2) own += (old / 4) ** 2 / 2;
    const length = (frequency * frequency) / gravity;
    const amplitude = Math.min(Math.sqrt(2 * own), 0.16 / length);
    steepness += (amplitude * length) ** 2 / 2;
    const angle = heading + turn;
    return {
      x: Math.sin(angle) * length,
      z: Math.cos(angle) * length,
      amplitude,
      frequency,
      phase: (i * 2.399963 + 1.3) % TAU,
    };
  });
  // Every octave of the shorter waves is about equally steep.
  const left = Math.max(meanSquareSlope(now) - steepness, 0.0022);
  return {
    swell,
    heightMeters: Math.hypot(waves.significantHeightMeters, old),
    // In still air, only the swell of far storms is left.
    lengthMeters: waves.peakWavelengthMeters || worst.peakWavelengthMeters || 30,
    chop: [0.15, 0.15, 0.3, 0.28].map((share) => share * left),
    ripples: 0.12 * left,
    whitecaps: whitecapShare(now),
    streaks: smoothstep(7, 16, now.windMetersPerSecond),
  };
}

/** Depth at which the ground no longer holds the swell back, in meters. */
export function openDepth(heightMeters: number): number {
  return 1 + 2.5 * heightMeters;
}

/** Height and slope of the water. */
export interface Ride {
  /** Above the still sea, in meters. */
  height: number;
  /** Rise per meter toward x and z. */
  slopeX: number;
  slopeZ: number;
}

/** Angle of a wave at the origin, kept small so that 32-bit numbers can hold it. */
export function phaseAt({ frequency, phase }: Wave, seconds: number): number {
  return (((phase - frequency * seconds) % TAU) + TAU) % TAU;
}

/**
 * Where the long waves lift the water at a place and time, for whatever floats on it. `open` is the
 * share of them that is left there. The shader draws the same surface near the settlement
 * (`swellHeight` in `shaders/sea.ts`).
 */
export function swellAt(
  { swell }: SeaState,
  x: number,
  z: number,
  seconds: number,
  open = 1,
): Ride {
  const ride: Ride = { height: 0, slopeX: 0, slopeZ: 0 };
  for (const wave of swell) {
    const angle = wave.x * x + wave.z * z + phaseAt(wave, seconds);
    const steep = wave.amplitude * Math.hypot(wave.x, wave.z);
    ride.height += open * wave.amplitude * (Math.cos(angle) + 0.5 * steep * Math.cos(2 * angle));
    const slope = -open * wave.amplitude * (Math.sin(angle) + steep * Math.sin(2 * angle));
    ride.slopeX += slope * wave.x;
    ride.slopeZ += slope * wave.z;
  }
  return ride;
}

/** Waves per tile, at the long and at the short end of the texture. */
const CHOP_SLOWEST = 5;
const CHOP_FASTEST = 60;
export const CHOP_SIZE = 256;

/** One size of the texture of short waves. */
export interface ChopLevel {
  size: number;
  /** Slope along and across the wind, height, and square of the slope, all with a spread of 1. */
  data: Float32Array;
}

/**
 * Short waves as a texture that repeats without a seam, with its own smaller copies. Each copy
 * keeps the mean square of the slopes that it has averaged away. The shader turns that part into
 * roughness, so a sea looks as bright from afar as from close by, and nothing flickers (after
 * Olano and Baker 2010, "LEAN mapping", from memory).
 */
export function buildChop(): ChopLevel[] {
  const size = CHOP_SIZE;
  const random = new RandomStream('chop');
  const sines = Float32Array.from({ length: size }, (_, i) => Math.sin((i / size) * TAU));
  const count = 150;
  const data = new Float32Array(size * size * 4);
  let heights = 0;
  for (let w = 0; w < count; w += 1) {
    const length = CHOP_SLOWEST * Math.pow(CHOP_FASTEST / CHOP_SLOWEST, (w + 0.5) / count);
    const angle = clamp(random.normal(0, 0.65), -1.25, 1.25);
    const across = Math.round(Math.sin(angle) * length);
    const along = Math.max(1, Math.round(Math.cos(angle) * length));
    const shift = random.integer(0, size - 1);
    const steep = Math.sqrt(2 / count / (1 + 0.3 * 0.3));
    const tall = steep / Math.hypot(along, across);
    heights += (tall * tall) / 2;
    const [slopeX, slopeY] = [
      (steep * along) / Math.hypot(along, across),
      (steep * across) / Math.hypot(along, across),
    ];
    for (let y = 0; y < size; y += 1)
      for (let x = 0; x < size; x += 1) {
        const at = (y * size + x) * 4;
        const turn = (along * x + across * y + shift) & (size - 1);
        // Crests are sharper than troughs.
        const sine = sines[turn]! + 0.3 * sines[(2 * turn) & (size - 1)]!;
        data[at] = data[at]! - slopeX * sine;
        data[at + 1] = data[at + 1]! - slopeY * sine;
        data[at + 2] = data[at + 2]! + tall * sines[(turn + size / 4) & (size - 1)]!;
      }
  }
  for (let at = 0; at < data.length; at += 4) {
    data[at + 2] = data[at + 2]! / Math.sqrt(heights);
    data[at + 3] = data[at]! ** 2 + data[at + 1]! ** 2;
  }
  const levels: ChopLevel[] = [{ size, data }];
  for (let from = levels[0]!; from.size > 1; from = levels.at(-1)!) levels.push(halved(from));
  return levels;
}

function halved(from: ChopLevel): ChopLevel {
  const size = from.size / 2;
  const data = new Float32Array(size * size * 4);
  for (let y = 0; y < size; y += 1)
    for (let x = 0; x < size; x += 1)
      for (let c = 0; c < 4; c += 1) {
        const at = (dx: number, dy: number): number =>
          from.data[((y * 2 + dy) * from.size + x * 2 + dx) * 4 + c]!;
        data[(y * size + x) * 4 + c] = (at(0, 0) + at(1, 0) + at(0, 1) + at(1, 1)) / 4;
      }
  return { size, data };
}

/** Turns of the layers against the wind, in radians. */
const LAYER_TURNS = [0.28, -0.47, 0.5, -0.6, 0.12, -0.3];

/**
 * How the texture lies on the sea at a moment, four numbers for each layer: its axis along the
 * wind, divided by its width, and how far it has moved, in tiles.
 */
export function chopPlaces(
  { gravity, heading }: SeaCauses,
  { tiles }: SeaScale,
  seconds: number,
): Float32Array {
  const places = new Float32Array((CHOP_LAYERS + FAR_LAYERS) * 4);
  tiles.forEach((tile, i) => {
    const angle = heading + LAYER_TURNS[i]!;
    // Each layer runs as fast as its middle waves would.
    const speed = Math.sqrt((gravity * tile) / 14 / TAU);
    places.set(
      [Math.sin(angle) / tile, Math.cos(angle) / tile, -(((speed * seconds) / tile) % 1), i * 0.37],
      i * 4,
    );
  });
  return places;
}

/** How many standard deviations above the mean the highest `share` of the waves begins. */
export function deviationOf(share: number): number {
  // Abramowitz and Stegun 26.2.22, a rational approximation good to 0.003.
  const t = Math.sqrt(-2 * Math.log(clamp(share, 1e-9, 0.5)));
  return t - (2.30753 + 0.27061 * t) / (1 + 0.99229 * t + 0.04481 * t * t);
}

/** Seconds between two waves that run up the beach. It stays the same in every weather. */
export function surfPeriod({ borders }: SeaScale): number {
  return clamp(TAU / borders[Math.round(SWELL_WAVES * 0.6)]!, 3, 14);
}

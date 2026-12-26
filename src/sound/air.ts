/**
 * How sound travels in the air of a world.
 *
 * Three things follow from the gas, its pressure, and its warmth: how fast sound is, how hard a
 * wall that shakes can push the air, and how much of a tone is swallowed on each meter. Molecules
 * take up energy as vibration, but only if a wave leaves them time. That gives thin carbon dioxide
 * two speeds of sound and swallows most of what is higher than a hum.
 *
 * `docs/model.md` compares the results with what the microphones on Mars have measured.
 */

import { exp, power, smoothstep } from '../core/math.ts';
import type { AirMix } from '../core/planet/parameters.ts';
import type { PlanetFacts } from '../core/planet/physics.ts';

const GAS_CONSTANT = 8.314462618;
/** Decibels that one factor of e makes in pressure. */
const DECIBELS_PER_NEPER = 8.686;
/** Density times speed of sound of Earth's air at 20 °C, in pascal seconds per meter. */
export const EARTH_IMPEDANCE = 413;

/** What keeps sound going in a gas, or eats it up. */
interface Gas {
  /** Heat capacity at constant pressure without any vibration, in units of the gas constant. */
  rigid: (kelvin: number) => number;
  /** Vibrations that sound can feed: temperature in kelvin, and how many there are of each. */
  vibrations: readonly (readonly [kelvin: number, count: number])[];
  /** Frequency at which vibrations just keep up in dry and in moist air, in hertz per bar. */
  relaxation: readonly [dry: number, moist: number];
  /** Viscosity relative to that of Earth's air at the same warmth. */
  thick: number;
}

/**
 * Textbook values, from memory, except for the relaxation of carbon dioxide: it is set so that it
 * comes out at 240 Hz on Mars, where the microphones of Perseverance found it. Water vapor hands
 * vibration on. Its effect on oxygen and nitrogen is that of ISO 9613-1 at 20 °C and half of the
 * vapor that air can hold. For the other gases it is estimated.
 */
const GASES: Record<keyof AirMix, Gas> = {
  co2: {
    rigid: () => 3.5,
    vibrations: [
      [960, 2],
      [1_930, 1],
    ],
    relaxation: [39_000, 400_000],
    thick: 0.8,
  },
  n2: { rigid: () => 3.5, vibrations: [[3_350, 1]], relaxation: [9, 330], thick: 0.97 },
  o2: { rigid: () => 3.5, vibrations: [[2_256, 1]], relaxation: [24, 37_000], thick: 1.12 },
  // Below about 150 K, hydrogen also stops turning.
  h2: {
    rigid: (kelvin) => 2.5 + 1 / (1 + power(145 / kelvin, 3.2)),
    vibrations: [],
    relaxation: [1, 1],
    thick: 0.49,
  },
  ch4: {
    rigid: () => 4,
    vibrations: [
      [1_880, 3],
      [2_200, 2],
    ],
    relaxation: [130_000, 300_000],
    thick: 0.6,
  },
};
const PRANDTL = 0.7;

export interface AirSound {
  /** Kilograms per cubic meter where the town is. */
  density: number;
  /** Meters per second, for tones far below and far above the relaxation of the gas. */
  slow: number;
  fast: number;
  /** Pressure that a wall makes for each meter per second with which it shakes. */
  impedance: number;
  /** Swallowed by friction and by the flow of warmth, in decibels per meter at 1 Hz. */
  friction: number;
  /** What each gas swallows: most decibels per meter, reached far above this frequency. */
  relaxing: readonly { hertz: number; decibelsPerMeter: number }[];
  /** Kinematic viscosity, in square meters per second. It decides whether a rope can sing. */
  viscosity: number;
  /** How far the air can carry sound to an ear at all, from 0 without air to 1. */
  carries: number;
}

export const NO_AIR: AirSound = {
  density: 0,
  slow: 0,
  fast: 0,
  impedance: 0,
  friction: Infinity,
  relaxing: [],
  viscosity: Infinity,
  carries: 0,
};

/**
 * Pressures between which air begins to carry sound to an ear, in bar. Mars has 0.006. Below the
 * first one, a molecule flies for a meter before it meets another (derived), and nothing is a wave.
 */
const CARRIES_FROM = 1e-6;
const CARRIES_FULLY = 1e-3;

type AirFacts = Pick<PlanetFacts, 'air' | 'meanMolarMass'> & {
  site: Pick<PlanetFacts['site'], 'pressureBar' | 'temperatureKelvin' | 'airDensity'>;
};

/** The sound of the air at the town. `moist` says how wet it is there, from 0 to 1. */
export function airSoundOf({ air, meanMolarMass, site }: AirFacts, moist = 0): AirSound {
  const { pressureBar, temperatureKelvin: kelvin, airDensity: density } = site;
  if (pressureBar <= CARRIES_FROM || density <= 0) return NO_AIR;
  const gases = Object.keys(GASES) as (keyof AirMix)[];
  const total = gases.reduce((sum, gas) => sum + air[gas], 0);
  let [rigid, thick] = [0, 0];
  const parts: { hertz: number; heat: number }[] = [];
  for (const gas of gases) {
    const share = air[gas] / total;
    if (share <= 0) continue;
    const { rigid: held, vibrations, relaxation, thick: own } = GASES[gas];
    rigid += share * held(kelvin);
    thick += share * own;
    let heat = 0;
    for (const [warmth, count] of vibrations) {
      const u = warmth / kelvin;
      const e = exp(-u);
      heat += (count * u * u * e) / ((1 - e) * (1 - e));
    }
    const [dry, wet] = relaxation;
    const hertz = pressureBar * dry * power(wet / dry, moist);
    if (heat * share > 1e-7) parts.push({ hertz, heat: heat * share });
  }
  const heat = parts.reduce((sum, part) => sum + part.heat, 0);
  const speed = (ratio: number): number =>
    Math.sqrt((ratio * GAS_CONSTANT * kelvin) / (meanMolarMass / 1000));
  const stiff = rigid / (rigid - 1);
  const [slow, fast] = [speed((rigid + heat) / (rigid + heat - 1)), speed(stiff)];
  const viscosity = 1.8e-5 * thick * power(kelvin / 288, 0.7);
  const gain = (fast * fast) / (slow * slow) - 1;
  return {
    density,
    slow,
    fast,
    impedance: density * slow,
    friction:
      ((DECIBELS_PER_NEPER * 2 * Math.PI ** 2 * viscosity) / (density * slow * slow * slow)) *
      (4 / 3 + 0.6 + (stiff - 1) / PRANDTL),
    relaxing: parts.map((part) => ({
      hertz: part.hertz,
      decibelsPerMeter:
        (DECIBELS_PER_NEPER * Math.PI * gain * (part.heat / heat) * part.hertz) / slow,
    })),
    viscosity: viscosity / density,
    carries: smoothstep(
      Math.log10(CARRIES_FROM),
      Math.log10(CARRIES_FULLY),
      Math.log10(pressureBar),
    ),
  };
}

/** What the air swallows of a tone on each meter, in decibels. */
export function swallowed({ friction, relaxing }: AirSound, hertz: number): number {
  let sum = friction * hertz * hertz;
  for (const { hertz: at, decibelsPerMeter } of relaxing) {
    const ratio = (hertz / at) ** 2;
    sum += (decibelsPerMeter * ratio) / (1 + ratio);
  }
  return sum;
}

/** Highest tone of which this many decibels are left out over a distance, in hertz. */
export function dullBy(air: AirSound, meters: number, decibels = 6): number {
  let [low, high] = [20, 20_000];
  if (swallowed(air, high) * meters < decibels) return high;
  if (swallowed(air, low) * meters > decibels) return low;
  for (let step = 0; step < 14; step += 1) {
    const middle = Math.sqrt(low * high);
    if (swallowed(air, middle) * meters < decibels) low = middle;
    else high = middle;
  }
  return Math.sqrt(low * high);
}

/**
 * How much weaker something sounds than in Earth's air, in decibels. A wall that shakes as hard as
 * on Earth pushes thin air with less pressure. What gives off a fixed power, such as a wave that
 * breaks, loses only half as many decibels.
 */
export function weakerBy({ impedance }: AirSound, source: 'wall' | 'power'): number {
  if (impedance <= 0) return Infinity;
  return (source === 'wall' ? 20 : 10) * Math.log10(EARTH_IMPEDANCE / impedance);
}

/** How long sound takes to come from there, in seconds. */
export const delayOf = ({ slow }: AirSound, meters: number): number =>
  slow > 0 ? Math.min(meters / slow, 12) : 0;

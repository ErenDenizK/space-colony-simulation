/** The wind far above a settlement, where a kite on a long rope can reach it. */

import { lerp, log, power, smoothstep } from '../math.ts';

const GAS_CONSTANT = 8.314462618;
const BAR = 100_000;

export interface HighWind {
  /** How far up a kite flies. Zero where no kite can. */
  kilometers: number;
  metersPerSecond: number;
  /** Kilograms per cubic meter up there. */
  airDensity: number;
}

export const NO_HIGH_WIND: HighWind = { kilometers: 0, metersPerSecond: 0, airDensity: 0 };

/** Pressure at which kites fly. Lower the ground slows the wind, and higher the air is thin. */
const KITE_BAR = 0.25;
/** Kilometers times gravity up to which a rope weighs at most about a sixth of the kite's pull. */
const LONGEST_ROPE = 160;

export interface HighWindInputs {
  /** Starlight in watts per square meter. */
  starlight: number;
  rotationHours: number;
  surfaceBar: number;
  surfaceKelvin: number;
  equilibriumKelvin: number;
  /** Fall of temperature with height near the ground, in kelvin per kilometer. */
  lapseRate: number;
  gravity: number;
  /** Grams per mole. */
  molarMass: number;
  floating: boolean;
}

/**
 * How hard it blows far above the ground (invented).
 *
 * On Venus and Titan, which hardly turn, the air high up circles the planet much faster than the
 * ground below. The speed is about 80 m/s at this pressure on Venus. For Titan it gives 10 m/s,
 * and the one probe that fell through suggests about 17. Fast planets split their winds into belts
 * and get a quarter. Everything between is a guess, and it decides whether Titan can be lived on.
 */
export function deriveHighWind(inputs: HighWindInputs): HighWind {
  const { starlight, surfaceBar, surfaceKelvin, lapseRate, gravity } = inputs;
  if (starlight <= 0 || inputs.floating || surfaceBar < KITE_BAR * 1.3) return NO_HIGH_WIND;
  const kilogramsPerMole = inputs.molarMass / 1000;
  const exponent = (gravity * kilogramsPerMole) / (GAS_CONSTANT * (lapseRate / 1000));
  // Air cools as it rises, down to the warmth at which it gives off as much as reaches it from below.
  const coldest = Math.min(surfaceKelvin, inputs.equilibriumKelvin * 0.841);
  const kelvin = Math.max(coldest, surfaceKelvin * power(KITE_BAR / surfaceBar, 1 / exponent));
  const barWhereEven = surfaceBar * power(kelvin / surfaceKelvin, exponent);
  const evenHeight = (GAS_CONSTANT * kelvin) / (kilogramsPerMole * gravity) / 1000;
  const kilometers =
    (surfaceKelvin - kelvin) / lapseRate + evenHeight * Math.max(0, log(barWhereEven / KITE_BAR));
  if (kilometers * gravity > LONGEST_ROPE) return NO_HIGH_WIND;
  const slow = smoothstep(40, 200, inputs.rotationHours);
  return {
    kilometers,
    metersPerSecond: lerp(20, 80, slow) * power(starlight / 2602, 0.4),
    airDensity: (KITE_BAR * BAR * kilogramsPerMole) / (GAS_CONSTANT * kelvin),
  };
}

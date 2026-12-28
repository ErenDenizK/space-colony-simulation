/**
 * How large the grains are that stay up in the air, and how light bends around them.
 *
 * A grain falls until its drag carries its weight (Stokes, with Cunningham's slip for thin air). What is
 * still up long after a storm has taken about `DAYS_UP` to fall through one height of the air. That time is set
 * by one world that has been measured: grains of 1.5 micrometers over Mars (from memory; to be checked). The
 * same law gives about 2.2 for dust over Earth.
 */
import type { PlanetFacts } from '../core/planet/physics.ts';
import type { Rgb } from './look.ts';
import { tune } from './tune.ts';

const DAYS_UP = 120;
/** Rock, in kilograms per cubic meter. */
const DENSITY = 2650;
/** Middle of what each color stands for, in micrometers. */
const WAVES: Rgb = [0.61, 0.55, 0.465];

export function grainMicrometers({
  site: { pressureBar, temperatureKelvin },
  gravity,
  meanMolarMass,
  scaleHeightKilometers,
}: PlanetFacts): number {
  const viscosity = 1.5e-5 * (temperatureKelvin / 300) ** 0.75;
  const pascal = Math.max(pressureBar * 1e5, 1);
  const freeWay =
    (viscosity / pascal) *
    Math.sqrt((Math.PI * 8.314 * temperatureKelvin) / ((2 * meanMolarMass) / 1000));
  const speed = (scaleHeightKilometers * 1000) / (DAYS_UP * 86_400);
  // Speed is k r (r + 1.26 way), solved for the radius.
  const k = (2 * DENSITY * gravity) / (9 * viscosity);
  const half = 0.63 * freeWay;
  const radius = 1e6 * (Math.sqrt(half * half + speed / k) - half);
  return Math.min(6, Math.max(0.3, radius));
}

/**
 * Half of what a grain takes from a beam only bends around its edge (Babinet), into a narrow ring that is
 * narrower and brighter the shorter the wave. The lobe is as high in the middle as that of a disc of this size.
 */
export function bentAround({ grains }: { grains: { micrometers: number; share: number } }): [number, number, number, number] {
  const size = tune('grain', grains.micrometers);
  const [r, g, b] = WAVES.map((wave) => {
    const round = ((2 * Math.PI * size) / wave) ** 2;
    return 1 - (Math.sqrt(1 + 8 * round) - 1) / (2 * round);
  }) as [number, number, number];
  return [r, g, b, tune('old', 0) ? 0 : tune('bent', 0.5) * grains.share];
}

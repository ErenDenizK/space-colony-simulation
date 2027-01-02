/**
 * What the ground of a world is made of, as far as the simulation knows it. No pictures here, only
 * shares from 0 to 1, so that they can be tested alone.
 */

import { clamp, lerp, log, smoothstep } from '../../core/math.ts';
import {
  frostCoverAt,
  frostPressureBar,
  groundKelvinAt,
  type PlanetFacts,
} from '../../core/planet/physics.ts';
import type { PlanetParameters } from '../../core/planet/parameters.ts';
import type { Look } from '../look.ts';

/** What a kilogram of water costs where the ground is dry, in kilowatt-hours. See `physics.ts`. */
const DRY_COST = 16;
/** What it costs where the ground is full of ice. Hardly any world gets below that by digging. */
const RICH_COST = 0.7;
/** From these temperatures on, in kelvins, ice in the ground begins to go, and is gone. */
const ICE_GOES = [268, 278] as const;
/** How many places along the planet's axis are kept. */
export const STEPS = 128;

/**
 * How much water a source shows, from 0 to 1, by what it costs to win. Costs span a factor of
 * twenty, and what a colony feels is the ratio, so the scale is one of powers.
 */
export function waterShown(kilowattHoursPerKilogram: number): number {
  const cheap =
    log(DRY_COST / Math.max(kilowattHoursPerKilogram, 1e-3)) / log(DRY_COST / RICH_COST);
  return smoothstep(0, 1, cheap);
}

/** Share of the ice that outlasts a mean temperature: the same on every world. */
export function iceLasts(kelvin: number): number {
  return 1 - smoothstep(...ICE_GOES, kelvin);
}

export interface GroundMakeup {
  /** Whether rock is in reach at all. The colony's metal hangs on the same answer. */
  hasRock: boolean;
  /** Whether what lies below all dust is ice, as on Titan. */
  isIceBelow: boolean;
  /** Ice in the ground around the town. */
  iceAtTown: number;
  /** Ice in the ground from one end of the planet's axis to the other. */
  ice: Float32Array;
  /** How much of the frost there is frozen air and not water. */
  frozenAir: Float32Array;
  /** Share of the basins where rock lies bare. */
  basinRock: number;
  /** Water in the droplets of a cloud deck. */
  droplets: number;
}

export function groundMakeup(
  parameters: PlanetParameters,
  facts: PlanetFacts,
  look: Pick<Look, 'ground' | 'landforms'>,
): GroundMakeup {
  const shown = waterShown(facts.waterKilowattHoursPerKilogram);
  const isIcy = facts.water === 'ground-ice' || facts.water === 'ice';
  const iceAtTown = isIcy ? shown : 0;
  const ice = new Float32Array(STEPS);
  const frozenAir = new Float32Array(STEPS);
  for (let i = 0; i < STEPS; i += 1) {
    const along = (i / (STEPS - 1)) * 2 - 1;
    const height = parameters.tidallyLocked ? along : Math.sqrt(1 - along * along);
    const kelvin = groundKelvinAt(parameters, facts, height);
    ice[i] = iceAtTown * iceLasts(kelvin);
    const { water, air } = frostAt(parameters, facts, kelvin);
    frozenAir[i] = air > 0 ? Math.min(1, air / Math.max(air, water)) : 0;
  }
  const hasRock = facts.farRock === null;
  return {
    hasRock,
    isIceBelow: facts.iceBedrock,
    iceAtTown,
    ice,
    frozenAir,
    basinRock: hasRock || facts.iceBedrock ? basinRock(facts, look) : 0,
    droplets: facts.water === 'cloud-droplets' ? shown : 0,
  };
}

/** Frost of water and frost of air at a place, by the rules of `climateLook`. */
export function frostAt(
  parameters: PlanetParameters,
  facts: PlanetFacts,
  kelvin: number,
): { water: number; air: number } {
  const bar = facts.surfacePressureBar;
  const wet = smoothstep(0.1, 0.5, parameters.waterCoverage) * 0.85;
  const moving =
    clamp(parameters.waterCoverage * 8 + parameters.groundIceShare * 1.6, 0, 1) *
    smoothstep(0.0003, 0.004, bar);
  const trap =
    smoothstep(0.915, 0.845, kelvin / facts.surfaceKelvin) * smoothstep(262, 230, kelvin);
  let air = frostCoverAt(facts, kelvin);
  for (const gas of ['co2', 'n2', 'ch4'] as const) {
    const partial = facts.air[gas] * bar;
    const settles = smoothstep(0.75, 1.5, partial / frostPressureBar(gas, kelvin));
    air = Math.max(air, settles * smoothstep(0.0002, 0.004, partial));
  }
  return { water: Math.max(smoothstep(268, 240, kelvin) * wet, trap * moving), air };
}

/** How much of the basins is rock and not what lies on it, by the mix in `groundLook`. */
function basinRock(
  facts: PlanetFacts,
  { ground, landforms }: Pick<Look, 'ground' | 'landforms'>,
): number {
  const lava = smoothstep(0.7, 1.8, facts.heatFromBelow) * (1 - landforms.plates);
  const old = 0.42 * smoothstep(0.0005, 0.00001, facts.surfacePressureBar);
  return lerp(0.45 * (0.82 - 0.72 * ground.frost), 1, Math.max(lava * 0.94, old));
}

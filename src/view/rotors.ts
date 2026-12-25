/**
 * Lets the wind turn the rotors of all turbines that work. One that broke down stands still, and
 * so does the whole field once nobody is left to repair it.
 */

import type { ColonyState } from '../core/colony/types.ts';
import { clamp } from '../core/math.ts';
import { RandomStream } from '../core/random.ts';
import type { Placement } from './settlement.ts';
import { statusAt } from './windows.ts';

/** Middle of the rotor in the space of its turbine, in meters. */
const HUB = { up: 25.8, ahead: 2.35 };
/** Length of a blade in meters. */
const BLADE = 14;
/** How much faster than the wind the tips move. Three blades work best at 5 to 7. */
const TIP_SPEED_RATIO = 5;
/** Slowest and fastest turning, in radians per second. Beyond it, the blades would tear. */
const SLOWEST = 0.35;
const FASTEST = 2.6;

export interface Rotor {
  placement: Placement;
  /** Radians per second. */
  speed: number;
  /** Radians at the start. */
  offset: number;
}

/** The rotor of a turbine, or null while it stands still. */
export function rotorOf(
  turbine: Placement,
  state: ColonyState,
  day: number,
  windMetersPerSecond: number,
): Rotor | null {
  const structure = turbine.structure === null ? null : state.structures[turbine.structure];
  if (!structure || statusAt(structure, day) !== 'working') return null;
  const luck = new RandomStream('rotor', structure.id);
  const { up, ahead } = HUB;
  return {
    placement: {
      ...turbine,
      kind: 'wind-rotor',
      variant: 0,
      x: turbine.x + Math.sin(turbine.heading) * ahead * turbine.scale,
      y: turbine.y + up * turbine.scale,
      z: turbine.z + Math.cos(turbine.heading) * ahead * turbine.scale,
    },
    // No two stand in quite the same wind.
    speed:
      clamp((windMetersPerSecond * TIP_SPEED_RATIO) / BLADE, SLOWEST, FASTEST) *
      luck.between(0.85, 1.12),
    offset: luck.between(0, Math.PI * 2),
  };
}

/** Where the rotors are after some seconds. Seen from the wind, they turn clockwise. */
export const turned = (rotors: readonly Rotor[], seconds: number): Placement[] =>
  rotors.map(({ placement, speed, offset }) => ({
    ...placement,
    roll: -((offset + speed * seconds) % (Math.PI * 2)),
  }));

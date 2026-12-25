/**
 * Lets the wind turn the rotors of all turbines that work. One that broke down stands still, and
 * so does the whole field once nobody is left to repair it.
 */

import type { ColonyState } from '../core/colony/types.ts';
import { clamp } from '../core/math.ts';
import { RandomStream } from '../core/random.ts';
import type { Movement } from './objects/motions.ts';
import type { Placement } from './settlement.ts';
import { statusAt } from './windows.ts';

/** Length of a blade in meters. */
const BLADE = 14;
/** How much faster than the wind the tips move. Three blades work best at 5 to 7. */
const TIP_SPEED_RATIO = 5;
/** Slowest and fastest turning, in radians per second. Beyond it, the blades would tear. */
const SLOWEST = 0.35;
const FASTEST = 2.6;

export interface Rotor {
  /** Row of the turbine. */
  row: number;
  /** Turns per second. 0 while it stands still. */
  speed: number;
  /** Share of a turn at the start. */
  offset: number;
}

/** The rotor of a turbine, which stands still unless the turbine works. */
export function rotorOf(
  turbine: Placement,
  row: number,
  state: ColonyState,
  day: number,
  windMetersPerSecond: number,
): Rotor | null {
  const structure = turbine.structure === null ? null : state.structures[turbine.structure];
  if (!structure) return null;
  const luck = new RandomStream('rotor', structure.id);
  // No two stand in quite the same wind.
  const radiansPerSecond =
    clamp((windMetersPerSecond * TIP_SPEED_RATIO) / BLADE, SLOWEST, FASTEST) *
    luck.between(0.85, 1.12);
  return {
    row,
    speed: statusAt(structure, day) === 'working' ? radiansPerSecond / (Math.PI * 2) : 0,
    offset: luck.uniform(),
  };
}

/** How the rotors stand after some seconds, by the row of their turbine. */
export const turned = (rotors: readonly Rotor[], seconds: number): Map<number, Movement> =>
  new Map(
    rotors.map(({ row, speed, offset }) => [
      row,
      { name: 'turn', share: offset + speed * seconds },
    ]),
  );

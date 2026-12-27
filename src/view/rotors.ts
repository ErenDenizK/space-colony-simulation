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

/** Seconds in which a rotor comes to its full speed, or to a stand. */
const SPINS_UP_SECONDS = 8;

export interface Rotor {
  /** Row of the turbine, and the number of its structure. */
  row: number;
  structure: number;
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
    structure: structure.id,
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

/**
 * Remembers how fast every rotor turns. One that breaks down, or runs again, changes its speed
 * within some seconds, and goes on from the angle at which it is.
 */
export class Spinning {
  private readonly known = new Map<number, { speed: number; offset: number }>();
  private seconds = 0;

  /** The rotors as they really turn after some seconds. `rotors` holds how they should. */
  at(rotors: readonly Rotor[], seconds: number): Rotor[] {
    const passed = seconds - this.seconds;
    this.seconds = seconds;
    // For a tool, seconds may go back or jump. Then every moment looks as if it were the first.
    if (passed < 0 || passed > SPINS_UP_SECONDS) this.known.clear();
    return rotors.map((rotor) => {
      const { structure, speed: wanted } = rotor;
      const { speed: before, offset } = this.known.get(structure) ?? {
        speed: wanted,
        offset: rotor.offset,
      };
      const most = (FASTEST / (Math.PI * 2) / SPINS_UP_SECONDS) * passed;
      const speed = before + clamp(wanted - before, -most, most);
      const now = { speed, offset: offset + (before - speed) * seconds };
      this.known.set(structure, now);
      return { ...rotor, ...now };
    });
  }
}

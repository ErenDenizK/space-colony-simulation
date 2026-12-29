/** Kites that fly in the wind far above, on ropes that turn generators on the ground. */

import type { PlanetFacts } from '../planet/physics.ts';
import { WIND_ROTOR_AREA } from './content.ts';
import type { EventCause } from './types.ts';

/** Share of the wind's power that the rope brings to the generator, like a turbine's (invented). */
const EFFICIENCY = 0.33;
/** The largest generator that a rope turns, in kilowatts (invented). */
const LARGEST = 260;

/** Power of one new kite, in kilowatts. The sail is as large as the circle of a wind turbine. */
export function kitePower({ highWind }: PlanetFacts): number {
  const { airDensity, metersPerSecond: speed } = highWind;
  const flow = 0.5 * airDensity * speed * speed * speed;
  return Math.min((flow * WIND_ROTOR_AREA * EFFICIENCY) / 1000, LARGEST);
}

/** What the log says of the first kite. */
export function firstKite(facts: PlanetFacts): { text: string; causes: EventCause[] } {
  const { kilometers, metersPerSecond } = facts.highWind;
  return {
    text: `The first kite flies in the wind, ${Math.round(kilometers)} km above the town.`,
    causes: [
      {
        fact: `It takes ${Math.round(kitePower(facts))} kilowatts out of wind that never reaches the ground.`,
      },
      {
        fact: `Hardly anyone has measured that wind. This simulation assumes ${Math.round(metersPerSecond)} meters per second.`,
      },
    ],
  };
}

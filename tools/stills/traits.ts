/** Stands for the numbers that a still picture was made from, so that a test finds one that is out of date. */

import { createHash } from 'node:crypto';
import type { Planet } from '../../src/core/planet/parameters.ts';
import { derivePlanet } from '../../src/core/planet/physics.ts';
import { createLook } from '../../src/view/look.ts';
import { arrivalClock } from '../../src/view/sky.ts';
import { REACH } from '../../src/app/arrival/stills.ts';

/** Digits that count. The last ones may differ from one computer to the next. */
const DIGITS = 6;

export function traitsOf(planet: Planet): string {
  const facts = derivePlanet(planet.parameters);
  const numbers = {
    parameters: planet.parameters,
    look: createLook(planet, facts),
    clock: arrivalClock(planet.parameters, facts),
    reach: REACH,
  };
  const text = JSON.stringify(numbers, (_, value: unknown) => {
    if (typeof value === 'number') return Number(value.toPrecision(DIGITS));
    if (typeof value !== 'object' || value === null || Array.isArray(value)) return value;
    // The order in which the code names the same numbers changes no picture.
    return Object.fromEntries(Object.entries(value).sort(([a], [b]) => (a < b ? -1 : 1)));
  });
  return createHash('sha256').update(text).digest('hex').slice(0, 12);
}

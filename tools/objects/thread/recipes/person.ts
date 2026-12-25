/** People outside, in their suits. Eight moments of a step make them walk. */

import type { ColonyObject } from '../../../../objects/src/contract';
import { definition } from '../../../../objects/src/objects/person/index';
import { pointOf, type Description, type Recipe } from '../recipe.ts';

const STEPS = 8;
/** How long a step of both legs takes in the design. */
const STEP_SECONDS = 1.18;

function describe({ lamps }: ColonyObject): Description {
  return {
    lamps: lamps!.map(({ position }) => ({ at: pointOf(position), room: 0 })),
    rooms: { face: 0 },
    shining: { glow: 0 },
    skip: ['gleam'],
    outside: { room: 0, lamps: [0] },
  };
}

export const recipes: Recipe[] = Array.from({ length: STEPS }, (_, step) => ({
  id: `walker-${step}`,
  definition,
  seed: 3,
  values: { pose: 1, accent: 0, wear: 0.5, dust: 0.5, seat: 0, lit: 1 },
  footing: 'soil',
  moment: (step / STEPS) * STEP_SECONDS,
  describe,
}));

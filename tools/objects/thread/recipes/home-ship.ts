/**
 * The ship that a colony lives in, in pieces: hulls, cabins, and what is still to be unloaded.
 * `shipParts` in `objects/src/objects/home-ship/plan.ts` says which of them stand where.
 */

import type { ColonyObject, ParameterValues } from '../../../../objects/src/contract';
import { WAY_IN } from '../../../../objects/src/objects/home-ship/hold';
import { definition, describeShip, PIECES } from '../../../../objects/src/objects/home-ship/index';
import {
  CARGO_STEPS,
  SHIP_SIZES,
  type ShipSize,
  YARD_STEPS,
} from '../../../../objects/src/objects/home-ship/plan';
import { pointOf, type Description, type Recipe } from '../recipe.ts';

/** Every room has a number, and its lamps light it. The one after the last is the outside. */
function describe({ root }: ColonyObject): Description {
  const { rooms, outside, entry } = describeShip(root);
  const out = rooms.length;
  const inside = rooms.flatMap(({ lamps }, room) => lamps.map((at) => ({ at: pointOf(at), room })));
  return {
    lamps: [...inside, ...outside.map((at) => ({ at: pointOf(at), room: out }))],
    windows: rooms.flatMap(({ panes }, room) =>
      panes.map(({ center, heading, width, height }) => ({
        center: pointOf(center),
        heading,
        width,
        height,
        room,
      })),
    ),
    stands: rooms.flatMap(({ spots }) =>
      spots.map(({ at, heading, seated }) => ({ at: pointOf(at), heading, seated })),
    ),
    rooms: Object.fromEntries(rooms.map(({ mesh }, room) => [mesh, room])),
    shining: {
      ...Object.fromEntries(rooms.map(({ shines }, room) => [shines, room])),
      // The strip over the small door shines on the stair, not into the lock.
      ...(entry && { doorlamp: out }),
    },
    ...(outside.length > 0 && { outside: { room: out, lamps: outside.map((_, i) => i) } }),
    ...(entry && {
      door: { motion: 'door', at: pointOf(entry.threshold), heading: 0, ...WAY_IN },
    }),
  };
}

const piece = (name: (typeof PIECES)[number]): number => PIECES.indexOf(name);
const crew = (size: ShipSize): number => SHIP_SIZES.indexOf(size);

const one = (id: string, values: ParameterValues, footing: Recipe['footing']): Recipe => ({
  id: `home-ship-${id}`,
  definition,
  seed: 7,
  values,
  footing,
  describe,
});

/** As it landed, and after years: darker cloth, patches, and a bay of the umbrella used up. */
const worn = (id: string, values: ParameterValues, footing: Recipe['footing']): Recipe[] => [
  one(id, { ...values, wear: 0 }, footing),
  one(`${id}-worn`, { ...values, wear: 1 }, footing),
];

export const recipes: Recipe[] = [
  ...SHIP_SIZES.flatMap((size) =>
    worn(size === 200 ? 'wings' : String(size), { crew: crew(size), piece: piece('hull') }, 'soil'),
  ),
  // These stand on another piece and not on the ground.
  ...(['wide', 'narrow'] as const).flatMap((name) => worn(name, { piece: piece(name) }, 'deck')),
  ...Array.from({ length: CARGO_STEPS }, (_, cargo) =>
    one(`hold-${cargo}`, { crew: crew(80), piece: piece('cargo'), cargo }, 'deck'),
  ),
  // The last step is bare ground, which nobody has to draw.
  ...Array.from({ length: YARD_STEPS - 1 }, (_, cargo) =>
    one(`yard-${cargo}`, { crew: crew(12), piece: piece('cargo'), cargo }, 'soil'),
  ),
];

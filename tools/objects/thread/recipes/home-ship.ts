/**
 * The ship that a colony lives in, in pieces: hulls, cabins, and what is still to be unloaded.
 * `shipParts` in `objects/src/objects/home-ship/plan.ts` says which of them stand where.
 */

import { Color } from 'three';
import type { ColonyObject, ParameterValues } from '../../../../objects/src/contract';
import { PLAIN, QUILT, SMALL } from '../../../../objects/src/objects/home-ship/cloak';
import { WAY_IN } from '../../../../objects/src/objects/home-ship/hold';
import { definition, describeShip, PIECES } from '../../../../objects/src/objects/home-ship/index';
import {
  CARGO_STEPS,
  SHIP_SIZES,
  type ShipSize,
  YARD_STEPS,
} from '../../../../objects/src/objects/home-ship/plan';
import { browOf } from '../../../../objects/src/objects/home-ship/port';
import { BROWN_LOAM } from '../../../../src/view/objects/model.ts';
import { pointOf, type Description, type Recipe } from '../recipe.ts';

/** From here on, some 25 m from a small window, one sees cloth with straps and not a quilt. */
const PLAIN_FROM_METERS = 0.05;

/**
 * A room for everybody has a pendant over each table, and only two lamps are left for it. So each
 * stands for three of them, spread along the front. It is the brightest window of the ship.
 */
const PENDANTS = { tint: [3.6, 3.6, 3.6], reach: 1.6 } as const;

/** Every room has a number, and its lamps light it. The one after the last is the outside. */
function describe({ root }: ColonyObject): Description {
  const { rooms, beams, entry } = describeShip(root);
  const outside = beams.filter(({ isLamp }) => isLamp).map(({ position }) => position);
  const out = rooms.length;
  const inside = rooms.flatMap(({ mesh, lamps }, room) =>
    lamps.map((at) => ({ at: pointOf(at), room, ...(mesh.startsWith('common') && PENDANTS) })),
  );
  const has = (name: string): boolean => root.getObjectByName(name) !== undefined;
  const brows = rooms.flatMap(({ mesh }, room) =>
    has(browOf(mesh)) ? [[browOf(mesh), room] as const] : [],
  );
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
    rooms: Object.fromEntries([...rooms.map(({ mesh }, room) => [mesh, room] as const), ...brows]),
    ...(has(PLAIN) && {
      skip: [PLAIN],
      far: {
        from: PLAIN_FROM_METERS,
        only: [PLAIN],
        without: [QUILT, SMALL, ...brows.map(([name]) => name)],
      },
    }),
    // Dust in the hollows of a foot is that of the planet, whatever its color.
    ...(has('drift') && { earth: { drift: 1 } }),
    // The wide door stands open. What lies in the hold is seen, and not a card before it.
    ...(rooms[0]?.mesh === 'hold' && { clear: rooms[0].panes.map((_, i) => i) }),
    shining: {
      ...Object.fromEntries(rooms.map(({ shines }, room) => [shines, room])),
      // The strip over the small door shines on the stair, not into the lock.
      ...(entry && { doorlamp: out }),
    },
    ...(beams.length > 0 && { outside: { room: out, lamps: beams.map((_, i) => i) } }),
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
  soil: new Color(...BROWN_LOAM),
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
  ...(['wide', 'narrow', 'slim'] as const).flatMap((name) => worn(name, { piece: piece(name) }, 'deck')),
  ...Array.from({ length: CARGO_STEPS }, (_, cargo) =>
    one(`hold-${cargo}`, { crew: crew(80), piece: piece('cargo'), cargo }, 'deck'),
  ),
  // The last step is bare ground, which nobody has to draw.
  ...Array.from({ length: YARD_STEPS - 1 }, (_, cargo) =>
    one(`yard-${cargo}`, { crew: crew(12), piece: piece('cargo'), cargo }, 'soil'),
  ),
];

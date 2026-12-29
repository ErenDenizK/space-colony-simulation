import type { ColonyObject } from '../src/contract';
import { definition } from '../src/objects/lantern-mast/index';
import { type SeaDescription, versionsAtSea } from './sea';

/** `outside` names the lamps whose light falls on the mast itself. */
type Lit = SeaDescription & { outside: { room: number; lamps: number[] } };

/** The page needs to know where the lights are, and how far around them the air glows. */
function describe({ lamps = [] }: ColonyObject): Lit {
  const places = lamps.map(({ position }) => position.toArray());
  // Two lights of the beacon share one glow.
  const glow = places.length > 1 ? 1.15 : 1.3;
  return {
    lamps: places.map((at) => ({ at, room: 0 })),
    windows: [0, Math.PI].flatMap((heading) =>
      places.map((center) => ({ center, width: glow, height: glow, heading, room: 0 })),
    ),
    shining: { flame: 0 },
    outside: { room: 0, lamps: places.map((_, i) => i) },
  };
}

/** The lamp beside a bridge, and the beacon with two lights at the outer corner of a raft. */
export const recipes = versionsAtSea(
  'lantern-mast',
  definition,
  [{ variant: 0 }, { variant: 1 }],
  describe,
);

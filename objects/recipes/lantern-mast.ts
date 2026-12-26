import type { ColonyObject } from '../src/contract';
import { definition } from '../src/objects/lantern-mast/index';
import { type SeaDescription, versionsAtSea } from './sea';

/** The page needs to know where the light is, and how far around it the air glows. */
function describe({ lamps }: ColonyObject): SeaDescription {
  const at = lamps![0]!.position.toArray();
  // The high one is larger and brighter.
  const glow = at[1] > 3 ? 2 : 1.3;
  const window = { center: at, width: glow, height: glow, room: 0 };
  return {
    lamps: [{ at, room: 0 }],
    windows: [0, Math.PI].map((heading) => ({ ...window, heading })),
    shining: { flame: 0 },
  };
}

/** The lamp beside a bridge, and the high one at the outer corner of a raft. */
export const recipes = versionsAtSea(
  'lantern-mast',
  definition,
  [{ variant: 0 }, { variant: 1 }],
  describe,
);

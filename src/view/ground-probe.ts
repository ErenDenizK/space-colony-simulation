/** What people find out about a place before they build there. */

import { highestReach } from './look.ts';
import type { GroundProbe } from './settlement.ts';
import { directionFromSite, type Terrain } from './terrain.ts';
import { planGroundAt, shoreAt, type WorldData } from './world.ts';

/** How far above the highest waves people put their floors, in meters (invented). */
const FREEBOARD_METERS = 0.5;

/** Where the ground beside a house may not lie much higher or lower, in meters. */
const AROUND = [
  [14, 0],
  [-14, 0],
  [0, 14],
  [0, -14],
] as const;

type Found = ReturnType<GroundProbe>;

/**
 * Looks at the ground around a town. A town that grows is laid out anew at every step, and asks
 * about the same hundred thousand places each time, which took seconds. So each is looked at once.
 */
export function probeOf(world: WorldData, terrain: Terrain): GroundProbe {
  let probe = known.get(terrain);
  if (!probe) known.set(terrain, (probe = remembering(lookAt(world, terrain))));
  return probe;
}

const known = new WeakMap<Terrain, GroundProbe>();

function lookAt(world: WorldData, terrain: Terrain): GroundProbe {
  const { look, frame } = world;
  const dry =
    look.sea.kind === 'none' ? -Infinity : highestReach(look, frame.up[1]) + FREEBOARD_METERS;
  return (x, z) => {
    const y = planGroundAt(world, terrain, x, z);
    // On all sides, or a house would stand with its back over a cliff.
    const lean = Math.max(
      ...AROUND.map(([dx, dz]) => Math.abs(planGroundAt(world, terrain, x + dx, z + dz) - y)),
    );
    const { wet, aboveSea } = shoreAt(world, terrain, x, z);
    // People build between the holes, not in them.
    const hollow = [-7, 0, 7].some((step) =>
      terrain.craters.isHollow(directionFromSite(frame, x + step, 0, z + step * 0.6)),
    );
    let blocks: ReturnType<NonNullable<Found['blocks']>> | null = null;
    return {
      y,
      steep: lean > 5 || aboveSea < 0.75 || hollow,
      wet,
      aboveSea,
      bared: world.bed !== null,
      flooded: aboveSea < dry,
      blocks: () => (blocks ??= terrain.blocksAt(directionFromSite(frame, x, 0, z))),
    };
  };
}

function remembering(look: GroundProbe): GroundProbe {
  const rows = new Map<number, Map<number, Found>>();
  return (x, z) => {
    let row = rows.get(x);
    if (!row) rows.set(x, (row = new Map()));
    let found = row.get(z);
    if (!found) row.set(z, (found = look(x, z)));
    return found;
  };
}

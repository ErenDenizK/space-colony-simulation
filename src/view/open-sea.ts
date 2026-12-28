/**
 * Sorts the triangles of the ground by what the sea does to them.
 *
 * Dry land, the shore, and open water share almost nothing in how they look. A card that has to be
 * ready for all of them at once keeps room for all of it at every pixel. So each kind gets a program
 * of its own, and all of them use the same corners, which keeps every seam closed.
 */

import { climateAt, type Look } from './look.ts';
import { coastAt, type Lay } from './shore.ts';
import type { SiteFrame } from './terrain.ts';
import type { TerrainMeshData } from './terrain-mesh.ts';

/**
 * Still water that is deeper than this never shows its bed, in meters. The trough of a wave takes
 * away 15 % of the depth at most, and below one and a half meters the bed is of one color.
 */
const COVERED = 2.2;
/** Above this height, waves have not changed the ground, in meters and in climbs of the highest wave. */
const DRY = { meters: 4.1, climbs: 1.6 };
/** Seen from far away, the damp rim of the land is wider. See `wash` in `shaders/sea.ts`. */
const DRY_FAR = { meters: 6.4, from: 1200 };
/** Hills and weather move the border of the ice so far along the axis of the planet. */
const RAGGED_ICE = 0.11;
/** Less ice than this in the climate never makes a floe. See `floes` in `shaders/terrain.ts`. */
const NO_FLOES = 0.24;

/** The middle of a town, where most ways and footprints lie, reaches so far, in meters. */
const TOWN_MIDDLE = 100;

/** What a corner belongs to. */
export const LAND = 0;
export const SHORE = 1;
/** Water that never shows its bed, though the waves feel it. */
export const SURF = 2;
export const DEEP = 3;

/**
 * Tells for every corner of the mesh what the sea can do to it. Below `surfDepth`, no wave of any
 * storm breaks, or begins to turn toward the shore.
 */
export function kindsOf(
  { positions, sea }: Pick<TerrainMeshData, 'positions' | 'sea'>,
  { climate, sea: { stormReach } }: Pick<Look, 'climate' | 'sea'>,
  { east, up, south, distance }: SiteFrame,
  lay: Lay | null,
  surfDepth: number,
  /** How far the tide has fallen, in meters. The shore goes on up to where it stood. */
  ebb = 0,
): Uint8Array {
  const dryAbove = Math.max(DRY.meters, DRY.climbs * stormReach) + ebb;
  /** Whether ice may lie on the water somewhere near this place along the axis. */
  const freezes = (along: number): boolean => {
    for (let k = -2; k <= 2; k += 1)
      if (climateAt(climate.ice, along + (k / 2) * RAGGED_ICE) > NO_FLOES) return true;
    return false;
  };
  return Uint8Array.from(sea, (height, i) => {
    const [x, y, z] = [positions[i * 3]!, positions[i * 3 + 1]!, positions[i * 3 + 2]!];
    // Beside the town, the finer map of the shore decides where the water ends.
    const coast = lay && coastAt(lay, x, z);
    const [low, high] = coast
      ? [Math.min(height, coast.sea), Math.max(height, coast.sea)]
      : [height, height];
    if (high < -COVERED) {
      const [cx, cy, cz] = [x, y + distance, z];
      const along =
        (east[1] * cx + up[1] * cy + south[1] * cz) / Math.sqrt(cx * cx + cy * cy + cz * cz);
      return freezes(along) ? SHORE : high < -surfDepth ? DEEP : SURF;
    }
    const far = Math.hypot(x, z) > DRY_FAR.from ? DRY_FAR.meters + ebb : 0;
    return low > Math.max(dryAbove, far) ? LAND : SHORE;
  });
}

/** Whether people have settled so low that much of what they tread on belongs to the shore. */
export function standsOnShore({
  positions,
  kinds,
}: Pick<TerrainMeshData, 'positions' | 'kinds'>): boolean {
  if (!kinds) return false;
  let shore = 0;
  let all = 0;
  // Rings of corners lie around the town, the closest ones first.
  for (; all < kinds.length; all += 1) {
    if (Math.hypot(positions[all * 3]!, positions[all * 3 + 2]!) > TOWN_MIDDLE) break;
    if (kinds[all] === SHORE) shore += 1;
  }
  return shore > all / 4;
}

/** Puts the triangles of each patch in the order of their kinds. */
export function sortByWater(mesh: TerrainMeshData, kinds: Uint8Array): TerrainMeshData {
  const { indices, patches } = mesh;
  const sorted = new Uint32Array(indices.length);
  const kindOf = (at: number): number => {
    const [a, b, c] = [kinds[indices[at]!]!, kinds[indices[at + 1]!]!, kinds[indices[at + 2]!]!];
    // Between two kinds, the program that can draw both of them takes over.
    if (Math.min(a, b, c) >= SURF) return Math.min(a, b, c);
    return a === b && b === c ? a : SHORE;
  };
  return {
    ...mesh,
    kinds,
    indices: sorted,
    patches: patches.map((patch) => {
      const end = patch.start + patch.count;
      const counts = [0, 0, 0, 0];
      for (let at = patch.start; at < end; at += 3) counts[kindOf(at)]! += 3;
      const [land, shore, surf, deep] = counts as [number, number, number, number];
      const to = [0, land, land + shore, land + shore + surf].map((from) => patch.start + from);
      for (let at = patch.start; at < end; at += 3) {
        const kind = kindOf(at);
        sorted.set(indices.subarray(at, at + 3), to[kind]!);
        to[kind]! += 3;
      }
      return { ...patch, kinds: [land, shore, surf, deep] };
    }),
  };
}

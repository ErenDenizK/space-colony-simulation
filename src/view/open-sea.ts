/**
 * Sorts the triangles of the ground by what the sea does to them.
 *
 * Dry land, the shore, and open water share almost nothing in how they look. A card that has to be
 * ready for all of them at once keeps room for all of it at every pixel. So each kind gets a program
 * of its own, and all of them use the same corners, which keeps every seam closed.
 */

import { clamp } from '../core/math.ts';
import { climateAt, type ClimateLook, type Look } from './look.ts';
import { coastAt, drawnHeight, type Lay } from './shore.ts';
import type { CutSurf } from './shore-mesh.ts';
import type { SiteFrame } from './terrain.ts';
import type { TerrainMeshData, TerrainPatch } from './terrain-mesh.ts';

/**
 * Still water that is deeper than this never shows its bed, in meters. The trough of a wave takes
 * away 15 % of the depth at most, and below one and a half meters the bed is of one color.
 */
const COVERED = 2.2;
/** Above this height, no wave has changed the ground of any world, in meters and in climbs of the highest. */
const DRY = { meters: 4.1, climbs: 1.6 };
/**
 * Farther than this from the town, the shore goes on up to the second height, both in meters. The
 * highest mark is worked out for the ice near the town. Elsewhere the climate can leave less of it,
 * and higher waves.
 */
const FAR = { from: 1200, dry: 6.4 };
/**
 * Dry land begins so much above the highest mark of the sea, in meters. Between two places that
 * are read here, the ground dips by up to 7 mm (54 worlds, read every 60 cm on 2026-12-28), and a
 * graphics card reads the map less exactly, which can make some centimeters at a cliff (an estimate).
 */
const MARGIN = 0.15;
/** Triangles are read at places no farther apart than the values of the map, in meters. */
const READ_EVERY = 3;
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

/** What the sea of a world can do to its ground. */
export interface SeaWork {
  /** Below this depth, no wave of any storm breaks or begins to turn toward the shore, in meters. */
  surfDepth: number;
  /** How high above the still sea it changes the ground, in meters. See `sea-marks.ts`. */
  highestMark: number;
  /** How far the tide has fallen, in meters. The shore goes on up to where it stood. */
  ebb: number;
}

/** Shares of ice in the climate near a place along the axis of the planet, as far as weather moves it. */
export function icesNear({ ice }: Pick<ClimateLook, 'ice'>, along: number): number[] {
  return [-2, -1, 0, 1, 2].map((k) => climateAt(ice, along + (k / 2) * RAGGED_ICE));
}

/**
 * Whether ice could float anywhere in a ball around a part of the ground if chance did its utmost there.
 * Where it could not, nobody has to ask the noise itself. See `ice-border.ts`.
 */
export function canFreeze(
  { ice }: Pick<ClimateLook, 'ice'>,
  { east, up, south, distance }: SiteFrame,
  { center, radius }: Pick<TerrainPatch, 'center' | 'radius'>,
): boolean {
  const [x, y, z] = [center[0], center[1] + distance, center[2]];
  const away = Math.hypot(x, y, z);
  // As angles from the pole, because a ball that holds the pole has its coldest place inside.
  const middle = Math.acos(clamp((east[1] * x + up[1] * y + south[1] * z) / away, -1, 1));
  const wide = radius < away ? Math.asin(radius / away) : Math.PI;
  const from = Math.cos(Math.min(middle + wide, Math.PI)) - RAGGED_ICE;
  const to = Math.cos(Math.max(middle - wide, 0)) + RAGGED_ICE;
  // Between two of its values the climate runs straight, so its highest value in reach is one of them or an end.
  const last = ice.length - 1;
  return (
    ice.some((share, i) => {
      const along = (i / last) * 2 - 1;
      return share > NO_FLOES && along >= from && along <= to;
    }) || [from, to].some((along) => climateAt(ice, along) > NO_FLOES)
  );
}

/** Which programs the shore of a world needs: those that know ice, those that do not, or both. */
export type ShoreIce = 'none' | 'some' | 'all';

/** How much of the shore of a world can freeze, by the patches that hold some of it. */
export function shoreIceOf(patches: readonly TerrainPatch[]): ShoreIce {
  const shores = patches.filter(({ kinds }) => (kinds?.[1] ?? 0) > 0);
  const frozen = shores.filter(({ freezes }) => freezes).length;
  return frozen === 0 ? 'none' : frozen === shores.length ? 'all' : 'some';
}

/** Tells for every corner of the mesh what the sea can do to it. */
export function kindsOf(
  { positions, sea, indices }: Pick<TerrainMeshData, 'positions' | 'sea' | 'indices'>,
  { climate, sea: { stormReach } }: Pick<Look, 'climate' | 'sea'>,
  { east, up, south, distance }: SiteFrame,
  lay: Lay | null,
  { surfDepth, highestMark, ebb }: SeaWork,
): Uint8Array {
  const usual = Math.max(DRY.meters, DRY.climbs * stormReach);
  const border = Math.min(highestMark + MARGIN, usual) + ebb;
  /** Whether the sea works at a place that lies `height` above it on the mesh. */
  const isReached = (x: number, z: number, height: number): boolean => {
    if (Math.hypot(x, z) > FAR.from) return height <= Math.max(usual, FAR.dry) + ebb;
    // The shaders have a reading of their own of the map, and it decides where they draw water.
    return Math.min(height, lay ? drawnHeight(lay, x, z, height) : height) <= border;
  };
  const kinds = Uint8Array.from(sea, (height, i) => {
    const [x, y, z] = [positions[i * 3]!, positions[i * 3 + 1]!, positions[i * 3 + 2]!];
    // Beside the town, the finer map of the shore decides where the water ends.
    const coast = lay && coastAt(lay, x, z);
    if (Math.max(height, coast?.sea ?? height) < -COVERED) {
      const [cx, cy, cz] = [x, y + distance, z];
      const along =
        (east[1] * cx + up[1] * cy + south[1] * cz) / Math.sqrt(cx * cx + cy * cy + cz * cz);
      if (icesNear(climate, along).some((ice) => ice > NO_FLOES)) return SHORE;
      return Math.max(height, coast?.sea ?? height) < -surfDepth ? DEEP : SURF;
    }
    return isReached(x, z, height) ? SHORE : LAND;
  });
  if (!lay) return kinds;

  // A beach can lie between three corners that stand on a cliff above it.
  const place = (corner: number): Place => [
    positions[corner * 3]!,
    positions[corner * 3 + 2]!,
    sea[corner]!,
  ];
  for (let at = 0; at < indices.length; at += 3) {
    const corners = [indices[at]!, indices[at + 1]!, indices[at + 2]!] as const;
    if (corners.some((corner) => kinds[corner] !== LAND)) continue;
    // On the far side of the planet, x and z lead to the map of the town as well.
    if (positions[corners[0] * 3 + 1]! < -distance) continue;
    const [a, b, c] = corners.map(place) as [Place, Place, Place];
    if (dips(a, b, c, lay.half, isReached)) for (const corner of corners) kinds[corner] = SHORE;
  }
  return kinds;
}

/** x and z in meters, and the height above the sea on the mesh. */
type Place = [x: number, z: number, height: number];

/** Whether the sea reaches any place inside of a triangle, or on its sides. */
function dips(
  a: Place,
  b: Place,
  c: Place,
  half: number,
  isReached: (...place: Place) => boolean,
): boolean {
  const isOutside = ([x, z]: Place): boolean => Math.max(Math.abs(x), Math.abs(z)) > half;
  if (isOutside(a) && isOutside(b) && isOutside(c)) return false;
  const side = ([ax, az]: Place, [bx, bz]: Place): number => Math.hypot(ax - bx, az - bz);
  const steps = Math.ceil(Math.max(side(a, b), side(b, c), side(c, a)) / READ_EVERY);
  // Its corners have been asked already.
  if (steps < 2) return false;
  for (let i = 0; i <= steps; i += 1)
    for (let k = 0; k <= steps - i; k += 1) {
      const [u, v] = [i / steps, k / steps];
      const at = (n: 0 | 1 | 2): number => a[n] * (1 - u - v) + b[n] * u + c[n] * v;
      if (u + v > 0 && isReached(at(0), at(1), at(2))) return true;
    }
  return false;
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

type Corners = readonly [a: number, b: number, c: number];

/** The kind of a triangle whose corners, and all others that lie in it, are of these kinds. */
function joined(...kinds: readonly number[]): number {
  const least = Math.min(...kinds);
  // Between two kinds, the program that can draw both of them takes over.
  return least >= SURF || least === Math.max(...kinds) ? least : SHORE;
}

/** Puts the triangles of each patch in the order of their kinds, those for an eye far away too. */
export function sortByWater(
  mesh: TerrainMeshData,
  kinds: Uint8Array,
  { far, middle }: Pick<CutSurf, 'far' | 'middle'> = { far: [], middle: () => undefined },
): TerrainMeshData {
  const { indices, patches } = mesh;
  const sorted = new Uint32Array(indices.length);
  /** Sorts a run of triangles into another list, and tells how many indices of each kind there are. */
  const sort = (
    triangles: Uint32Array,
    goal: Uint32Array,
    start: number,
    kindOf: (corners: Corners) => number,
  ): readonly [number, number, number, number] => {
    const found = new Uint8Array(triangles.length / 3);
    const counts: [number, number, number, number] = [0, 0, 0, 0];
    for (let i = 0; i < found.length; i += 1) {
      const kind = kindOf([triangles[i * 3]!, triangles[i * 3 + 1]!, triangles[i * 3 + 2]!]);
      found[i] = kind;
      counts[kind]! += 3;
    }
    const [land, shore, surf] = counts;
    const to = [0, land, land + shore, land + shore + surf].map((from) => start + from);
    for (const [i, kind] of found.entries()) {
      goal.set(triangles.subarray(i * 3, i * 3 + 3), to[kind]!);
      to[kind]! += 3;
    }
    return counts;
  };
  const kindOf = ([a, b, c]: Corners): number => joined(kinds[a]!, kinds[b]!, kinds[c]!);

  // The finer cut has corners on a triangle of the coarser one and inside of it. A shoal may lie there.
  const along = (a: number, b: number): number => {
    const between = middle(a, b);
    return between === undefined
      ? joined(kinds[a]!, kinds[b]!)
      : joined(along(a, between), along(between, b));
  };
  const kindWithin = ([a, b, c]: Corners): number => {
    const sides = joined(along(a, b), along(b, c), along(c, a));
    const [ab, bc, ca] = [middle(a, b), middle(b, c), middle(c, a)];
    if (ab === undefined || bc === undefined || ca === undefined) return sides;
    const parts: Corners[] = [
      [a, ab, ca],
      [ab, b, bc],
      [ca, bc, c],
      [ab, bc, ca],
    ];
    return joined(sides, ...parts.map(kindWithin));
  };
  const farIndices = new Uint32Array(far.reduce((sum, one) => sum + (one?.length ?? 0), 0));
  let farStart = 0;
  return {
    ...mesh,
    kinds,
    indices: sorted,
    ...(farIndices.length > 0 && { farIndices }),
    patches: patches.map((patch, i) => {
      const { start, count } = patch;
      const own = {
        ...patch,
        kinds: sort(indices.subarray(start, start + count), sorted, start, kindOf),
      };
      const triangles = far[i];
      if (!triangles) return own;
      const cut = { start: farStart, count: triangles.length };
      farStart += cut.count;
      return {
        ...own,
        far: { ...cut, kinds: sort(triangles, farIndices, cut.start, kindWithin) },
      };
    }),
  };
}

/**
 * Where the mesh of a planet lies on the map that its pages are cut from.
 *
 * Going through all of its triangles takes a tenth of a second and more, so the worker that raises the
 * land does it. The page only looks things up. See `ground-pages.ts`.
 */

import { keyAt, onMap, parentOf, squareAt, widthOf, type Square } from './pages.ts';
import { PAGE_LEVELS } from './page-sizes.ts';
import { GROUND_PATCHES, type TerrainMeshData } from './terrain-mesh.ts';

export type Corner = [x: number, z: number];

/** Some neighboring triangles of the mesh, and their edges on the map. */
export interface Piece {
  /** First index, and how many follow. */
  start: number;
  count: number;
  low: Corner;
  high: Corner;
}

/** The squares that hold land, by their keys in rising order. */
export interface LandSquares {
  /** Those that a triangle of about their own size reaches. All of the smaller ones in them count. */
  reached: Float64Array<ArrayBuffer>;
  /** The same ones, and all that they are part of. */
  holding: Float64Array<ArrayBuffer>;
}

export interface PageMap {
  pieces: Piece[];
  /** Null for a world without a sea, where every square is land. */
  land: LandSquares | null;
}

/** Works out the map of a mesh. `radius` is that of the planet, and `distance` how far its center lies below. */
export function pageMapOf(
  mesh: TerrainMeshData,
  { radius, distance }: { radius: number; distance: number },
): PageMap {
  const corners = cornersOnMap(mesh, distance);
  const isAtSea = mesh.patches.some(({ kinds }) => kinds);
  return {
    pieces: piecesOf(mesh, corners, radius),
    land: isAtSea ? dryPlaces(mesh, corners, radius) : null,
  };
}

/** Where each corner of the mesh lies on the map, two numbers for each. */
export function cornersOnMap(
  { positions }: Pick<TerrainMeshData, 'positions'>,
  distance: number,
): Float32Array {
  const corners = new Float32Array((positions.length / 3) * 2);
  for (let i = 0; i < positions.length / 3; i += 1) {
    const spot = onMap(positions[i * 3]!, positions[i * 3 + 1]!, positions[i * 3 + 2]!, distance);
    corners[i * 2] = spot[0];
    corners[i * 2 + 1] = spot[1];
  }
  return corners;
}

/** Indices in each piece. A page near the town needs only some of the triangles in a whole patch. */
const PIECE = 3 * 256;

/**
 * Cuts the ground into pieces. The point opposite the town has no place on the map: it is the whole
 * rim. The triangles around it would cover all pages, so they are left out.
 */
export function piecesOf(
  { indices, patches }: Pick<TerrainMeshData, 'indices' | 'patches'>,
  corners: Float32Array,
  radius: number,
): Piece[] {
  const pieces: Piece[] = [];
  for (const { start, count } of patches.slice(0, GROUND_PATCHES)) {
    let piece: Piece | null = null;
    // A world has a million triangles, and whoever opens the page waits for them. So it makes no lists.
    for (let i = start; i < start + count; i += 3) {
      const a = indices[i]! * 2;
      const b = indices[i + 1]! * 2;
      const c = indices[i + 2]! * 2;
      const lowX = Math.min(corners[a]!, corners[b]!, corners[c]!);
      const highX = Math.max(corners[a]!, corners[b]!, corners[c]!);
      const lowZ = Math.min(corners[a + 1]!, corners[b + 1]!, corners[c + 1]!);
      const highZ = Math.max(corners[a + 1]!, corners[b + 1]!, corners[c + 1]!);
      if (Math.max(highX - lowX, highZ - lowZ) > radius) {
        piece = null;
        continue;
      }
      if (!piece || piece.count >= PIECE) {
        piece = { start: i, count: 0, low: [lowX, lowZ], high: [highX, highZ] };
        pieces.push(piece);
      }
      piece.count += 3;
      piece.low[0] = Math.min(piece.low[0], lowX);
      piece.low[1] = Math.min(piece.low[1], lowZ);
      piece.high[0] = Math.max(piece.high[0], highX);
      piece.high[1] = Math.max(piece.high[1], highZ);
    }
  }
  return pieces;
}

const WIDEST = PAGE_LEVELS - 1;
const WIDTHS = Array.from({ length: PAGE_LEVELS }, (_, level) => widthOf(level));

/**
 * Finds the squares that hold land that no wave reaches. As in `piecesOf`, triangles around the point
 * opposite the town do not count, or a single one of them would turn the whole sea into land.
 */
function dryPlaces(
  { indices, patches }: Pick<TerrainMeshData, 'indices' | 'patches'>,
  corners: Float32Array,
  radius: number,
): LandSquares {
  const reached = new Set<number>();
  const holding = new Set<number>();
  /** Takes the squares, about as wide as a triangle, that it may lie in. */
  const take = (minX: number, minZ: number, maxX: number, maxZ: number): void => {
    const wide = Math.max(maxX - minX, maxZ - minZ);
    if (wide > radius) return;
    let level = 0;
    while (WIDTHS[level]! < wide && level < WIDEST) level += 1;
    const width = WIDTHS[level]!;
    for (let x = Math.floor(minX / width); x <= Math.floor(maxX / width); x += 1)
      for (let z = Math.floor(minZ / width); z <= Math.floor(maxZ / width); z += 1) {
        const key = keyAt(level, x, z);
        if (reached.has(key)) continue;
        reached.add(key);
        for (let one = squareAt(level, x, z); !holding.has(one.key); one = parentOf(one)) {
          holding.add(one.key);
          if (one.level === WIDEST) break;
        }
      }
  };
  for (const { start, count, kinds } of patches.slice(0, GROUND_PATCHES))
    for (let i = start; i < start + (kinds?.[0] ?? count); i += 3) {
      const a = indices[i]! * 2;
      const b = indices[i + 1]! * 2;
      const c = indices[i + 2]! * 2;
      const [ax, bx, cx] = [corners[a]!, corners[b]!, corners[c]!];
      const [az, bz, cz] = [corners[a + 1]!, corners[b + 1]!, corners[c + 1]!];
      take(Math.min(ax, bx, cx), Math.min(az, bz, cz), Math.max(ax, bx, cx), Math.max(az, bz, cz));
    }
  return { reached: Float64Array.from(reached).sort(), holding: Float64Array.from(holding).sort() };
}

/** Whether a square of the map holds any land that no wave reaches. */
export function hasLand({ reached, holding }: LandSquares, square: Square): boolean {
  if (isIn(holding, square.key)) return true;
  for (let one = square; one.level < WIDEST;) {
    one = parentOf(one);
    if (isIn(reached, one.key)) return true;
  }
  return false;
}

/** Whether a number is among others in rising order. */
function isIn(sorted: Float64Array, wanted: number): boolean {
  let [low, high] = [0, sorted.length];
  while (low < high) {
    const middle = (low + high) >> 1;
    if (sorted[middle]! < wanted) low = middle + 1;
    else high = middle;
  }
  return sorted[low] === wanted;
}

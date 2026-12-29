/**
 * Smaller triangles where waves arrive.
 *
 * The ground of a plain needs no triangle smaller than some meters, but the front of a breaking wave
 * is one or two meters wide. So the triangles in the surf are cut in half until they are small
 * enough. Neighbors share every new corner, and no gap can open.
 *
 * From a hill, these triangles are a few pixels wide, and a card shades every pixel at an edge twice. So
 * the surf is cut a second time, less finely and over the same corners. An eye far enough from all of it
 * gets that one. The waves are never narrower than the triangles that draw them, and they widen on
 * the way there (see `surfWidening`), so both cuts draw the same waves when one takes the place of the other.
 */

import { smoothstep } from '../core/math.ts';
import type { Lay } from './shore.ts';
import { coastAt } from './shore.ts';
import type { TerrainMeshData } from './terrain-mesh.ts';

/** Longest side of a triangle in the surf: at least so many meters, and this share of the way to it. */
export const SURF_STEP = { least: 1.3, ratio: 0.0065 };
/** Between these heights above the sea, waves break and run up, in meters. */
const SURF_ZONE = { from: -9, to: 1.8 };
/** Rounds of cutting. Each one halves the longest sides. */
const ROUNDS = 4;

/** The triangles for an eye far away are so many times longer. */
export const FAR_CUT = 2;
/**
 * The waves widen while the smallest triangle in the surf shrinks from the first to the second size, in pixels.
 * On the hills of three towns, nobody could tell the two cuts apart where the nearest surf had 6 pixels
 * (pictures of 2026-12-29).
 */
const WIDENS = { from: 8.5, to: 6.5 };
/** The surf is remembered as places on a grid of so many meters. */
const SURF_CELL = 32;
/** Every new corner lies about so far from one of these places, in meters. */
const SURF_BALL = SURF_CELL * Math.SQRT1_2;
/** Surf beside the picture counts less and less, down to nothing so many halves of its size from its edge. */
const BESIDE = 0.4;

/** What an eye sees: from where, through which lens, and how large. */
export interface SurfSight {
  eye: readonly [x: number, y: number, z: number];
  /** Leads from a place to the picture, column by column, as three.js keeps a matrix. */
  toClip: readonly number[];
  /** How much the lens enlarges across and upward: the first two numbers on the diagonal of its matrix. */
  lens: readonly [across: number, up: number];
  pixelsPerRadian: number;
}

/**
 * How much wider than usual the waves are drawn, from 1 to `FAR_CUT`. `places` are the `surfPlaces` of a
 * mesh. Only at the full width does the coarser cut do.
 */
export function surfWidening(
  places: Float32Array,
  { eye, toClip: m, lens, pixelsPerRadian }: SurfSight,
): number {
  let largest = 0;
  for (let i = 0; i < places.length; i += 3) {
    const [x, y, z] = [places[i]!, places[i + 1]!, places[i + 2]!];
    const away = Math.hypot(x - eye[0], y - eye[1], z - eye[2]);
    const pixels = (SURF_STEP.least * pixelsPerRadian) / Math.max(away - SURF_BALL, 1);
    if (pixels <= largest) continue;
    let seen = 1;
    if (away > 2 * SURF_BALL) {
      const ahead = m[3]! * x + m[7]! * y + m[11]! * z + m[15]!;
      if (ahead <= 0) continue;
      const across = Math.abs(m[0]! * x + m[4]! * y + m[8]! * z + m[12]!) - SURF_BALL * lens[0];
      const up = Math.abs(m[1]! * x + m[5]! * y + m[9]! * z + m[13]!) - SURF_BALL * lens[1];
      seen = 1 - smoothstep(1, 1 + BESIDE, Math.max(across, up) / ahead);
    }
    largest = Math.max(largest, pixels * seen);
  }
  return 1 + (FAR_CUT - 1) * smoothstep(WIDENS.from, WIDENS.to, largest);
}

/** A mesh with a cut surf, and what is needed to sort its coarser cut by the kinds of the corners. */
export interface CutSurf {
  mesh: TerrainMeshData;
  /** The triangles of each patch in the coarser cut, or null where nothing has been cut. */
  far: readonly (Uint32Array | null)[];
  /** The corner in the middle of a side, if there is one. */
  middle: (a: number, b: number) => number | undefined;
}

/** Returns the mesh with small triangles in the surf around the town. */
export function refineSurf(
  mesh: TerrainMeshData,
  lay: Lay,
  /** How far the tide has fallen, how far out it bares the ground, and how high that lies. */
  bared?: {
    ebb: number;
    reach: number;
    at: (x: number, z: number) => { y: number; sea: number } | null;
  },
): CutSurf {
  const positions = Array.from(mesh.positions);
  const normals = Array.from(mesh.normals);
  const ground = Array.from(mesh.ground);
  const cover = Array.from(mesh.cover);
  const holes = Array.from(mesh.holes);
  const sea = Array.from(mesh.sea);
  const reach = Math.max(lay.half * 0.8, bared?.reach ?? 0);
  const to = SURF_ZONE.to + (bared?.ebb ?? 0);

  const inSurf = (at: number): boolean => {
    const height = sea[at]!;
    return (
      height > SURF_ZONE.from &&
      height < to &&
      Math.max(Math.abs(positions[at * 3]!), Math.abs(positions[at * 3 + 2]!)) < reach
    );
  };
  const long = (a: number, b: number, times: number): boolean => {
    const [ax, az] = [positions[a * 3]!, positions[a * 3 + 2]!];
    const [bx, bz] = [positions[b * 3]!, positions[b * 3 + 2]!];
    const away = Math.hypot(ax + bx, az + bz) / 2;
    return (
      Math.hypot(ax - bx, az - bz) >
        Math.max(SURF_STEP.least, SURF_STEP.ratio * away) * 1.5 * times &&
      (inSurf(a) || inSurf(b))
    );
  };

  /** The corner in the middle of a side. Both triangles beside it get the same one. */
  const middles = new Map<number, number>();
  const keyOf = (a: number, b: number): number => (a < b ? a * 2 ** 26 + b : b * 2 ** 26 + a);
  const middleOf = (a: number, b: number): number => {
    const key = keyOf(a, b);
    const known = middles.get(key);
    if (known !== undefined) return known;
    const at = sea.length;
    const mean = (values: number[], size: number): void => {
      for (let i = 0; i < size; i += 1)
        values.push((values[a * size + i]! + values[b * size + i]!) / 2);
    };
    mean(positions, 3);
    mean(normals, 3);
    mean(ground, 4);
    mean(cover, 4);
    mean(holes, 1);
    mean(sea, 1);
    const coast = coastAt(lay, positions[at * 3]!, positions[at * 3 + 2]!);
    if (coast) sea[at] = Math.min(coast.sea, 100);
    const own = bared?.at(positions[at * 3]!, positions[at * 3 + 2]!);
    if (own) {
      positions[at * 3 + 1] = own.y;
      sea[at] = own.sea;
    }
    middles.set(key, at);
    return at;
  };

  /** Cuts all patches until no side is longer than so many times the usual length. */
  const cutAll = (times: number): Uint32Array[] => {
    let patches = mesh.patches.map(({ start, count }) =>
      mesh.indices.subarray(start, start + count),
    );
    for (let round = 0; round < ROUNDS; round += 1) {
      let cut = 0;
      patches = patches.map((triangles) => {
        const next: number[] = [];
        for (let i = 0; i < triangles.length; i += 3) {
          let [a, b, c] = [triangles[i]!, triangles[i + 1]!, triangles[i + 2]!];
          let sides = [long(a, b, times), long(b, c, times), long(c, a, times)];
          const count = sides.filter(Boolean).length;
          if (count === 0) {
            next.push(a, b, c);
            continue;
          }
          cut += 1;
          if (count === 3) {
            const [ab, bc, ca] = [middleOf(a, b), middleOf(b, c), middleOf(c, a)];
            next.push(a, ab, ca, ab, b, bc, ca, bc, c, ab, bc, ca);
            continue;
          }
          // Turned so that the first side is cut, and with two of them, the last one is not.
          while (!sides[0] || (count === 2 && sides[2])) {
            [a, b, c] = [b, c, a];
            sides = [sides[1]!, sides[2]!, sides[0]!];
          }
          const ab = middleOf(a, b);
          if (count === 1) next.push(a, ab, c, ab, b, c);
          else {
            const bc = middleOf(b, c);
            next.push(ab, b, bc, a, ab, bc, a, bc, c);
          }
        }
        return Uint32Array.from(next);
      });
      if (cut === 0) break;
    }
    return patches;
  };
  const patches = cutAll(1);
  // A bed that the tide has bared has small forms of its own, and its shadows come from the finer cut.
  const far = bared ? null : cutAll(FAR_CUT);
  const isCut = patches.map((one, i) => one.length > mesh.patches[i]!.count);

  const indices = new Uint32Array(patches.reduce((sum, { length }) => sum + length, 0));
  let start = 0;
  const ranges = patches.map((triangles, i) => {
    const patch = { ...mesh.patches[i]!, start, count: triangles.length };
    indices.set(triangles, start);
    start += triangles.length;
    return patch;
  });
  const cut: TerrainMeshData = {
    segments: mesh.segments,
    positions: Float32Array.from(positions),
    normals: Int16Array.from(normals),
    ground: Uint8Array.from(ground),
    cover: Uint8Array.from(cover),
    holes: Float32Array.from(holes),
    sea: Float32Array.from(sea),
    indices,
    patches: ranges,
    blocks: mesh.blocks,
    ...(far && { surfPlaces: placesOf(positions, mesh.sea.length) }),
  };
  return {
    mesh: cut,
    far: patches.map((_, i) => (far && isCut[i] ? far[i]! : null)),
    middle: (a, b) => middles.get(keyOf(a, b)),
  };
}

/** One place in the middle of each cell that holds a new corner, as high as that corner. */
function placesOf(positions: readonly number[], from: number): Float32Array<ArrayBuffer> {
  const cells = new Map<string, readonly [number, number, number]>();
  for (let at = from * 3; at < positions.length; at += 3) {
    const [x, y, z] = [positions[at]!, positions[at + 1]!, positions[at + 2]!];
    const [column, row] = [Math.floor(x / SURF_CELL), Math.floor(z / SURF_CELL)];
    const key = `${column} ${row}`;
    if (!cells.has(key)) cells.set(key, [(column + 0.5) * SURF_CELL, y, (row + 0.5) * SURF_CELL]);
  }
  return Float32Array.from([...cells.values()].flat());
}

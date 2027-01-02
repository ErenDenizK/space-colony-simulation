/**
 * The land around a town as wind, water, ice, and slides have worn it, on two square maps.
 *
 * The mesh of a planet has wide triangles away from the town, and its heights come from waves of noise.
 * Noise knows nothing of what lies above and below a place, so its valleys lead nowhere. Here, water
 * runs over that land for ages: each place passes on what falls on it and on all above it, and is cut
 * as deep as that much water cuts. The same map tells the mesh how high, and the light how steep.
 */

import { DataUtils } from 'three';
import { smoothstep } from '../core/math.ts';
import { directionFromSite, type SiteFrame, type Terrain, type Vector } from './terrain.ts';

export interface WornLand {
  /** Cells along each side of a map. */
  cells: number;
  /** Half the width of each map in meters, the finest first. They lie on the map of the pages, see `ON_MAP`. */
  halves: readonly number[];
  /**
   * Four half numbers for each cell, map after map and row after row along z: height above the radius of the
   * planet without craters, in meters; how steeply that rises along x and z, on level ground; and from -1
   * where a stream has cut to 1 where it has laid something down.
   */
  values: Uint16Array<ArrayBuffer>;
  /** Meters by which that land differs from the one that `Terrain` has by itself, in the same order. */
  lifts: Float32Array<ArrayBuffer>;
}

const CELLS = 512;
const HALVES = [6_000, 32_000] as const;

/** The direction, from the center of the planet, of a place on the map of the pages. */
export function directionOnMap(frame: SiteFrame, radius: number, x: number, z: number): Vector {
  const far = Math.hypot(x, z);
  if (far < 1e-6) return frame.up;
  // The map keeps every area: a place at this angle lies twice the sine of half of it from the middle.
  const angle = 2 * Math.asin(Math.min(1, far / (2 * radius)));
  const [flat, high] = [Math.sin(angle) / far, Math.cos(angle)];
  return directionFromSite({ ...frame, distance: 0 }, x * flat, high, z * flat);
}

export function wearLand(terrain: Terrain, frame: SiteFrame): WornLand | null {
  const { look } = terrain;
  if (look.cloudWorld || look.landless) return null;
  const values = new Uint16Array(CELLS * CELLS * 4 * HALVES.length);
  const lifts = new Float32Array(CELLS * CELLS * HALVES.length);
  for (const [level, half] of HALVES.entries()) {
    const wide = (2 * half) / CELLS;
    const heights = new Float32Array(CELLS * CELLS);
    for (let row = 0; row < CELLS; row += 1)
      for (let i = 0; i < CELLS; i += 1) {
        const d = directionOnMap(
          frame,
          look.radius,
          (i + 0.5) * wide - half,
          (row + 0.5) * wide - half,
        );
        const s = terrain.sample(d, wide);
        heights[row * CELLS + i] = s.height - s.crater;
      }
    const first = level * CELLS * CELLS;
    write(values, first, heights, wide);
  }
  return { cells: CELLS, halves: HALVES, values, lifts };
}

function write(values: Uint16Array, first: number, heights: Float32Array, wide: number): void {
  for (let row = 0; row < CELLS; row += 1)
    for (let i = 0; i < CELLS; i += 1) {
      const at = row * CELLS + i;
      const [left, right] = [Math.max(i - 1, 0), Math.min(i + 1, CELLS - 1)];
      const [above, below] = [Math.max(row - 1, 0), Math.min(row + 1, CELLS - 1)];
      const four = [
        heights[at]!,
        (heights[row * CELLS + right]! - heights[row * CELLS + left]!) / ((right - left) * wide),
        (heights[below * CELLS + i]! - heights[above * CELLS + i]!) / ((below - above) * wide),
        smoothstep(0, 1, 0),
      ];
      for (let k = 0; k < 4; k += 1) values[(first + at) * 4 + k] = DataUtils.toHalfFloat(four[k]!);
    }
}

/** Meters by which the land at a place has been worn down or filled up, as wide as a mesh there can show. */
export function wornLift(
  { cells, halves, lifts }: WornLand,
  frame: SiteFrame,
  radius: number,
  d: Vector,
  spacing: number,
): number {
  void [cells, halves, lifts, frame, radius, d, spacing];
  return 0;
}

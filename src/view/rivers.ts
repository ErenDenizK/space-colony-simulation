/**
 * Where the rain of a world runs down to its sea.
 *
 * Water leaves each place by the lowest way that leads out. So the land is filled from the sea upward, always
 * at the lowest shore of what is wet already (the priority flood of Barnes, Lehman, and Mulla 2014, from memory).
 * Whoever reached a place first is where its water goes, also over the brim of a hollow. Then the rain of all land
 * is added up along these ways, and where enough of it has come together there is a river.
 *
 * The corners of the ground are the map for this, and a river follows the sides of triangles. Only an eye far above
 * sees these rivers (`shaders/afar.ts`). Near the town there are none, because nothing on the ground there
 * knows of them.
 */

import { clamp } from '../core/math.ts';

/** Around the town so far out no river runs, in meters. */
const NO_RIVER = 5_000;
/** Land that feeds the smallest river and the largest one, as shares of all land. */
const FED = { least: 0.0035, most: 0.06 };
/** Width of these two rivers, in meters. That of the largest is a choice: on worlds so small, no true one could be seen. */
export const RIVER = { least: 45, most: 260 };
/** What no height of the mesh knows turns a river a little to one side, in meters. */
const UNKNOWN = 5;
/** Water on a level plain still has to go somewhere, so much lower at each corner, in meters. */
const FALLS = 0.01;

/** Rings of corners around a town, as `buildTerrainMesh` lays them out. */
export interface Basin {
  radii: readonly number[];
  segments: number;
  /** Radius of the planet in meters. */
  planet: number;
  /** For each corner, the middle one first. */
  heights: Float32Array;
  /** Height above the sea. */
  sea: Float32Array;
  /** Rain that runs off at a corner, as a share of the most. None does where all water is ice. */
  rain: (ring: number, corner: number) => number;
}

/** A queue that always gives the lowest number first. */
class Lowest {
  private readonly keys: Float32Array;
  private readonly values: Int32Array;
  private size = 0;

  constructor(most: number) {
    this.keys = new Float32Array(most + 1);
    this.values = new Int32Array(most + 1);
  }

  push(key: number, value: number): void {
    const { keys, values } = this;
    let at = this.size;
    this.size += 1;
    while (at > 0) {
      const above = (at - 1) >> 1;
      if (keys[above]! <= key) break;
      keys[at] = keys[above]!;
      values[at] = values[above]!;
      at = above;
    }
    keys[at] = key;
    values[at] = value;
  }

  /** The value with the lowest key, or -1. */
  pop(): number {
    if (this.size === 0) return -1;
    const { keys, values } = this;
    const first = values[0]!;
    this.size -= 1;
    const key = keys[this.size]!;
    const value = values[this.size]!;
    let at = 0;
    for (;;) {
      let below = at * 2 + 1;
      if (below >= this.size) break;
      if (below + 1 < this.size && keys[below + 1]! < keys[below]!) below += 1;
      if (keys[below]! >= key) break;
      keys[at] = keys[below]!;
      values[at] = values[below]!;
      at = below;
    }
    keys[at] = key;
    values[at] = value;
    return first;
  }
}

/** An even number from -1 to 1 that always is the same for a corner. */
function chanceOf(index: number): number {
  const mixed = Math.imul(index ^ (index >>> 15), 0x2c1b3c6d);
  return (((mixed ^ (mixed >>> 12)) >>> 0) / 2 ** 32) * 2 - 1;
}

/**
 * Two numbers from 0 to 255 for each corner: 255 on a river and 0 beside it, and how large the river is. The second
 * one is also told to the corners beside a river, so that it does not change between its middle and its bank.
 * Null where no rain reaches a sea.
 */
export function riversOf({
  radii,
  segments,
  planet,
  heights,
  sea,
  rain,
}: Basin): Uint8Array<ArrayBuffer> | null {
  const rings = radii.length;
  const first = radii.findIndex((radius) => radius >= NO_RIVER);
  if (first < 0) return null;
  const count = rings * segments;
  const indexOf = (ring: number, turn: number): number =>
    ring * segments + ((turn + segments) % segments);
  const around = new Int32Array(6);
  const neighborsOf = (at: number): number => {
    const ring = Math.floor(at / segments);
    const turn = at - ring * segments;
    const side = ring % 2 === 0 ? -1 : 1;
    around[0] = indexOf(ring, turn - 1);
    around[1] = indexOf(ring, turn + 1);
    let found = 2;
    if (ring > first) {
      around[found++] = indexOf(ring - 1, turn);
      around[found++] = indexOf(ring - 1, turn + side);
    }
    if (ring < rings - 1) {
      around[found++] = indexOf(ring + 1, turn);
      around[found++] = indexOf(ring + 1, turn + side);
    }
    return found;
  };
  // Behind the middle of the town comes the first ring.
  const isLand = (at: number): boolean => sea[at + 1]! > 0;

  const level = new Float32Array(count);
  const to = new Int32Array(count).fill(-1);
  const reached = new Uint8Array(count);
  const order = new Int32Array(count);
  let wet = 0;
  const shores = new Lowest(count);
  for (let at = first * segments; at < count; at += 1) {
    if (isLand(at)) continue;
    reached[at] = 1;
    const found = neighborsOf(at);
    for (let k = 0; k < found; k += 1)
      if (isLand(around[k]!)) {
        shores.push(-Infinity, at);
        break;
      }
  }
  for (let at = shores.pop(); at >= 0; at = shores.pop()) {
    if (isLand(at)) order[wet++] = at;
    const found = neighborsOf(at);
    for (let k = 0; k < found; k += 1) {
      const next = around[k]!;
      if (reached[next] === 1) continue;
      reached[next] = 1;
      to[next] = at;
      const own = heights[next + 1]! + UNKNOWN * chanceOf(next);
      level[next] = isLand(at) ? Math.max(own, level[at]! + FALLS) : own;
      shores.push(level[next]!, next);
    }
  }
  if (wet === 0) return null;

  const flow = new Float32Array(count);
  let land = 0;
  for (let ring = first; ring < rings; ring += 1) {
    const step = (radii[Math.min(ring + 1, rings - 1)]! - radii[Math.max(ring - 1, 0)]!) / 2;
    const area = step * ((planet * Math.sin(radii[ring]! / planet) * 2 * Math.PI) / segments);
    for (let turn = 0; turn < segments; turn += 1) {
      const at = ring * segments + turn;
      if (!isLand(at)) continue;
      land += area;
      flow[at] = area * rain(ring, turn);
    }
  }
  for (let k = wet - 1; k >= 0; k -= 1) flow[to[order[k]!]!]! += flow[order[k]!]!;

  const rivers = new Uint8Array(heights.length * 2);
  const [least, most] = [FED.least * land, FED.most * land];
  let some = false;
  for (let k = 0; k < wet; k += 1) {
    const at = order[k]!;
    if (flow[at]! < least) continue;
    some = true;
    // A river twice as wide carries about four times as much.
    const size = Math.sqrt(clamp(flow[at]! / most, 0, 1));
    const mouth = to[at]!;
    for (const corner of isLand(mouth) ? [at] : [at, mouth]) {
      rivers[(corner + 1) * 2] = 255;
      const found = neighborsOf(corner);
      for (let n = -1; n < found; n += 1) {
        const beside = ((n < 0 ? corner : around[n]!) + 1) * 2 + 1;
        rivers[beside] = Math.max(rivers[beside]!, Math.round(size * 255));
      }
    }
  }
  return some ? rivers : null;
}

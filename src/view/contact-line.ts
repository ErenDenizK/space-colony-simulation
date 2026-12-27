/**
 * The dark line where a small thing stands on the ground.
 *
 * A crate under a high star throws less shadow than the maps of shadows show, and the shade that a
 * whole building casts is meters wide. The designs hold a film of painted shade below such things, but
 * their meshes leave it out. So the line is found here again, from what the mesh says: where it
 * comes close to the ground, how wide it is there, and how high it stands.
 */

import {
  DataArrayTexture,
  LinearFilter,
  LinearMipmapLinearFilter,
  RGFormat,
  UnsignedByteType,
} from 'three';
import { clamp, smoothstep } from '../core/math.ts';

/** How dark the ground is around one model, in its own space, in meters. */
export interface ContactLine {
  /** Middle of the image, and half its width and depth. */
  middle: readonly [x: number, z: number];
  half: readonly [x: number, z: number];
  /**
   * Two numbers for each texel: from 0 for open ground to 255 right at the thing and below it, and how
   * high the thing stands there, against `TALLEST`.
   */
  dark: Uint8Array;
}

/** What the mesh says about each cell of the ground below it. Heights are in meters. */
export interface Cells {
  nx: number;
  nz: number;
  /** Width of a cell, in meters. */
  cell: number;
  /** The corner of the first cell. */
  origin: readonly [x: number, z: number];
  /** The lowest point above each cell, or Infinity where there is none. */
  bottoms: Float32Array;
  /** For each cell, one bit for every layer of the air above it in which there is something. */
  layers: Uint32Array;
}

/** Texels along each side of an image. */
export const LINE_SIZE = 256;
/** The line ends at this share of the height of the thing, and never farther out than this, in meters. */
const REACH = 1 / 3;
const FARTHEST = 0.32;
/** A thin leg takes light only from what lies closer than this many times half its width. */
const WIDTHS = 1.6;
/** From this half width on, in meters, a thing takes as much light as a wider one. */
const BROAD = 0.12;
/** That width is looked for so far around each cell, in meters. */
const AROUND = 0.2;
/** The shade is full in a narrow strip right at the edge, so that the line has a core. */
const EDGE = 1.25;
/** From a gap of the first height on, light gets below a thing, and above the second none is missing. */
const GAP = [0.18, 0.32] as const;
/** What is lower is a mat or the thin foot of a slope, and has no side that could take light. */
const FLAT = [0.12, 0.28] as const;
/** What rises higher is a wall. Its own shade and the soil that lies against it hold it to the ground. */
const TALL = [1.5, 2.2] as const;
/** So far beside a cell, what rises there still belongs to the same wall, in meters. */
const ASIDE = 0.35;
/** What the mesh does above this height does not matter here, in meters. */
export const TALLEST = TALL[1];
/** Thickness of a layer of air, in meters. All of them have to fit into 32 bits. */
const LAYER = 0.07;

/** The bit of the layer that a height lies in. */
export const layerOf = (y: number): number => 1 << clamp(Math.floor(y / LAYER), 0, 31);

/**
 * How high a thing stands over each cell, from the ground up without a gap, in meters. A roof or a
 * rope overhead does not belong to it.
 */
function heightsOf({ nx, nz, bottoms, layers }: Cells): Float32Array {
  return new Float32Array(nx * nz).map((_, at) => {
    if (bottoms[at]! >= GAP[1]) return 0;
    let there = 0;
    // An edge is seldom upright, so the cells beside this one count as well.
    for (const k of [-nx, 0, nx]) for (const i of [-1, 0, 1]) there |= layers[at + k + i] ?? 0;
    let height = 0;
    // One empty layer may only mean that no point of the mesh was looked at there.
    for (let layer = 0; layer * LAYER < TALLEST && there >>> layer; layer += 1) {
      if ((there >>> layer) & 1) height = layer + 0.5;
      else if (!((there >>> layer) & 2)) break;
    }
    return height * LAYER;
  });
}

/**
 * Returns the line around whatever small stands there, or null if nothing does. `highestWithin`
 * finds the highest value within some meters of each cell, and `depthsOf` how deep each marked cell
 * lies inside of what is marked, in meters.
 */
export function lineAround(
  cells: Cells,
  highestWithin: (values: Float32Array, meters: number) => Float32Array,
  depthsOf: (marked: Uint8Array) => Float32Array,
): ContactLine | null {
  const { nx, nz, cell, origin, bottoms } = cells;
  const heights = heightsOf(cells);
  const rises = highestWithin(heights, ASIDE);
  const marked = new Uint8Array(nx * nz);
  const strengths = new Float32Array(nx * nz);
  let [left, right, back, front] = [nx, -1, nz, -1];
  bottoms.forEach((bottom, at) => {
    if (bottom >= GAP[1]) return;
    // A leg is as wide as itself, not as the bench on top of it.
    if (bottom < GAP[0]) marked[at] = 1;
    const strength =
      (1 - smoothstep(...GAP, bottom)) *
      smoothstep(...FLAT, heights[at]!) *
      (1 - smoothstep(...TALL, rises[at]!));
    if (strength < 0.02) return;
    strengths[at] = strength;
    const [i, k] = [at % nx, Math.floor(at / nx)];
    [left, right] = [Math.min(left, i), Math.max(right, i)];
    [back, front] = [Math.min(back, k), Math.max(front, k)];
  });
  if (right < 0) return null;
  const widths = highestWithin(depthsOf(marked), AROUND);
  const half = [
    ((right + 1 - left) * cell) / 2 + FARTHEST + cell,
    ((front + 1 - back) * cell) / 2 + FARTHEST + cell,
  ] as const;
  const middle = [
    origin[0] + ((right + 1 + left) * cell) / 2,
    origin[1] + ((front + 1 + back) * cell) / 2,
  ] as const;
  const dark = new Uint8Array(2 * LINE_SIZE * LINE_SIZE);
  const [texelX, texelZ] = [(2 * half[0]) / LINE_SIZE, (2 * half[1]) / LINE_SIZE];
  strengths.forEach((strength, from) => {
    if (strength === 0) return;
    const x = origin[0] + ((from % nx) + 0.5) * cell - middle[0] + half[0];
    const z = origin[1] + (Math.floor(from / nx) + 0.5) * cell - middle[1] + half[1];
    // What lies inside of a thing only fills its own cell. The line starts at the cells around it.
    const isInside = [-nx, -1, 1, nx].every((step) => strengths[from + step]! >= strength);
    const reach = Math.min(heights[from]! * REACH, FARTHEST, WIDTHS * widths[from]!);
    const most = 255 * strength * Math.min(widths[from]! / BROAD, 1);
    const far = (isInside ? 0 : reach) + cell / 2;
    const high = (255 * heights[from]!) / TALLEST;
    const firstU = Math.max(Math.floor((x - far) / texelX), 0);
    const lastU = Math.min(Math.ceil((x + far) / texelX), LINE_SIZE - 1);
    const firstV = Math.max(Math.floor((z - far) / texelZ), 0);
    const lastV = Math.min(Math.ceil((z + far) / texelZ), LINE_SIZE - 1);
    for (let v = firstV; v <= lastV; v += 1) {
      // From the side of the cell, not from its middle.
      const dz = Math.max(Math.abs((v + 0.5) * texelZ - z) - cell / 2, 0);
      for (let u = firstU; u <= lastU; u += 1) {
        const dx = Math.max(Math.abs((u + 0.5) * texelX - x) - cell / 2, 0);
        const share = 1 - Math.sqrt(dx * dx + dz * dz) / reach;
        if (share <= 0) continue;
        const texel = 2 * (v * LINE_SIZE + u);
        const value = most * Math.min(share * EDGE, 1) ** 2;
        if (value <= dark[texel]!) continue;
        // Whatever darkens a place most also decides how much soil hides it.
        dark[texel] = value;
        dark[texel + 1] = high;
      }
    }
  });
  return { middle, half, dark };
}

/** The images of all lines in a town, one behind the other. */
export class LineImages {
  texture = imagesOf([]);
  private readonly rows = new Map<ContactLine, number>();

  /** Returns the number of the image of each line. */
  numbers(lines: readonly ContactLine[]): number[] {
    const before = this.rows.size;
    for (const line of lines) if (!this.rows.has(line)) this.rows.set(line, this.rows.size);
    if (this.rows.size > before) {
      this.texture.dispose();
      this.texture = imagesOf([...this.rows.keys()]);
    }
    return lines.map((line) => this.rows.get(line)!);
  }
}

function imagesOf(lines: readonly ContactLine[]): DataArrayTexture {
  const area = 2 * LINE_SIZE * LINE_SIZE;
  const depth = Math.max(lines.length, 1);
  const data = new Uint8Array(depth * area);
  lines.forEach(({ dark }, row) => data.set(dark, row * area));
  const texture = new DataArrayTexture(data, LINE_SIZE, LINE_SIZE, depth);
  texture.format = RGFormat;
  texture.type = UnsignedByteType;
  texture.magFilter = LinearFilter;
  // Seen from afar, a texel of the ground is wider than the line and has to hold its mean.
  texture.minFilter = LinearMipmapLinearFilter;
  texture.generateMipmaps = true;
  texture.needsUpdate = true;
  texture.name = 'contact lines';
  return texture;
}

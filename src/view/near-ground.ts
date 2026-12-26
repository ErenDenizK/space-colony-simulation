/**
 * A finer mesh of the ground around the eye.
 *
 * The mesh of the planet has steps of two meters at a town, which is too coarse for a drift at the
 * foot of a wall. This one lies on it exactly: every corner takes its place, its light, and all else
 * from the triangle of the planet's mesh that it lies in. Only the map of what has settled lifts it
 * further. Its corners stay on one grid that is fixed to the ground, so nothing swims when the eye
 * moves on, and only the strip that comes into it has to be worked out.
 */

import { BufferAttribute, BufferGeometry, Mesh, Sphere, Vector3, type Material } from 'three';
import type { TerrainMeshData } from './terrain-mesh.ts';

/** Beyond this distance from the middle of the town, the mesh of the planet is all there is. */
const FARTHEST = 900;

type Numbers = Record<number, number>;

export class NearGround {
  readonly mesh: Mesh;
  /** The first corner of the patch, counted in steps from the middle of the town, or null without one. */
  private first: [i: number, row: number] | null = null;
  private readonly side: number;
  private readonly half: number;
  private readonly step: number;
  private source: { mesh: TerrainMeshData; rings: Float64Array } | null = null;
  private readonly corners;

  /**
   * `half` is half the width of the patch and `step` the distance between two corners, in meters.
   * The patch can lie only where a whole and even number of steps leads.
   */
  constructor(half: number, step: number) {
    this.half = half;
    this.step = step;
    this.side = Math.round((2 * half) / step) + 1;
    const { side } = this;
    const count = side * side;
    this.corners = {
      position: new BufferAttribute(new Float32Array(count * 3), 3),
      normal: new BufferAttribute(new Int16Array(count * 3), 3, true),
      // Rounded to whole steps of the planet's mesh, slow changes would show as lines.
      ground: new BufferAttribute(new Uint16Array(count * 4), 4, true),
      cover: new BufferAttribute(new Uint16Array(count * 4), 4, true),
      sea: new BufferAttribute(new Float32Array(count), 1),
      hole: new BufferAttribute(new Float32Array(count), 1),
    };
    const geometry = new BufferGeometry();
    for (const [name, attribute] of Object.entries(this.corners))
      geometry.setAttribute(name, attribute);
    const index = new Uint32Array((side - 1) * (side - 1) * 6);
    let at = 0;
    for (let row = 0; row + 1 < side; row += 1)
      for (let i = 0; i + 1 < side; i += 1) {
        const a = row * side + i;
        // The diagonals alternate, so that a ridge has no preferred direction.
        const flip = (row + i) % 2 === 1;
        index.set(
          flip
            ? [a, a + side, a + 1, a + 1, a + side, a + side + 1]
            : [a, a + side, a + side + 1, a, a + side + 1, a + 1],
          at,
        );
        at += 6;
      }
    geometry.setIndex(new BufferAttribute(index, 1));
    geometry.boundingSphere = new Sphere(new Vector3(), half * 1.6 + 20);
    this.mesh = new Mesh(geometry);
    this.mesh.name = 'near ground';
    this.mesh.matrixAutoUpdate = false;
    this.mesh.visible = false;
  }

  /** Takes the ground of another planet. */
  setGround(mesh: TerrainMeshData, material: Material): void {
    this.mesh.material = material;
    this.source = { mesh, rings: ringsOf(mesh, FARTHEST * 1.2) };
    this.first = null;
    this.mesh.visible = false;
  }

  /** Whether the ground around a place is known this finely. */
  reaches(x: number, z: number): boolean {
    return this.source !== null && Math.hypot(x, z) + this.half * 1.5 < FARTHEST;
  }

  hide(): void {
    this.mesh.visible = false;
  }

  /** Lays the patch around a place. Does nothing if it is there. */
  show(x: number, z: number): void {
    this.mesh.visible = true;
    const { side, half, step, first } = this;
    const [left, top] = [x, z].map((at) => Math.round((at - half) / step)) as [number, number];
    if (first?.[0] === left && first[1] === top) return;
    this.first = [left, top];
    const [right, down] = first ? [left - first[0], top - first[1]] : [side, side];
    const isFar = Math.max(Math.abs(right), Math.abs(down)) >= side;
    if (!isFar) this.slide(right, down);
    for (let row = 0; row < side; row += 1) {
      const isNew = isFar || row + down < 0 || row + down >= side;
      // What was in the patch before has only moved in the arrays.
      const from = isNew || right <= 0 ? 0 : side - right;
      const to = isNew || right >= 0 ? side : -right;
      if (isNew || right !== 0)
        for (let i = from; i < to; i += 1) this.lay(row * side + i, left + i, top + row);
    }
    for (const attribute of Object.values(this.corners)) attribute.needsUpdate = true;
    const heights = this.corners.position.array;
    let lowest = Infinity;
    let highest = -Infinity;
    for (let at = 1; at < heights.length; at += 3) {
      lowest = Math.min(lowest, heights[at]!);
      highest = Math.max(highest, heights[at]!);
    }
    const ball = this.mesh.geometry.boundingSphere!;
    ball.center.set(x, (lowest + highest) / 2, z);
    ball.radius = half * 1.5 + (highest - lowest) / 2 + 8;
  }

  /** Moves all corners that stay in the patch, which goes on by some steps along x and z. */
  private slide(right: number, down: number): void {
    const { side } = this;
    const stays = side - Math.abs(right);
    for (const { array, itemSize } of Object.values(this.corners))
      for (let k = 0; k < side - Math.abs(down); k += 1) {
        // Rows are taken in the order in which none is written before it has been read.
        const row = down >= 0 ? k : side - 1 - k;
        const goal = (row * side + Math.max(-right, 0)) * itemSize;
        const source = ((row + down) * side + Math.max(right, 0)) * itemSize;
        array.copyWithin(goal, source, source + stays * itemSize);
      }
  }

  /** Works out one corner, some steps along x and z from the middle of the town. */
  private lay(at: number, i: number, row: number): void {
    const { position, normal, ground, cover, sea, hole } = this.corners;
    const { mesh, rings } = this.source!;
    const [x, z] = [i * this.step, row * this.step];
    const [a, b, c, u, v, w] = triangleAt(x, z, mesh.segments, rings);
    const mix = (goal: Numbers, source: Numbers, size: number, scale = 1): void => {
      for (let n = 0; n < size; n += 1)
        goal[at * size + n] =
          (source[a * size + n]! * u + source[b * size + n]! * v + source[c * size + n]! * w) *
          scale;
    };
    mix(position.array, mesh.positions, 3);
    mix(normal.array, mesh.normals, 3);
    // From 8 bits to 16.
    mix(ground.array, mesh.ground, 4, 257);
    mix(cover.array, mesh.cover, 4, 257);
    mix(sea.array, mesh.sea, 1);
    mix(hole.array, mesh.holes, 1);
    position.array[at * 3] = x;
    position.array[at * 3 + 2] = z;
  }
}

/** Distance of each ring of corners from the middle of the town, up to `farthest` meters. */
function ringsOf({ positions, segments }: TerrainMeshData, farthest: number): Float64Array {
  const rings: number[] = [];
  for (let i = 1; i + segments < positions.length / 3; i += segments) {
    const far = Math.hypot(positions[i * 3]!, positions[i * 3 + 2]!);
    if (far > farthest) break;
    rings.push(far);
  }
  return Float64Array.from(rings);
}

/**
 * Height of the ground as the mesh of the planet draws it, for places up to `farthest` meters from
 * the town. Far out, its triangles are larger than small craters and cut off their rims.
 */
export function drawnGround(
  mesh: TerrainMeshData,
  farthest: number,
): (x: number, z: number) => number {
  const rings = ringsOf(mesh, farthest * 1.1);
  const height = (corner: number): number => mesh.positions[corner * 3 + 1]!;
  return (x, z) => {
    const [a, b, c, u, v, w] = triangleAt(x, z, mesh.segments, rings);
    return height(a) * u + height(b) * v + height(c) * w;
  };
}

/** The triangle of the planet's mesh that a place lies in: its corners, and the share of each. */
export function triangleAt(
  x: number,
  z: number,
  segments: number,
  rings: Float64Array,
): [a: number, b: number, c: number, u: number, v: number, w: number] {
  const far = Math.hypot(x, z);
  let low = 0;
  let high = rings.length - 1;
  while (high - low > 1) {
    const middle = (low + high) >> 1;
    if (rings[middle]! <= far) low = middle;
    else high = middle;
  }
  const out = Math.min(Math.max((far - rings[low]!) / (rings[high]! - rings[low]!), 0), 1);
  const around = (Math.atan2(z, x) / (Math.PI * 2)) * segments;
  // Every other ring is turned by half a step.
  const isEven = low % 2 === 0;
  const skewed = isEven ? around - 0.5 * out : around - 0.5 + 0.5 * out;
  const j = Math.floor(skewed);
  const f = skewed - j;
  const corner = (ring: number, k: number): number =>
    1 + ring * segments + ((((j + k) % segments) + segments) % segments);
  const [a, b, c, d] = [corner(low, 0), corner(low, 1), corner(high, 0), corner(high, 1)];
  if (isEven)
    return f + out <= 1 ? [a, b, c, 1 - f - out, f, out] : [b, c, d, 1 - out, 1 - f, f + out - 1];
  return f >= out ? [a, b, d, 1 - f, f - out, out] : [a, d, c, 1 - out, f, out - f];
}

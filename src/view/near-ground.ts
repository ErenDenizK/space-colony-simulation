/**
 * A finer mesh of the ground around the eye.
 *
 * The mesh of the planet has steps of two meters at a town, which is too coarse for a drift at the
 * foot of a wall. This one lies on it exactly: every corner takes its place, its light, and all else
 * from the triangle of the planet's mesh that it lies in. Only the map of what has settled lifts it
 * further. Its corners stay on one grid that is fixed to the ground, so nothing swims when the eye
 * moves on.
 */

import { BufferAttribute, BufferGeometry, Mesh, Sphere, Vector3, type Material } from 'three';
import { ringsOf, triangleAt } from './drawn-ground.ts';
import { LAND, SURF } from './open-sea.ts';
import type { TerrainMeshData } from './terrain-mesh.ts';

/** Cells along each side of a tile. All triangles of a tile go to one program. */
const TILE = 8;

/** Beyond this distance from the middle of the town, the mesh of the planet is all there is. */
const FARTHEST = 900;

export class NearGround {
  readonly mesh: Mesh;
  /** Middle of the patch, or null while there is none. */
  private middle: [x: number, z: number, half: number] | null = null;
  private readonly side: number;
  private source: { mesh: TerrainMeshData; rings: Float64Array } | null = null;
  private readonly corners;
  /** The triangles tile by tile, and where each tile begins. */
  private readonly tiles: { indices: Uint32Array; starts: number[] };
  /** What each tile belongs to, as in `open-sea.ts`. */
  private order: string | null = null;

  /** `half` is half the width of the patch and `step` the distance between two corners, in meters. */
  constructor(half: number, step: number) {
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
    const starts: number[] = [];
    this.eachTile((cells) => {
      starts.push(at);
      for (const a of cells) {
        // The diagonals alternate, so that a ridge has no preferred direction.
        const flip = (Math.floor(a / side) + (a % side)) % 2 === 1;
        index.set(
          flip
            ? [a, a + side, a + 1, a + 1, a + side, a + side + 1]
            : [a, a + side, a + side + 1, a, a + side + 1, a + 1],
          at,
        );
        at += 6;
      }
    });
    this.tiles = { indices: index.slice(), starts: [...starts, at] };
    geometry.setIndex(new BufferAttribute(index, 1));
    geometry.boundingSphere = new Sphere(new Vector3(), half * 1.6 + 20);
    this.mesh = new Mesh(geometry);
    this.mesh.name = 'near ground';
    this.mesh.matrixAutoUpdate = false;
    this.mesh.visible = false;
  }

  /** Tells the first corner of every cell of each tile. */
  private eachTile(tell: (cells: number[]) => void): void {
    const cells = this.side - 1;
    for (let row = 0; row < cells; row += TILE)
      for (let i = 0; i < cells; i += TILE) {
        const own: number[] = [];
        for (let r = row; r < Math.min(row + TILE, cells); r += 1)
          for (let k = i; k < Math.min(i + TILE, cells); k += 1) own.push(r * this.side + k);
        tell(own);
      }
  }

  /**
   * Takes the ground of another planet. At a sea there are three materials: for dry land, for the
   * shore, and for open water.
   */
  setGround(mesh: TerrainMeshData, material: Material | Material[]): void {
    this.mesh.material = material;
    this.order = null;
    const { geometry } = this.mesh;
    geometry.clearGroups();
    if (Array.isArray(material)) geometry.addGroup(0, Infinity, 1);
    this.source = { mesh, rings: ringsOf(mesh, FARTHEST * 1.2) };
    this.middle = null;
    this.mesh.visible = false;
  }

  /** Whether the ground is known this finely so far around a place, in meters. */
  reaches(x: number, z: number, half: number): boolean {
    return this.source !== null && Math.hypot(x, z) + half * 1.5 < FARTHEST;
  }

  hide(): void {
    this.mesh.visible = false;
  }

  /**
   * Lays the patch around a place. Does nothing if it is there. A wider patch has as many corners, so
   * its steps are longer, and they stay about as long in the picture.
   */
  show(x: number, z: number, half: number): void {
    this.mesh.visible = true;
    if (this.middle?.[0] === x && this.middle[1] === z && this.middle[2] === half) return;
    this.middle = [x, z, half];
    const { side } = this;
    const { position, normal, ground, cover, sea, hole } = this.corners;
    const { mesh, rings } = this.source!;
    const from = [
      mesh.positions,
      mesh.normals,
      mesh.ground,
      mesh.cover,
      mesh.sea,
      mesh.holes,
    ] as const;
    const to = [
      position.array,
      normal.array,
      ground.array,
      cover.array,
      sea.array,
      hole.array,
    ] as const;
    const sizes = [3, 3, 4, 4, 1, 1] as const;
    // From 8 bits to 16.
    const scales = [1, 1, 257, 257, 1, 1] as const;
    const step = (2 * half) / (side - 1);
    let lowest = Infinity;
    let highest = -Infinity;
    const kinds = Array.isArray(this.mesh.material) ? mesh.kinds : undefined;
    const least = new Uint8Array(kinds ? side * side : 0);
    const most = new Uint8Array(kinds ? side * side : 0);
    for (let row = 0; row < side; row += 1)
      for (let i = 0; i < side; i += 1) {
        const px = x - half + i * step;
        const pz = z - half + row * step;
        const at = row * side + i;
        const [a, b, c, u, v, w] = triangleAt(px, pz, mesh.segments, rings);
        if (kinds) {
          least[at] = Math.min(kinds[a]!, kinds[b]!, kinds[c]!);
          most[at] = Math.max(kinds[a]!, kinds[b]!, kinds[c]!);
        }
        for (let k = 0; k < sizes.length; k += 1) {
          const [source, goal, size, scale] = [from[k]!, to[k]!, sizes[k]!, scales[k]!];
          for (let n = 0; n < size; n += 1)
            goal[at * size + n] =
              (source[a * size + n]! * u + source[b * size + n]! * v + source[c * size + n]! * w) *
              scale;
        }
        position.array[at * 3] = px;
        position.array[at * 3 + 2] = pz;
        const y = position.array[at * 3 + 1]!;
        if (y < lowest) lowest = y;
        if (y > highest) highest = y;
      }
    for (const attribute of Object.values(this.corners)) attribute.needsUpdate = true;
    if (kinds) this.sort(least, most);
    const ball = this.mesh.geometry.boundingSphere!;
    ball.center.set(x, (lowest + highest) / 2, z);
    ball.radius = half * 1.5 + (highest - lowest) / 2 + 8;
  }

  /** Gives each tile to the smallest program that can draw all of it. */
  private sort(least: Uint8Array, most: Uint8Array): void {
    const { side } = this;
    const uses: number[] = [];
    this.eachTile((cells) => {
      let [low, high] = [Infinity, 0];
      for (const cell of cells)
        for (const at of [cell, cell + 1, cell + side, cell + side + 1]) {
          low = Math.min(low, least[at]!);
          high = Math.max(high, most[at]!);
        }
      uses.push(high === LAND ? 0 : low >= SURF ? 2 : 1);
    });
    const order = uses.join('');
    if (order === this.order) return;
    this.order = order;
    const { geometry } = this.mesh;
    const index = geometry.index!;
    const { indices, starts } = this.tiles;
    geometry.clearGroups();
    let to = 0;
    for (let use = 0; use < 3; use += 1) {
      const from = to;
      for (const [tile, own] of uses.entries()) {
        if (own !== use) continue;
        const part = indices.subarray(starts[tile], starts[tile + 1]);
        (index.array as Uint32Array).set(part, to);
        to += part.length;
      }
      if (to > from) geometry.addGroup(from, to - from, use);
    }
    index.needsUpdate = true;
  }
}

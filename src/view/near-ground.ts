/**
 * A finer mesh of the ground around the eye.
 *
 * The mesh of the planet has steps of two meters at a town, which is too coarse for a drift at the
 * foot of a wall. This one lies on it exactly: every corner takes its place, its light, and all else
 * from the triangle of the planet's mesh that it lies in. Only the map of what has settled lifts it
 * further. Its corners stay on one grid that is fixed to the ground, so nothing swims when the eye
 * moves on.
 *
 * Laying it takes tens of milliseconds, so a page that shows a flight lays the next patch over
 * several pictures, while the last one stays in its place.
 */

import { BufferAttribute, BufferGeometry, Mesh, Sphere, Vector3, type Material } from 'three';
import { ringsOf, triangleAt } from './drawn-ground.ts';
import { LAND, SURF } from './open-sea.ts';
import type { TerrainMeshData } from './terrain-mesh.ts';

/** Cells along each side of a tile. All triangles of a tile go to one program. */
const TILE = 8;

/** Beyond this distance from the middle of the town, the mesh of the planet is all there is. */
const FARTHEST = 900;

/** For so long, one picture may work on the next patch, in milliseconds. */
const LAYS_MS = 3;

/** The place of a patch: its middle, and half its width, in meters. */
export type NearPlace = readonly [x: number, z: number, half: number];

const isSamePlace = (a: NearPlace | null, b: NearPlace | null): boolean =>
  a === b || (a !== null && b !== null && a.every((value, i) => value === b[i]));

/** A patch that is being laid, row by row. */
interface Work {
  place: NearPlace;
  row: number;
  lowest: number;
  highest: number;
  least: Uint8Array;
  most: Uint8Array;
}

export class NearGround {
  readonly mesh: Mesh;
  /** Where the patch lies that is seen, or null while there is none. */
  private laid: NearPlace | null = null;
  private work: Work | null = null;
  /** Everything that the next patch has at its corners, until it is whole. */
  private readonly next;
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
    this.next = Object.values(this.corners).map(({ array }) => array.slice());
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
    this.laid = null;
    this.work = null;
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
   * Lays the patch around a place, and tells where the patch lies that is seen now, or null while
   * there is none. A wider patch has as many corners, so its steps are longer, and they stay about
   * as long in the picture. With `isPatient`, the patch is there at once. Without it, one call works
   * for a few milliseconds, and `isLaying` says whether another one is needed.
   */
  show(x: number, z: number, half: number, isPatient = true): NearPlace | null {
    const place: NearPlace = [x, z, half];
    // What has begun is finished first, or a fast eye would never see the end of any patch.
    if (isPatient && !isSamePlace(this.work?.place ?? null, place)) this.work = null;
    const start = performance.now();
    while (isPatient || performance.now() - start < LAYS_MS) {
      if (!this.work && isSamePlace(this.laid, place)) break;
      this.goOn(this.work ?? this.begin(place));
    }
    this.mesh.visible = this.laid !== null;
    return this.laid;
  }

  /** Whether the next patch is not whole yet. */
  get isLaying(): boolean {
    return this.work !== null;
  }

  private begin(place: NearPlace): Work {
    const kinds = Array.isArray(this.mesh.material) ? this.source!.mesh.kinds : undefined;
    const count = kinds ? this.side * this.side : 0;
    return (this.work = {
      ...{ place, row: 0, lowest: Infinity, highest: -Infinity },
      ...{ least: new Uint8Array(count), most: new Uint8Array(count) },
    });
  }

  /** Lays one row of corners, and shows the patch after the last one. */
  private goOn(work: Work): void {
    const { side, next } = this;
    const { place, row, least, most } = work;
    const [x, z, half] = place;
    const { mesh, rings } = this.source!;
    const from = [
      mesh.positions,
      mesh.normals,
      mesh.ground,
      mesh.cover,
      mesh.sea,
      mesh.holes,
    ] as const;
    const sizes = [3, 3, 4, 4, 1, 1] as const;
    // From 8 bits to 16.
    const scales = [1, 1, 257, 257, 1, 1] as const;
    const step = (2 * half) / (side - 1);
    const kinds = least.length > 0 ? mesh.kinds : undefined;
    const position = next[0]!;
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
        const [source, goal, size, scale] = [from[k]!, next[k]!, sizes[k]!, scales[k]!];
        for (let n = 0; n < size; n += 1)
          goal[at * size + n] =
            (source[a * size + n]! * u + source[b * size + n]! * v + source[c * size + n]! * w) *
            scale;
      }
      position[at * 3] = px;
      position[at * 3 + 2] = pz;
      const y = position[at * 3 + 1]!;
      work.lowest = Math.min(work.lowest, y);
      work.highest = Math.max(work.highest, y);
    }
    work.row += 1;
    if (work.row < side) return;
    this.work = null;
    this.laid = place;
    Object.values(this.corners).forEach((attribute, k) => {
      (attribute.array as Float32Array).set(next[k]! as Float32Array);
      attribute.needsUpdate = true;
    });
    if (kinds) this.sort(least, most);
    const ball = this.mesh.geometry.boundingSphere!;
    ball.center.set(x, (work.lowest + work.highest) / 2, z);
    ball.radius = half * 1.5 + (work.highest - work.lowest) / 2 + 8;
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

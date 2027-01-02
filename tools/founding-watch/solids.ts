/**
 * What a thing fills, measured on its own mesh.
 *
 * `bulk.ts` knows only the highest point over each square meter, and below the belly of a ship
 * people walk. So this keeps, for squares of a quarter of a meter, at which heights something is.
 */

import { objectModel, type ObjectKind } from '../../src/view/objects/catalog.ts';
import type { Placement } from '../../src/view/settlement.ts';
import type { Block } from '../../src/view/routes.ts';

/** Width of a square and height of a layer, in meters. Thirty layers reach 7.5 m up. */
const SQUARE = 0.25;
const LAYERS = 30;
/** Between these heights, something stops a body: what is lower is a sill, in meters. */
const BODY = [0.45, 1.6] as const;

/** A bit for every layer between two heights. */
function layersBetween(low: number, high: number): number {
  let bits = 0;
  for (let i = Math.max(0, Math.floor(low / SQUARE)); i < LAYERS && i * SQUARE < high; i += 1)
    bits |= 1 << i;
  return bits;
}

export class Solid {
  private readonly left: number;
  private readonly back: number;
  private readonly columns: number;
  private readonly rows: number;
  private readonly filled: Int32Array;
  /** Squares that nobody reaches from outside at the height of a body. */
  private readonly enclosed: Uint8Array;
  /** Nothing of it is farther from its middle, in meters. */
  readonly reach: number;

  /** @param corners Three numbers for each corner, and three corners for each triangle of `index`. */
  constructor(corners: ArrayLike<number>, index: ArrayLike<number>) {
    let [minX, maxX, minZ, maxZ] = [Infinity, -Infinity, Infinity, -Infinity];
    for (let i = 0; i < corners.length; i += 3) {
      minX = Math.min(minX, corners[i]!);
      maxX = Math.max(maxX, corners[i]!);
      minZ = Math.min(minZ, corners[i + 2]!);
      maxZ = Math.max(maxZ, corners[i + 2]!);
    }
    this.reach = Math.hypot(
      Math.max(Math.abs(minX), Math.abs(maxX)),
      Math.max(Math.abs(minZ), Math.abs(maxZ)),
    );
    // One free square all around, so that the outside is one place.
    this.left = Math.floor(minX / SQUARE) - 1;
    this.back = Math.floor(minZ / SQUARE) - 1;
    this.columns = Math.floor(maxX / SQUARE) + 2 - this.left;
    this.rows = Math.floor(maxZ / SQUARE) + 2 - this.back;
    this.filled = new Int32Array(this.columns * this.rows);
    for (let i = 0; i < index.length; i += 3) this.fill(corners, index, i);
    this.enclosed = this.findEnclosed();
  }

  /** Marks where a triangle is, at places closer together than half a square. */
  private fill(corners: ArrayLike<number>, index: ArrayLike<number>, i: number): void {
    const [a, b, c] = [3 * index[i]!, 3 * index[i + 1]!, 3 * index[i + 2]!];
    const [ax, ay, az] = [corners[a]!, corners[a + 1]!, corners[a + 2]!];
    const [ux, uy, uz] = [corners[b]! - ax, corners[b + 1]! - ay, corners[b + 2]! - az];
    const [vx, vy, vz] = [corners[c]! - ax, corners[c + 1]! - ay, corners[c + 2]! - az];
    const long = Math.max(Math.hypot(ux, uy, uz), Math.hypot(vx, vy, vz));
    const far = Math.max(long, Math.hypot(ux - vx, uy - vy, uz - vz));
    const steps = Math.max(1, Math.ceil(far / (SQUARE / 2)));
    for (let s = 0; s <= steps; s += 1)
      for (let t = 0; t <= steps - s; t += 1) {
        const [u, v] = [s / steps, t / steps];
        const y = ay + uy * u + vy * v;
        if (y < 0 || y >= LAYERS * SQUARE) continue;
        const square = this.squareAt(ax + ux * u + vx * v, az + uz * u + vz * v);
        this.filled[square]! |= 1 << Math.floor(y / SQUARE);
      }
  }

  private squareAt(x: number, z: number): number {
    const [column, row] = [Math.floor(x / SQUARE) - this.left, Math.floor(z / SQUARE) - this.back];
    if (column < 0 || row < 0 || column >= this.columns || row >= this.rows) return -1;
    return row * this.columns + column;
  }

  private findEnclosed(): Uint8Array {
    const body = layersBetween(...BODY);
    const enclosed = new Uint8Array(this.filled.length).fill(1);
    const open = [0];
    enclosed[0] = 0;
    for (let next = open.pop(); next !== undefined; next = open.pop()) {
      const column = next % this.columns;
      for (const [to, isThere] of [
        [next - 1, column > 0],
        [next + 1, column < this.columns - 1],
        [next - this.columns, next >= this.columns],
        [next + this.columns, next < this.filled.length - this.columns],
      ] as const) {
        if (!isThere || enclosed[to] === 0 || (this.filled[to]! & body) !== 0) continue;
        enclosed[to] = 0;
        open.push(to);
      }
    }
    return enclosed;
  }

  /** Whether anything of it is at a place in its own space between two heights. */
  isBetween(x: number, z: number, low: number, high: number): boolean {
    const square = this.squareAt(x, z);
    return square >= 0 && (this.filled[square]! & layersBetween(low, high)) !== 0;
  }

  /** Whether a body whose feet are at a height is in a wall there, or behind all of them. */
  stops(x: number, z: number, feet: number): boolean {
    const square = this.squareAt(x, z);
    if (square < 0) return false;
    if ((this.filled[square]! & layersBetween(feet + BODY[0], feet + BODY[1])) !== 0) return true;
    return Math.abs(feet) < 1 && this.enclosed[square] === 1;
  }
}

const solids = new Map<string, Solid | null>();

/** What a thing fills, or null as long as its mesh is not there. */
export function solidOf(kind: ObjectKind, variant: number): Solid | null {
  const name = `${kind} ${variant}`;
  const known = solids.get(name);
  if (known) return known;
  const [level] = objectModel(kind, variant).levels;
  level?.request();
  if (!level?.mesh) return null;
  const { geometry } = level.mesh;
  const at = geometry.getAttribute('position');
  // Corners may be packed, and only the attribute knows how.
  const corners = new Float32Array(3 * at.count);
  for (let i = 0; i < at.count; i += 1) corners.set([at.getX(i), at.getY(i), at.getZ(i)], 3 * i);
  const solid = new Solid(corners, geometry.getIndex()!.array);
  solids.set(name, solid);
  return solid;
}

/** A place of the town in the space of a thing, without its height. */
export function within(
  { x, z, heading, scale = 1 }: Pick<Block, 'x' | 'z' | 'heading'> & Partial<Placement>,
  atX: number,
  atZ: number,
): [right: number, ahead: number] {
  const [sin, cos] = [Math.sin(heading), Math.cos(heading)];
  const [dx, dz] = [atX - x, atZ - z];
  return [(cos * dx - sin * dz) / scale, (sin * dx + cos * dz) / scale];
}

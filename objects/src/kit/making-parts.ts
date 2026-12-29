import { Matrix4, type Mesh, Vector3 } from 'three';
import type { StageSpan } from './shapes';

/** Corners closer than this are one place, in meters. */
const WELD_METERS = 0.0001;
const WELD_CELL = 0.001;

/** Triangles that hang together: a pipe, a bolt, a whole printed wall. */
export interface Part {
  /** Number within the object. */
  id: number;
  mesh: Mesh;
  /** What `stage` in `shapes.ts` said while it was built, or ''. */
  stage: string;
  /** Corners of the mesh that belong to it. */
  corners: number[];
  low: Vector3;
  high: Vector3;
  middle: Vector3;
  areaSquareMeters: number;
  /** Diagonal of its box. */
  sizeMeters: number;
  cornerAt: (index: number, out: Vector3) => Vector3;
  /** Calls back with places on its surface, no more than about `spacing` apart. */
  eachPlace: (spacing: number, use: (x: number, y: number, z: number) => void) => void;
}

/** One mesh and its parts. */
export interface Pieces {
  mesh: Mesh;
  /** Every corner in the space of the object. Corners at one place have the same numbers. */
  places: Float64Array;
  /** Number of the part of each corner within `parts`, or -1 where no triangle uses it. */
  partOf: Int32Array;
  parts: Part[];
}

/** Several parts that come as one. */
export interface Body {
  parts: Part[];
  low: Vector3;
  high: Vector3;
  middle: Vector3;
}

export function bodyOf(parts: Part[]): Body {
  const low = new Vector3(Infinity, Infinity, Infinity);
  const high = new Vector3(-Infinity, -Infinity, -Infinity);
  for (const part of parts) {
    low.min(part.low);
    high.max(part.high);
  }
  return { parts, low, high, middle: low.clone().add(high).multiplyScalar(0.5) };
}

/** Finds what hangs together, by corners that lie at the same place. */
export function findParts(mesh: Mesh, toObject: Matrix4): Pieces {
  const { geometry } = mesh;
  const position = geometry.getAttribute('position');
  const matrix = new Matrix4().multiplyMatrices(toObject, mesh.matrixWorld);
  const places = new Float64Array(position.count * 3);
  const point = new Vector3();
  for (let i = 0; i < position.count; i += 1)
    point
      .fromBufferAttribute(position, i)
      .applyMatrix4(matrix)
      .toArray(places, i * 3);
  const first = weld(places);
  const index = geometry.index;
  const count = index ? index.count : position.count;
  const triangles = new Uint32Array(count);
  for (let i = 0; i < count; i += 1) triangles[i] = index ? index.getX(i) : i;

  const parent = Int32Array.from(first);
  const headOf = (corner: number): number => {
    let head = corner;
    while (parent[head] !== head) head = parent[head]!;
    let at = corner;
    while (at !== head) {
      const next = parent[at]!;
      parent[at] = head;
      at = next;
    }
    return head;
  };
  for (let i = 0; i + 2 < count; i += 3) {
    const head = headOf(triangles[i]!);
    parent[headOf(triangles[i + 1]!)] = head;
    parent[headOf(triangles[i + 2]!)] = headOf(head);
  }
  const numbers = new Map<number, number>();
  const partOf = new Int32Array(position.count).fill(-1);
  const trianglesOf: number[][] = [];
  for (let i = 0; i + 2 < count; i += 3) {
    const head = headOf(triangles[i]!);
    let number = numbers.get(head);
    if (number === undefined) {
      number = trianglesOf.length;
      numbers.set(head, number);
      trianglesOf.push([]);
    }
    trianglesOf[number]!.push(i);
    for (let k = 0; k < 3; k += 1) partOf[triangles[i + k]!] = number;
  }
  const corners = trianglesOf.map((): number[] => []);
  partOf.forEach((number, corner) => number >= 0 && corners[number]!.push(corner));
  const parts = trianglesOf.map((list, i) =>
    partOfMesh(mesh, places, triangles, list, corners[i]!),
  );
  return { mesh, places, partOf, parts };
}

/** Gives corners at one place the same numbers, and returns the first corner at each place. */
function weld(places: Float64Array): Int32Array {
  const cells = new Map<number, number[]>();
  const count = places.length / 3;
  const first = new Int32Array(count);
  const keyOf = (x: number, y: number, z: number): number =>
    (x + 65536) * 131072 * 131072 + (y + 65536) * 131072 + (z + 65536);
  for (let i = 0; i < count; i += 1) {
    const at = i * 3;
    const [x, y, z] = [places[at]!, places[at + 1]!, places[at + 2]!];
    // Two corners a hair apart may lie on two sides of a border between cells, so look at both.
    const lower = [x, y, z].map((value) => Math.floor(value / WELD_CELL - 0.5));
    let found = -1;
    for (let k = 0; k < 8 && found < 0; k += 1) {
      const cell = cells.get(
        keyOf(lower[0]! + (k & 1), lower[1]! + ((k >> 1) & 1), lower[2]! + (k >> 2)),
      );
      for (const other of cell ?? [])
        if (
          Math.abs(places[other * 3]! - x) < WELD_METERS &&
          Math.abs(places[other * 3 + 1]! - y) < WELD_METERS &&
          Math.abs(places[other * 3 + 2]! - z) < WELD_METERS
        ) {
          found = other;
          break;
        }
    }
    if (found >= 0) {
      first[i] = found;
      places.copyWithin(at, found * 3, found * 3 + 3);
      continue;
    }
    first[i] = i;
    const [cx, cy, cz] = [x, y, z].map((value) => Math.floor(value / WELD_CELL)) as [
      number,
      number,
      number,
    ];
    const key = keyOf(cx, cy, cz);
    const cell = cells.get(key);
    if (cell) cell.push(i);
    else cells.set(key, [i]);
  }
  return first;
}

function partOfMesh(
  mesh: Mesh,
  places: Float64Array,
  triangles: Uint32Array,
  own: readonly number[],
  corners: number[],
): Part {
  const low = new Vector3(Infinity, Infinity, Infinity);
  const high = new Vector3(-Infinity, -Infinity, -Infinity);
  const point = new Vector3();
  for (const corner of corners) {
    point.fromArray(places, corner * 3);
    low.min(point);
    high.max(point);
  }
  const [a, b, c] = [new Vector3(), new Vector3(), new Vector3()];
  const read = (triangle: number): void => {
    a.fromArray(places, triangles[triangle]! * 3);
    b.fromArray(places, triangles[triangle + 1]! * 3);
    c.fromArray(places, triangles[triangle + 2]! * 3);
  };
  let area = 0;
  for (const triangle of own) {
    read(triangle);
    area += b.sub(a).cross(c.sub(a)).length() / 2;
  }
  return {
    id: 0,
    mesh,
    stage: stageAt(mesh, corners[0]!),
    corners,
    low,
    high,
    middle: low.clone().add(high).multiplyScalar(0.5),
    areaSquareMeters: area,
    sizeMeters: low.distanceTo(high),
    cornerAt: (index, out) => out.fromArray(places, corners[index]! * 3),
    eachPlace: (spacing, use) => {
      for (const triangle of own) {
        read(triangle);
        const longest = Math.max(a.distanceTo(b), b.distanceTo(c), c.distanceTo(a));
        const steps = Math.min(400, Math.ceil(longest / spacing));
        for (let i = 0; i <= steps; i += 1)
          for (let j = 0; j <= steps - i; j += 1) {
            const [u, v] = [i / steps, j / steps];
            const w = 1 - u - v;
            use(
              a.x * w + b.x * u + c.x * v,
              a.y * w + b.y * u + c.y * v,
              a.z * w + b.z * u + c.z * v,
            );
          }
      }
    },
  };
}

function stageAt(mesh: Mesh, corner: number): string {
  const spans = (mesh.userData.stages ?? []) as readonly StageSpan[];
  return spans.find(({ end }) => corner < end)?.stage ?? '';
}

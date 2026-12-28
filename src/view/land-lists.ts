/**
 * Fewer triangles over the same corners, for the ground far from the eye.
 *
 * The mesh of the planet has triangles 0.6 degrees wide, seen from the town, and they lie flat. From some
 * hundred meters on, most of them are thinner than a pixel, and a card works out each one for every block of
 * four pixels that it touches. So there are lists that leave out corners. No corner moves, and whoever
 * asks for a height still asks the finest list.
 *
 * Each list is made for eyes that keep some distance from every place, and no corner that it leaves out lies
 * farther from its triangles than such an eye can see. One picture draws one list, all around the planet.
 *
 * The corners are a lattice of rings and segments. Squares of it are cut in half from corner to corner, and
 * the halves again, as often as the land needs it. Two triangles that share a long side are always cut
 * together, so no corner ever lies on the side of a neighbor, and no gap can open.
 */

import { LAND } from './open-sea.ts';
import type { TerrainMeshData, TerrainPatch } from './terrain-mesh.ts';

/** How far a corner that is left out may lie from the triangles, in radians: half a pixel of a usual window. */
export const UNSEEN = 0.0004;
/** Widest square, in rings and segments. */
const WIDEST = 16;
/** Closer to the middle of the town than this, rings are two meters apart and segments are narrower. */
const EVEN_FROM = 180;
/** There, corners are left out until they are about so far apart, in meters. */
const APART = 1.9;
/** Around the planet, so many parts of a list can be left out of a view on their own. */
const SECTORS = 10;
const BANDS = 12;

const FIXED = 255;

/** Which eyes a list is made for. */
export interface Reach {
  /** The finest triangles go so far from the middle of the town, in meters. */
  fine: number;
  /** Such an eye is nowhere farther from the middle, along the ground and in meters. */
  within: number;
  /** And nowhere closer to any ground beyond the fine part. */
  above: number;
}

/** The ground in fewer triangles. */
export interface LandList extends Reach {
  indices: Uint32Array<ArrayBuffer>;
  patches: TerrainPatch[];
}

/** A triangle of a square: the two ends of its long side, the corner across, and what cuts it. */
interface Half {
  a: number;
  b: number;
  c: number;
  middle: number;
  /** Its own halves, or -1. */
  first: number;
  second: number;
  level: number;
  /** Corners and cells that it covers, as offsets of rings and segments. */
  corners: Int32Array;
  cells: Int32Array;
}

const at = (ring: number, segment: number): number => ring * (WIDEST + 1) + segment;

/** All triangles that a square of the lattice can be cut into, coarse ones first. */
function halvesOf(size: number): Half[] {
  const halves: Half[] = [];
  type Spot = readonly [number, number];
  const add = (a: Spot, b: Spot, c: Spot, level: number): number => {
    const own = halves.length;
    const inside = (ring: number, segment: number): boolean => {
      const side = ([r0, s0]: Spot, [r1, s1]: Spot): number =>
        (r1 - r0) * (segment - s0) - (s1 - s0) * (ring - r0);
      const sides = [side(a, b), side(b, c), side(c, a)];
      return sides.every((one) => one >= 0) || sides.every((one) => one <= 0);
    };
    const corners: number[] = [];
    const cells: number[] = [];
    for (let ring = 0; ring <= size; ring += 1)
      for (let segment = 0; segment <= size; segment += 1) {
        if (inside(ring, segment)) corners.push(ring, segment);
        // A cell counts if the triangle covers half of it.
        const covered = [
          [0.25, 0.5],
          [0.75, 0.5],
          [0.5, 0.25],
          [0.5, 0.75],
        ].some(([r, s]) => inside(ring + r!, segment + s!));
        if (ring < size && segment < size && covered) cells.push(ring, segment);
      }
    const middle: Spot = [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2];
    const isWhole = middle.every(Number.isInteger);
    halves.push({
      a: at(...a),
      b: at(...b),
      c: at(...c),
      middle: isWhole ? at(...middle) : -1,
      first: -1,
      second: -1,
      level,
      corners: Int32Array.from(corners),
      cells: Int32Array.from(cells),
    });
    if (isWhole) {
      halves[own]!.first = add(c, a, middle, level + 1);
      halves[own]!.second = add(b, c, middle, level + 1);
    }
    return own;
  };
  add([0, 0], [size, size], [size, 0], 0);
  add([size, size], [0, 0], [0, size], 0);
  return halves;
}

/** Makes one list for each of the reaches. The mesh is final: cut in the surf, and sorted by water. */
export function landListsOf(
  mesh: TerrainMeshData,
  rings: number,
  groundPatches: number,
  reaches: readonly Reach[],
): LandList[] {
  const { positions, segments, indices, kinds } = mesh;
  const lattice = 1 + rings * segments;
  const corner = (ring: number, segment: number): number => 1 + ring * segments + (segment % segments);
  const radii = Float64Array.from({ length: rings }, (_, ring) => {
    const i = corner(ring, 0) * 3;
    return Math.hypot(positions[i]!, positions[i + 2]!);
  });

  // Which cells still are what they were in the lattice, and what the sea does to them.
  const cells = new Uint8Array((rings - 1) * segments).fill(FIXED);
  const seen = new Uint8Array(cells.length);
  const kindOf = (a: number, b: number, c: number): number => {
    if (!kinds) return LAND;
    const [ka, kb, kc] = [kinds[a]!, kinds[b]!, kinds[c]!];
    if (Math.min(ka, kb, kc) >= 2) return Math.min(ka, kb, kc);
    return ka === kb && kb === kc ? ka : 1;
  };
  /** The cell that a triangle is half of, or -1. */
  const cellOf = (a: number, b: number, c: number): number => {
    if (a >= lattice || b >= lattice || c >= lattice || a === 0 || b === 0 || c === 0) return -1;
    const [ra, rb, rc] = [a, b, c].map((one) => Math.floor((one - 1) / segments)) as [number, number, number];
    const ring = Math.min(ra, rb, rc);
    if (Math.max(ra, rb, rc) !== ring + 1) return -1;
    const [sa, sb, sc] = [a, b, c].map((one) => (one - 1) % segments) as [number, number, number];
    const low = Math.min(sa, sb, sc);
    const segment = Math.max(sa, sb, sc) - low > 1 ? segments - 1 : low;
    return ring * segments + segment;
  };
  const ground = mesh.patches.slice(0, groundPatches);
  const end = ground.reduce((most, { start, count }) => Math.max(most, start + count), 0);
  const cellAt = new Int32Array(end / 3);
  for (let i = 0; i < end; i += 3) {
    const [a, b, c] = [indices[i]!, indices[i + 1]!, indices[i + 2]!];
    const cell = cellOf(a, b, c);
    cellAt[i / 3] = cell;
    if (cell < 0) continue;
    const kind = kindOf(a, b, c);
    // Only dry land for now.
    seen[cell]! += kind === LAND ? 1 : 100;
  }
  for (let cell = 0; cell < cells.length; cell += 1) if (seen[cell] === 2) cells[cell] = LAND;

  // Beyond this ring, the lattice is cut into squares.
  let size = WIDEST;
  while (segments % size !== 0) size /= 2;
  let from = radii.findIndex((radius) => radius >= EVEN_FROM);
  from += from % 2;
  const rows = Math.floor((rings - 1 - from) / size);
  const columns = segments / size;
  const halves = halvesOf(size);
  /** The first half begins the list, and the other one its second part. */
  const other = halves.findLastIndex(({ level }) => level === 0);
  const errors = new Float32Array(rows * columns * halves.length);

  // How far the fourth corner of each cell lies from the triangle of the other three.
  const bends = new Float32Array(cells.length);
  const off = (a: number, b: number, c: number, d: number): number => {
    const [ai, bi, ci, di] = [a * 3, b * 3, c * 3, d * 3];
    const [x, y, z] = [positions[ai]!, positions[ai + 1]!, positions[ai + 2]!];
    const [ux, uy, uz] = [positions[bi]! - x, positions[bi + 1]! - y, positions[bi + 2]! - z];
    const [vx, vy, vz] = [positions[ci]! - x, positions[ci + 1]! - y, positions[ci + 2]! - z];
    const nx = uy * vz - uz * vy;
    const ny = uz * vx - ux * vz;
    const nz = ux * vy - uy * vx;
    const [wx, wy, wz] = [positions[di]! - x, positions[di + 1]! - y, positions[di + 2]! - z];
    return Math.abs(nx * wx + ny * wy + nz * wz) / Math.sqrt(nx * nx + ny * ny + nz * nz);
  };
  for (let ring = from; ring < rings - 1; ring += 1)
    for (let segment = 0; segment < segments; segment += 1)
      bends[ring * segments + segment] =
        off(corner(ring, segment), corner(ring, segment + 1), corner(ring + 1, segment), corner(ring + 1, segment + 1)) / 2;

  const own = new Int32Array((WIDEST + 1) ** 2);
  const takeSquare = (row: number, column: number): void => {
    for (let ring = 0; ring <= size; ring += 1)
      for (let segment = 0; segment <= size; segment += 1)
        own[at(ring, segment)] = corner(from + row * size + ring, column * size + segment);
  };
  for (let row = 0; row < rows; row += 1)
    for (let column = 0; column < columns; column += 1) {
      takeSquare(row, column);
      for (const [h, half] of halves.entries()) {
        let most = 0;
        for (let k = 0; k < half.cells.length; k += 2) {
          const cell =
            (from + row * size + half.cells[k]!) * segments + column * size + half.cells[k + 1]!;
          if (cells[cell] === FIXED) most = Infinity;
          else if (bends[cell]! > most) most = bends[cell]!;
          if (most === Infinity) break;
        }
        if (half.middle >= 0 && most < Infinity) {
          const [ai, bi, ci] = [own[half.a]! * 3, own[half.b]! * 3, own[half.c]! * 3];
          const [x, y, z] = [positions[ai]!, positions[ai + 1]!, positions[ai + 2]!];
          const [ux, uy, uz] = [positions[bi]! - x, positions[bi + 1]! - y, positions[bi + 2]! - z];
          const [vx, vy, vz] = [positions[ci]! - x, positions[ci + 1]! - y, positions[ci + 2]! - z];
          let nx = uy * vz - uz * vy;
          let ny = uz * vx - ux * vz;
          let nz = ux * vy - uy * vx;
          const length = Math.sqrt(nx * nx + ny * ny + nz * nz);
          nx /= length;
          ny /= length;
          nz /= length;
          const base = nx * x + ny * y + nz * z;
          for (let k = 0; k < half.corners.length; k += 2) {
            const i = own[at(half.corners[k]!, half.corners[k + 1]!)]! * 3;
            const far = Math.abs(nx * positions[i]! + ny * positions[i + 1]! + nz * positions[i + 2]! - base);
            if (far > most) most = far;
          }
        }
        errors[(row * columns + column) * halves.length + h] = most;
      }
    }

  const levels = Math.max(...halves.map(({ level }) => level));
  const byLevel = Array.from({ length: levels + 1 }, (_, level) =>
    halves.flatMap((half, h) => (half.level === level && half.middle >= 0 ? [h] : [])),
  );

  return reaches.map((reach) => {
    /** How far a corner may lie from the triangles at a distance from the town. */
    const allowed = (radius: number): number =>
      radius < reach.fine ? 0 : UNSEEN * Math.max(radius - reach.within, reach.above);
    const cut = new Uint8Array(1 + rings * segments);
    for (let level = levels - 1; level >= 0; level -= 1)
      for (let row = 0; row < rows; row += 1) {
        const most = allowed(radii[from + row * size]!);
        for (let column = 0; column < columns; column += 1) {
          const first = (row * columns + column) * halves.length;
          const cornerAt = (spot: number): number =>
            corner(from + row * size + Math.floor(spot / (WIDEST + 1)), column * size + (spot % (WIDEST + 1)));
          for (const h of byLevel[level]!) {
            const half = halves[h]!;
            const middle = cornerAt(half.middle);
            if (cut[middle]) continue;
            const [one, two] = [halves[half.first]!, halves[half.second]!];
            if (
              !(errors[first + h]! < most) ||
              (one.middle >= 0 && cut[cornerAt(one.middle)]) ||
              (two.middle >= 0 && cut[cornerAt(two.middle)])
            )
              cut[middle] = 1;
          }
        }
      }
    // The triangles, by ring and segment.
    const lists: number[][] = Array.from({ length: BANDS * SECTORS * 4 }, () => []);
    const bandOf = (ring: number): number => Math.min(Math.floor((ring * BANDS) / rings), BANDS - 1);
    const put = (a: number, b: number, c: number, ring: number, segment: number, kind: number): void => {
      const sector = Math.floor((segment * SECTORS) / segments);
      lists[(bandOf(ring) * SECTORS + sector) * 4 + kind]!.push(a, b, c);
    };
    /** Cells that are drawn as they were. */
    const whole = new Uint8Array(cells.length);
    for (let row = 0; row < rows; row += 1)
      for (let column = 0; column < columns; column += 1) {
        takeSquare(row, column);
        const [ring0, segment0] = [from + row * size, column * size];
        const go = (h: number): void => {
          const half = halves[h]!;
          if (half.middle < 0) {
            whole[(ring0 + half.cells[0]!) * segments + segment0 + half.cells[1]!]! += 1;
            return;
          }
          if (cut[own[half.middle]!]) {
            go(half.first);
            go(half.second);
            return;
          }
          put(own[half.a]!, own[half.b]!, own[half.c]!, ring0 + half.cells[0]!, segment0 + half.cells[1]!, LAND);
        };
        go(0);
        go(other);
        // A cell of which only one half is left has the diagonal of the squares.
        const last = (h: number): void => {
          const half = halves[h]!;
          if (half.middle >= 0) {
            if (cut[own[half.middle]!]) {
              last(half.first);
              last(half.second);
            }
            return;
          }
          const [ring, segment] = [ring0 + half.cells[0]!, segment0 + half.cells[1]!];
          if (whole[ring * segments + segment] === 1)
            put(own[half.a]!, own[half.b]!, own[half.c]!, ring, segment, LAND);
        };
        last(0);
        last(other);
      }
    // Everything else stays: cells with both halves, what the surf has cut, and both ends of the lattice.
    const middleRings = from;
    const keeps = leaveOutNarrow(cells, radii, segments, middleRings, put);
    for (let i = 0; i < end; i += 3) {
      const cell = cellAt[i / 3]!;
      const [a, b, c] = [indices[i]!, indices[i + 1]!, indices[i + 2]!];
      if (cell < 0 || cells[cell] === FIXED) {
        if (keeps.dropsFan && (a === 0 || b === 0 || c === 0)) continue;
      } else {
        const ring = Math.floor(cell / segments);
        if (ring < middleRings) {
          if (keeps.left[cell]) continue;
        } else if (ring < from + rows * size && whole[cell] !== 2) continue;
      }
      const outer = Math.max(a, b, c);
      const lowest = Math.max(Math.min(a, b, c), 1);
      const spot = cell >= 0 ? cell : Math.min(lowest < lattice ? lowest - 1 : outer - 1, (rings - 1) * segments - 1);
      let ring = Math.floor(spot / segments);
      let segment = spot % segments;
      if (cell < 0 && lowest >= lattice) {
        // Made in the surf. Its place tells where it belongs.
        const radius = Math.hypot(positions[a * 3]!, positions[a * 3 + 2]!);
        ring = Math.max(radii.findIndex((one) => one > radius) - 1, 0);
        segment = Math.floor(((Math.atan2(positions[a * 3 + 2]!, positions[a * 3]!) / (Math.PI * 2) + 1) % 1) * segments);
      }
      put(a, b, c, ring, segment, kindOf(a, b, c));
    }
    return { ...reach, ...packed(lists, positions, kinds !== undefined) };
  });
}

/** Around the middle of the town, segments are narrower than rings, down to centimeters. Joins them there. */
function leaveOutNarrow(
  cells: Uint8Array,
  radii: Float64Array,
  segments: number,
  end: number,
  put: (a: number, b: number, c: number, ring: number, segment: number, kind: number) => void,
): { left: Uint8Array; dropsFan: boolean } {
  const left = new Uint8Array(end * segments);
  const stepOf = (ring: number): number => {
    let step = 1;
    while (
      step < WIDEST &&
      segments % (step * 2) === 0 &&
      (radii[ring]! * 2 * step * 2 * Math.PI) / segments <= APART
    )
      step *= 2;
    return step;
  };
  const isUsed = (ring: number, segment: number): boolean => {
    const step = stepOf(ring);
    const [j, before] = [segment % segments, (segment + segments - 1) % segments];
    // Every other ring is turned by half a step.
    if ((j + (ring % 2) * (step >> 1)) % step === 0) return true;
    const isFixed = (r: number, s: number): boolean => r >= 0 && r < end && cells[r * segments + s] === FIXED;
    return isFixed(ring, j) || isFixed(ring, before) || isFixed(ring - 1, j) || isFixed(ring - 1, before);
  };
  const angle = (ring: number, segment: number): number => segment + (ring % 2) * 0.5;
  const corner = (ring: number, segment: number): number => 1 + ring * segments + (segment % segments);
  for (let ring = 0; ring < end; ring += 1) {
    const isPlain = stepOf(ring) === 1 && stepOf(ring + 1) === 1;
    if (isPlain) continue;
    const usedIn = (r: number): number[] =>
      Array.from({ length: segments }, (_, j) => j).filter((j) => isUsed(r, j));
    const [inner, outer] = [usedIn(ring), usedIn(ring + 1)];
    if (cells.subarray(ring * segments, (ring + 1) * segments).includes(FIXED)) {
      // The sea comes this close to the middle. The strip stays as it is, and both of its sides with it.
      continue;
    }
    left.fill(1, ring * segments, (ring + 1) * segments);
    // Both rings are walked at once, and the shorter way across closes each triangle.
    let [i, o] = [0, 0];
    const inAt = (k: number): number => inner[k % inner.length]! + Math.floor(k / inner.length) * segments;
    const outAt = (k: number): number => outer[k % outer.length]! + Math.floor(k / outer.length) * segments;
    while (i < inner.length || o < outer.length) {
      const nextIn = i < inner.length ? angle(ring, inAt(i + 1)) - angle(ring + 1, outAt(o)) : Infinity;
      const nextOut = o < outer.length ? angle(ring + 1, outAt(o + 1)) - angle(ring, inAt(i)) : Infinity;
      const [a, c] = [corner(ring, inAt(i)), corner(ring + 1, outAt(o))];
      const segment = inAt(i) % segments;
      if (Math.abs(nextIn) <= Math.abs(nextOut)) {
        put(a, corner(ring, inAt(i + 1)), c, ring, segment, LAND);
        i += 1;
      } else {
        put(a, corner(ring + 1, outAt(o + 1)), c, ring, segment, LAND);
        o += 1;
      }
    }
  }
  const dropsFan = left[0] === 1;
  if (dropsFan) {
    const first = Array.from({ length: segments }, (_, j) => j).filter((j) => isUsed(0, j));
    for (const [k, j] of first.entries()) put(0, corner(0, first[(k + 1) % first.length]!), corner(0, j), 0, j, LAND);
  }
  return { left, dropsFan };
}

/** Lays the parts of a list one after another. */
function packed(
  lists: readonly number[][],
  positions: Float32Array,
  hasSea: boolean,
): Pick<LandList, 'indices' | 'patches'> {
  const indices = new Uint32Array(lists.reduce((sum, { length }) => sum + length, 0));
  const patches: TerrainPatch[] = [];
  let to = 0;
  for (let k = 0; k < lists.length; k += 4) {
    const start = to;
    const four = lists.slice(k, k + 4);
    for (const list of four) {
      indices.set(list, to);
      to += list.length;
    }
    if (to === start) continue;
    const count = to - start;
    const kindCounts = four.map(({ length }) => length) as [number, number, number, number];
    patches.push({
      start,
      count,
      ...ballAround(positions, indices, start, to),
      ...(hasSea && { kinds: kindCounts }),
    });
  }
  return { indices, patches };
}

function ballAround(positions: Float32Array, indices: Uint32Array, start: number, end: number): Pick<TerrainPatch, 'center' | 'radius'> {
  const [low, high] = [[Infinity, Infinity, Infinity], [-Infinity, -Infinity, -Infinity]];
  for (let i = start; i < end; i += 1)
    for (let axis = 0; axis < 3; axis += 1) {
      const value = positions[indices[i]! * 3 + axis]!;
      low[axis] = Math.min(low[axis]!, value);
      high[axis] = Math.max(high[axis]!, value);
    }
  const center = low.map((value, axis) => (value + high[axis]!) / 2) as [number, number, number];
  let radius = 0;
  for (let i = start; i < end; i += 1) {
    const k = indices[i]! * 3;
    radius = Math.max(radius, Math.hypot(positions[k]! - center[0], positions[k + 1]! - center[1], positions[k + 2]! - center[2]));
  }
  return { center, radius };
}

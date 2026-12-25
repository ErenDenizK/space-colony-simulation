/**
 * Where a thing touches the ground: every leg, peg, bag, and wall, measured from its mesh.
 *
 * `foot.ts` knows the walls that stop the wind. The ground also has to know the small feet below
 * them, because each presses its own dent and catches its own little drift. One image for each model
 * holds how far a place is from the nearest of them, so the shader that shapes the ground can follow
 * any outline, and a new design needs nothing but its mesh.
 */

import {
  DataArrayTexture,
  DataUtils,
  HalfFloatType,
  LinearFilter,
  RGBAFormat,
  type BufferGeometry,
} from 'three';
import { clamp, lerp } from '../core/math.ts';
import type { ObjectModel } from './objects/model.ts';
import type { Indoors } from './sills.ts';

/** What touches the ground below one model, in its own space, in meters. */
export interface Contact {
  /** Middle of the image, and half its width and depth. */
  middle: readonly [x: number, z: number];
  half: readonly [x: number, z: number];
  /** For each texel, the distance to the nearest thing that touches, below 0 under it. */
  away: Float32Array;
  /** Half the width of that thing. Between two things, it changes evenly from one to the other. */
  wide: Float32Array;
  /** The same for whatever comes so close to the ground that blown sand closes the gap. */
  awayLow: Float32Array;
  wideLow: Float32Array;
  /**
   * The distance to what its walls enclose at the height of its floor, below 0 inside. A round hull
   * leans out over the ground, and what lies below its belly is still outside.
   */
  awayInside: Float32Array;
}

/** What stands on the ground, and how that ground is used. */
export interface Touching {
  x: number;
  z: number;
  heading: number;
  scale: number;
  contact: Contact;
  /** How far its drifts have grown, from 0 to 1. */
  grown: number;
  /** How often somebody walks around it, against the ways of one house to the square. */
  visited: number;
  /** How high the ground may come inside its walls, or null if it has no floor of its own. */
  indoors: Indoors | null;
}

/** Texels along each side of an image. */
export const CONTACT_SIZE = 128;
/** The image reaches this far around whatever touches, in meters. */
export const CONTACT_REACH = 2.6;
/** What ends lower than this stands on the ground, in meters. */
const TOUCHES = 0.07;
/**
 * What the wind lays against a wall also closes a gap below it, and it lies before the edge of a
 * low floor and not on it. So a floor counts as a wall up to this height.
 */
const CLOSES = 0.45;
/** Finest cells in which the outline is found, in meters, and how many there may be along a side. */
const CELL = 0.05;
const MOST_CELLS = 256;
/** Meshes that are off by more than this say too little about a foot, in meters. */
const EXACT = 0.06;
/** Whatever is wider than this gathers no more ground, in meters from its middle to its side. */
const WIDEST = 1.2;

const known = new WeakMap<BufferGeometry, Contact | null>();

/** The coarsest mesh of a model that is exact enough, or the best one that has arrived. */
function meshFor({ levels }: ObjectModel): BufferGeometry | undefined {
  const there = levels.filter(({ mesh }) => mesh);
  const level = there.findLast(({ error }) => error <= EXACT) ?? there[0];
  return level?.mesh?.geometry;
}

/**
 * Returns what touches the ground, null if nothing does, or undefined as long as no mesh has
 * arrived. The answer gets better once a finer mesh is there.
 */
export function contactOf(model: ObjectModel): Contact | null | undefined {
  const geometry = meshFor(model);
  if (!geometry) return undefined;
  let contact = known.get(geometry);
  if (contact === undefined) {
    contact = measure(geometry, Math.max((model.door?.at[1] ?? 0) + 0.1, CLOSES));
    known.set(geometry, contact);
  }
  return contact;
}

/** Whether a finer mesh would say nothing more about what touches the ground. */
export const isExact = ({ levels }: ObjectModel): boolean =>
  levels.some(({ error, mesh }) => mesh && error <= EXACT) || levels[0]?.mesh != null;

/** Calls back for all points of the mesh below a height, no farther apart than `step`. */
function eachBelow(
  most: number,
  geometry: BufferGeometry,
  step: number,
  found: (x: number, y: number, z: number) => void,
): void {
  const at = geometry.getAttribute('position').array;
  const index = geometry.getIndex()!.array;
  for (let i = 0; i < index.length; i += 3) {
    let [a, b, c] = [index[i]! * 3, index[i + 1]! * 3, index[i + 2]! * 3];
    // From the lowest corner to the highest one.
    if (at[a + 1]! > at[b + 1]!) [a, b] = [b, a];
    if (at[b + 1]! > at[c + 1]!) [b, c] = [c, b];
    if (at[a + 1]! > at[b + 1]!) [a, b] = [b, a];
    const [low, high] = [at[a + 1]!, at[c + 1]!];
    if (low > most) continue;
    /** Place on an edge at a height, or its end below it. */
    const on = (p: number, q: number, share: number): [number, number] => [
      at[p]! + (at[q]! - at[p]!) * share,
      at[p + 2]! + (at[q + 2]! - at[p + 2]!) * share,
    ];
    // Levels through the triangle are lines from its long edge to one of the short ones.
    const top = Math.min(high, most);
    const longest = Math.max(
      Math.hypot(at[a]! - at[c]!, at[a + 1]! - at[c + 1]!, at[a + 2]! - at[c + 2]!),
      Math.hypot(at[a]! - at[b]!, at[a + 1]! - at[b + 1]!, at[a + 2]! - at[b + 2]!),
      Math.hypot(at[b]! - at[c]!, at[b + 1]! - at[c + 1]!, at[b + 2]! - at[c + 2]!),
    );
    const isFlat = high - low < 1e-6;
    const rows = Math.max(
      1,
      Math.ceil((longest * (isFlat ? 1 : (top - low) / (high - low))) / step),
    );
    for (let row = 0; row <= rows; row += 1) {
      // A rounded sum above the highest corner would divide by 0 below, and never come to an end.
      const level = isFlat ? row / rows : Math.min(low + ((top - low) * row) / rows, top);
      const middle = isFlat ? 0.5 : at[b + 1]!;
      const [from, to] = isFlat ? [0, 1] : [low, high];
      const start = on(a, c, (level - from) / (to - from));
      const end =
        level <= middle
          ? on(a, b, middle > from ? (level - from) / (middle - from) : 1)
          : on(b, c, to > middle ? (level - middle) / (to - middle) : 1);
      const steps = Math.max(1, Math.ceil(Math.hypot(end[0] - start[0], end[1] - start[1]) / step));
      for (let k = 0; k <= steps; k += 1)
        found(
          start[0] + ((end[0] - start[0]) * k) / steps,
          isFlat ? low : level,
          start[1] + ((end[1] - start[1]) * k) / steps,
        );
    }
  }
}

/** `floor` is the height up to which a wall encloses the floor, in meters. */
function measure(geometry: BufferGeometry, floor: number): Contact | null {
  let [left, right, back, front] = [Infinity, -Infinity, Infinity, -Infinity];
  let isStanding = false;
  eachBelow(floor, geometry, 0.5, (x, y, z) => {
    if (y <= TOUCHES) isStanding = true;
    [left, right] = [Math.min(left, x), Math.max(right, x)];
    [back, front] = [Math.min(back, z), Math.max(front, z)];
  });
  if (!isStanding) return null;
  const middle = [(left + right) / 2, (back + front) / 2] as const;
  const half = [(right - left) / 2 + CONTACT_REACH, (front - back) / 2 + CONTACT_REACH] as const;
  const cell = Math.max(CELL, (2 * Math.max(...half)) / MOST_CELLS);
  const nx = Math.ceil((2 * half[0]) / cell);
  const nz = Math.ceil((2 * half[1]) / cell);
  const touches = new Uint8Array(nx * nz);
  const hangs = new Uint8Array(nx * nz);
  const walls = new Uint8Array(nx * nz);
  eachBelow(floor, geometry, 0.7 * cell, (x, y, z) => {
    const i = Math.floor((x - middle[0] + half[0]) / cell);
    const k = Math.floor((z - middle[1] + half[1]) / cell);
    if (i < 0 || k < 0 || i >= nx || k >= nz) return;
    walls[k * nx + i] = 1;
    if (y > CLOSES) return;
    hangs[k * nx + i] = 1;
    if (y <= TOUCHES) touches[k * nx + i] = 1;
  });
  const [away, wide] = distances(touches, nx, nz, cell);
  const [awayLow, wideLow] = distances(hangs, nx, nz, cell);
  const [awayInside] = distances(insideOf(walls, nx, nz), nx, nz, cell);
  return { middle, half, away, wide, awayLow, wideLow, awayInside };
}

/** Marks the walls and all that nobody reaches from the edge without going through one. */
function insideOf(walls: Uint8Array, nx: number, nz: number): Uint8Array {
  const outside = new Uint8Array(walls.length);
  const reached: number[] = [];
  const enter = (i: number, k: number): void => {
    const cell = k * nx + i;
    if (i < 0 || k < 0 || i >= nx || k >= nz || walls[cell] || outside[cell]) return;
    outside[cell] = 1;
    reached.push(cell);
  };
  for (let i = 0; i < nx; i += 1) for (const k of [0, nz - 1]) enter(i, k);
  for (let k = 0; k < nz; k += 1) for (const i of [0, nx - 1]) enter(i, k);
  for (const cell of reached) {
    const [i, k] = [cell % nx, Math.floor(cell / nx)];
    for (const step of [-1, 1]) {
      enter(i + step, k);
      enter(i, k + step);
    }
  }
  return outside.map((is) => 1 - is);
}

/** For each texel, how far the nearest marked cell is, and half the width of what it belongs to. */
function distances(
  touches: Uint8Array,
  nx: number,
  nz: number,
  cell: number,
): [away: Float32Array, wide: Float32Array] {
  const toFoot = nearestOf(touches, nx, nz, 1);
  const toOpen = nearestOf(touches, nx, nz, 0);
  const widths = widthsOf(touches, nx, nz);

  const away = new Float32Array(CONTACT_SIZE * CONTACT_SIZE);
  const wide = new Float32Array(CONTACT_SIZE * CONTACT_SIZE);
  const meters = (from: number, to: number): number =>
    to < 0
      ? 9
      : cell * Math.hypot((from % nx) - (to % nx), Math.floor(from / nx) - Math.floor(to / nx));
  for (let v = 0; v < CONTACT_SIZE; v += 1)
    for (let u = 0; u < CONTACT_SIZE; u += 1) {
      const i = Math.min(nx - 1, Math.floor(((u + 0.5) / CONTACT_SIZE) * nx));
      const k = Math.min(nz - 1, Math.floor(((v + 0.5) / CONTACT_SIZE) * nz));
      const from = k * nx + i;
      const texel = v * CONTACT_SIZE + u;
      // The edge runs between two cells, half a cell from the middle of each.
      away[texel] = touches[from]
        ? cell / 2 - meters(from, toOpen[from]!)
        : meters(from, toFoot[from]!) - cell / 2;
      wide[texel] = Math.min(cell * (widths[touches[from] ? from : toFoot[from]!] ?? 0), WIDEST);
    }
  // Halfway between a peg and a wall, the nearest thing changes at once, and every drift that asks
  // for its width would break off there. Only right at a thing does its own width count alone.
  const even = blurred(wide);
  const texelMeters = (Math.max(nx, nz) * cell) / CONTACT_SIZE;
  return [
    away,
    wide.map((own, i) => lerp(own, even[i]!, clamp(away[i]! / (4 * texelMeters), 0, 1))),
  ];
}

/** An image without its sharp borders: twice the mean of nine texels in a row, along both sides. */
function blurred(image: Float32Array): Float32Array {
  let now = image;
  for (const next of [1, CONTACT_SIZE, 1, CONTACT_SIZE]) {
    const before = now;
    now = before.map((_, i) => {
      const at = next === 1 ? i % CONTACT_SIZE : Math.floor(i / CONTACT_SIZE);
      let sum = 0;
      for (let k = -4; k <= 4; k += 1)
        sum += before[i + next * (clamp(at + k, 0, CONTACT_SIZE - 1) - at)]!;
      return sum / 9;
    });
  }
  return now;
}

/**
 * For each cell, the number of the nearest one that holds `wanted`, or -1. Sweeps there and back
 * and hands the nearest one on from neighbor to neighbor (Danielsson 1980,
 * https://doi.org/10.1016/0146-664X(80)90054-4), which is off by a small part of a cell at most.
 */
function nearestOf(cells: Uint8Array, nx: number, nz: number, wanted: 0 | 1): Int32Array {
  const nearest = new Int32Array(cells.length).fill(-1);
  const least = new Float64Array(cells.length).fill(Infinity);
  cells.forEach((value, i) => {
    if (value !== wanted) return;
    nearest[i] = i;
    least[i] = 0;
  });
  const ask = (i: number, k: number, di: number, dk: number): void => {
    if (i + di < 0 || i + di >= nx || k + dk < 0 || k + dk >= nz) return;
    const one = nearest[(k + dk) * nx + i + di]!;
    if (one < 0) return;
    const [dx, dz] = [i - (one % nx), k - Math.floor(one / nx)];
    const square = dx * dx + dz * dz;
    const here = k * nx + i;
    if (square < least[here]!) {
      least[here] = square;
      nearest[here] = one;
    }
  };
  for (const way of [1, -1]) {
    for (let row = 0; row < nz; row += 1) {
      const k = way > 0 ? row : nz - 1 - row;
      for (let i = 0; i < nx; i += 1) {
        ask(i, k, 0, -way);
        ask(i, k, -1, -way);
        ask(i, k, 1, -way);
        ask(i, k, -1, 0);
      }
      for (let i = nx - 1; i >= 0; i -= 1) ask(i, k, 1, 0);
    }
  }
  return nearest;
}

/** For each cell that touches, half the width of the whole thing that it belongs to, in cells. */
function widthsOf(touches: Uint8Array, nx: number, nz: number): Float32Array {
  const widths = new Float32Array(touches.length);
  const seen = new Uint8Array(touches.length);
  touches.forEach((is, first) => {
    if (!is || seen[first]) return;
    const cells = [first];
    seen[first] = 1;
    for (const cell of cells) {
      const [i, k] = [cell % nx, Math.floor(cell / nx)];
      for (let dk = -1; dk <= 1; dk += 1)
        for (let di = -1; di <= 1; di += 1) {
          const next = cell + dk * nx + di;
          if (i + di < 0 || i + di >= nx || k + dk < 0 || k + dk >= nz) continue;
          if (!touches[next] || seen[next]) continue;
          seen[next] = 1;
          cells.push(next);
        }
    }
    // As wide as a square of the same area. A long wall counts as wide, because it is heavy.
    const width = Math.sqrt(cells.length) / 2;
    for (const cell of cells) widths[cell] = width;
  });
  return widths;
}

/** The images of all things that touch the ground in a town, one behind the other. */
export class ContactImages {
  texture = imagesOf([]);
  private readonly rows = new Map<Contact, number>();

  /** Returns the number of the first of the two images of each contact. */
  numbers(contacts: readonly Contact[]): number[] {
    const before = this.rows.size;
    for (const contact of contacts)
      if (!this.rows.has(contact)) this.rows.set(contact, this.rows.size);
    if (this.rows.size > before) {
      this.texture.dispose();
      this.texture = imagesOf([...this.rows.keys()]);
    }
    return contacts.map((contact) => 2 * this.rows.get(contact)!);
  }
}

function imagesOf(contacts: readonly Contact[]): DataArrayTexture {
  const area = CONTACT_SIZE * CONTACT_SIZE;
  const depth = Math.max(2 * contacts.length, 1);
  const data = new Uint16Array(depth * area * 4);
  contacts.forEach(({ away, wide, awayLow, wideLow, awayInside }, row) => {
    [away, wide, awayLow, wideLow, awayInside].forEach((values, channel) => {
      // The last one begins the second image.
      for (let i = 0; i < area; i += 1)
        data[((2 * row + (channel >> 2)) * area + i) * 4 + (channel & 3)] = DataUtils.toHalfFloat(
          clamp(values[i]!, -9, 9),
        );
    });
  });
  const texture = new DataArrayTexture(data, CONTACT_SIZE, CONTACT_SIZE, depth);
  texture.format = RGBAFormat;
  texture.type = HalfFloatType;
  texture.minFilter = texture.magFilter = LinearFilter;
  texture.needsUpdate = true;
  texture.name = 'contacts';
  return texture;
}

/**
 * The bed of a sea that the tide leaves. A trial.
 *
 * Our own beds are smooth slopes, and nothing on them would hold water. A real one that a high tide
 * bares is never smooth: the waves of each tide leave low bars along the shore with runnels behind
 * them, and the water that has to get out cuts channels through the bars, which join on their way
 * down. So the bed gets its bars first. Then water runs over it as it would: it fills each hollow up
 * to its brim, overflows, gathers, cuts its bed as wide as its amount asks for, and drains the
 * hollows down to the new brim. What is left stands in them at one level. So no pool has an edge
 * that the ground does not give it.
 *
 * Everything is in meters. Heights count from high water, so one map is good for every level of the
 * sea. Places are along x and z in the frame of the site.
 */

import { clamp, lerp, smoothstep } from '../core/math.ts';
import { Noise } from './noise.ts';

/** Cells of the map along each side. */
export const BED_CELLS = 1024;
/**
 * How the sand lies between high and low water. Under the highest line the waves of each tide pile up
 * a short steep beach. Below it, where the water never stands still for long, fine sand lies nearly
 * flat: between 1 and 2 m on a hundred, once the tide is more than seven times as high as the waves
 * (Masselink and Short 1993, from memory).
 */
const BEACH = { drop: 1.7, over: 26, flat: 0.0155 };
/** The flat reaches no farther out than this. Where the tide is higher, it is steeper. In meters. */
const WIDEST_FLAT = 720;
/** From one bar to the next. On beaches with a high tide they are 50 to 150 m apart (Masselink and others 2006, from memory). */
const BAR_METERS = 92;
/** From high water to the first runnel. */
const FIRST_RUNNEL = 44;
/** Height of a bar above the runnel behind it, where waves of a meter arrive. They are 0.3 to 1 m high. */
const BAR_HEIGHT = 0.8;
/** A channel begins where so much ground drains through one place, in square meters. */
const SPRING = 1300;
/**
 * Width of a channel for the root of the ground that it drains. Rivers grow in width with the root of
 * their water (Leopold and Maddock 1953), and the water here is what the sand lets go. The factor is
 * chosen so that a hectare makes a channel of 2 m.
 */
const CHANNEL_WIDTH = 0.02;
/** Channels in loose sand are far wider than deep. */
const CHANNEL_DEPTH = 0.085;
/**
 * The map tells heights up to here, in meters above high water. The shore draws the marks of the last
 * high water by them, so this lies above the highest mark of any sea (see `sea-marks.ts`). With a
 * lower end, all higher land would count as a beach that a storm has washed. The heights do end,
 * because beside a high cliff the small images of the map would lose the mud at its foot.
 */
export const KNOWN_ABOVE = 5;

export interface SeaBed {
  size: number;
  /** The middle of the map lies out on the flat and not at the town. */
  middle: readonly [x: number, z: number];
  half: number;
  /** Height of the bed above high water, below 0 almost everywhere. */
  heights: Float32Array;
  /**
   * Four numbers for each cell: how deep the water stands there, or below 0 how far the ground
   * reaches above the water in it; how the bed rises along x and along z; and how much of it is mud.
   * From half a meter below high water, where no mud stays, the last one is that height, below 0,
   * up to `KNOWN_ABOVE`.
   */
  values: Float32Array;
  /** How far the sea stands below high water now. See `lower`. */
  ebb: number;
  /**
   * How high the land stands around the flat, as an angle in radians, for each degree from the south
   * toward the east. Water cannot mirror a star that stands behind a mountain.
   */
  skyline: Float32Array;
  /** Whether the sea reaches a cell at this level. Hollows behind a bar hold water of their own. */
  isSea: Uint8Array;
  /** How far it falls altogether. */
  tide: number;
}

export interface BedCauses {
  key: string;
  /** How far the sea falls, in meters. */
  tide: number;
  /** Height of the usual waves in meters. */
  waves: number;
}

/** Four numbers, read between the cells of a square map. */
function between(values: Float32Array, size: number, u: number, v: number): number {
  const i = clamp(Math.floor(u), 0, size - 2);
  const k = clamp(Math.floor(v), 0, size - 2);
  const a = clamp(u - i, 0, 1);
  const b = clamp(v - k, 0, 1);
  const at = k * size + i;
  return lerp(
    lerp(values[at]!, values[at + 1]!, a),
    lerp(values[at + size]!, values[at + size + 1]!, a),
    b,
  );
}

/**
 * Height of the bed above high water at a place, or null beyond the map. A hollow that lies below the
 * sea without being a part of it counts as high as the sea. Its water comes from the map.
 */
export function bedAt(
  { heights, size, half, middle, isSea, ebb }: SeaBed,
  x: number,
  z: number,
): number | null {
  const [u, v] = [(x - middle[0]) / half, (z - middle[1]) / half];
  if (Math.max(Math.abs(u), Math.abs(v)) > 0.985) return null;
  const [i, k] = [(u * 0.5 + 0.5) * size - 0.5, (v * 0.5 + 0.5) * size - 0.5];
  const own = between(heights, size, i, k);
  const least = 0.06 - ebb;
  if (own >= least) return own;
  const isOpen =
    isSea[clamp(Math.round(k), 0, size - 1) * size + clamp(Math.round(i), 0, size - 1)];
  return isOpen ? own : least;
}

/** Mean over a square of 2r + 1 cells, three times, which comes close to a bell. */
function blurred(from: Float32Array, size: number, r: number, times = 3): Float32Array {
  let a: Float32Array = from.slice();
  let b: Float32Array = new Float32Array(from.length);
  const wide = 2 * r + 1;
  for (let round = 0; round < times; round += 1)
    for (const [step, line] of [
      [1, size],
      [size, 1],
    ] as const) {
      for (let k = 0; k < size; k += 1) {
        const first = k * line;
        const read = (i: number): number => a[first + clamp(i, 0, size - 1) * step]!;
        let sum = 0;
        for (let i = -r; i <= r; i += 1) sum += read(i);
        for (let i = 0; i < size; i += 1) {
          b[first + i * step] = sum / wide;
          sum += read(i + r + 1) - read(i - r);
        }
      }
      [a, b] = [b, a];
    }
  return a;
}

/** Distance in cells to the nearest cell that is marked (Felzenszwalb and Huttenlocher 2012). */
function distanceTo(marked: (at: number) => boolean, size: number): Float32Array {
  const far = 1e12;
  const f = new Float64Array(size * size);
  for (let at = 0; at < f.length; at += 1) f[at] = marked(at) ? 0 : far;
  const line = new Float64Array(size);
  const v = new Int32Array(size);
  const z = new Float64Array(size + 1);
  for (const [step, across] of [
    [1, size],
    [size, 1],
  ] as const)
    for (let k = 0; k < size; k += 1) {
      for (let i = 0; i < size; i += 1) line[i] = f[k * across + i * step]!;
      let n = 0;
      v[0] = 0;
      z[0] = -Infinity;
      z[1] = Infinity;
      for (let q = 1; q < size; q += 1) {
        let s: number;
        do {
          const p = v[n]!;
          s = (line[q]! + q * q - (line[p]! + p * p)) / (2 * q - 2 * p);
        } while (s <= z[n]! && --n > -1);
        n += 1;
        v[n] = q;
        z[n] = s;
        z[n + 1] = Infinity;
      }
      n = 0;
      for (let q = 0; q < size; q += 1) {
        while (z[n + 1]! < q) n += 1;
        const p = v[n]!;
        f[k * across + q * step] = (q - p) ** 2 + line[p]!;
      }
    }
  return Float32Array.from(f, Math.sqrt);
}

/** Cells in order of their height, the lowest first. */
class Heap {
  private readonly items: Int32Array;
  private readonly keys: Float32Array;
  size = 0;

  constructor(most: number, keys: Float32Array) {
    this.items = new Int32Array(most);
    this.keys = keys;
  }

  push(item: number): void {
    const { items, keys } = this;
    const key = keys[item]!;
    let at = this.size;
    this.size += 1;
    while (at > 0) {
      const above = (at - 1) >> 1;
      if (keys[items[above]!]! <= key) break;
      items[at] = items[above]!;
      at = above;
    }
    items[at] = item;
  }

  pop(): number {
    const { items, keys } = this;
    const top = items[0]!;
    this.size -= 1;
    const last = items[this.size]!;
    const key = keys[last]!;
    let at = 0;
    for (;;) {
      let next = 2 * at + 1;
      if (next >= this.size) break;
      if (next + 1 < this.size && keys[items[next + 1]!]! < keys[items[next]!]!) next += 1;
      if (keys[items[next]!]! >= key) break;
      items[at] = items[next]!;
      at = next;
    }
    items[at] = last;
    return top;
  }
}

/**
 * Fills every hollow up to its brim (Barnes and others 2014). `rises` is how much each cell stands
 * above the one that it drains to at least. Returns the level, the cells from the lowest up, and
 * where each one drains to.
 */
function filled(
  heights: Float32Array,
  size: number,
  rises: number,
): { level: Float32Array; order: Int32Array; to: Int32Array } {
  const count = size * size;
  const level = heights.slice();
  const seen = new Uint8Array(count);
  const order = new Int32Array(count);
  const to = new Int32Array(count).fill(-1);
  const heap = new Heap(count, level);
  for (let i = 0; i < size; i += 1)
    for (const at of [i, (size - 1) * size + i, i * size, i * size + size - 1])
      if (!seen[at]) {
        seen[at] = 1;
        heap.push(at);
      }
  let next = 0;
  while (heap.size > 0) {
    const at = heap.pop();
    order[next] = at;
    next += 1;
    const [x, k] = [at % size, Math.floor(at / size)];
    for (let dk = -1; dk <= 1; dk += 1)
      for (let dx = -1; dx <= 1; dx += 1) {
        const [i, row] = [x + dx, k + dk];
        if (i < 0 || row < 0 || i >= size || row >= size) continue;
        const other = row * size + i;
        if (seen[other]) continue;
        seen[other] = 1;
        to[other] = at;
        level[other] = Math.max(heights[other]!, level[at]! + rises * Math.hypot(dx, dk));
        heap.push(other);
      }
  }
  return { level, order, to };
}

/** Lets each cell drain to its steepest neighbor instead of the first that was found. */
function steepest(level: Float32Array, to: Int32Array, size: number): void {
  for (let k = 1; k < size - 1; k += 1)
    for (let i = 1; i < size - 1; i += 1) {
      const at = k * size + i;
      let most = 0;
      for (let dk = -1; dk <= 1; dk += 1)
        for (let dx = -1; dx <= 1; dx += 1) {
          if (dx === 0 && dk === 0) continue;
          const other = at + dk * size + dx;
          const fall = (level[at]! - level[other]!) / Math.hypot(dx, dk);
          if (fall > most) {
            most = fall;
            to[at] = other;
          }
        }
    }
}

/**
 * What fine sand does under and after the water: meters between the ripples that waves leave, 535
 * grains apart (Wiberg and Harris 1994, from memory), and the height above the water in it at which
 * it begins to look dry. Its pores draw water up the farther, the finer they are and the less it
 * weighs. For fine sand on Earth the suction is about 17 cm (after Carsel and Parrish 1988). Sun and
 * wind dry the top sooner, by a half (invented).
 */
export function sandOf(grainMillimeters: number, gravity: number): [ripple: number, dries: number] {
  const grain = clamp(grainMillimeters, 0.08, 0.6);
  return [0.535 * grain, 0.5 * 0.17 * (0.15 / grain) * (9.81 / gravity)];
}

/** Half the width of the map that a tide needs, in meters. */
export function bedHalf(tide: number): number {
  return tide > 14 ? 800 : 640;
}

/**
 * Lays the bed. `natural` is the height of the smooth ground above high water, in a square of
 * `cells` by `cells` around `middle` that reaches as far as `half` on each side.
 */
export function layBed(
  natural: Float32Array,
  cells: number,
  middle: readonly [x: number, z: number],
  half: number,
  { key, tide, waves }: BedCauses,
): SeaBed {
  const size = BED_CELLS;
  const step = (2 * half) / size;
  const count = size * size;
  const noise = new Noise(key, 'bed');
  const value = (x: number, z: number, wide: number, seed: number): number =>
    noise.value(x / wide, seed * 7.3 + 0.5, z / wide);
  const placeOf = (i: number, k: number): [x: number, z: number] => [
    middle[0] + ((i + 0.5) / size - 0.5) * 2 * half,
    middle[1] + ((k + 0.5) / size - 0.5) * 2 * half,
  ];
  let smooth: Float32Array = new Float32Array(count);
  for (let k = 0; k < size; k += 1)
    for (let i = 0; i < size; i += 1)
      smooth[k * size + i] = between(
        natural,
        cells,
        ((i + 0.5) / size) * cells - 0.5,
        ((k + 0.5) / size) * cells - 0.5,
      );
  smooth = blurred(smooth, size, 3, 2);
  // Distance from the line of high water, on the side of the sea.
  const out = distanceTo((at) => smooth[at]! >= 0, size);

  const heights = new Float32Array(count);
  /** How much of the bed is quiet enough for mud, before the water has had its say. */
  const calm = new Float32Array(count);
  const high = BAR_HEIGHT * clamp(waves, 0.6, 1.2);
  const flat = Math.max(BEACH.flat, (tide - BEACH.drop) / WIDEST_FLAT);
  for (let k = 0; k < size; k += 1)
    for (let i = 0; i < size; i += 1) {
      const at = k * size + i;
      const h = smooth[at]!;
      if (h >= 0) {
        heights[at] = h;
        continue;
      }
      const [x, z] = placeOf(i, k);
      const away = out[at]! * step;
      const wide = value(x, z, 230, 1);
      // The flat ends in a round and uneven line, and never in that of the map.
      const [u, v] = [(x - middle[0]) / half, (z - middle[1]) / half];
      const edge = smoothstep(0.97, 0.72, Math.sqrt(Math.sqrt(u ** 4 + v ** 4)) + 0.07 * wide);
      const medium = value(x, z, 88, 2);
      // What the waves bring, they lay down until the flat has the slope that they can keep.
      const laid =
        -BEACH.drop * (1 - Math.exp(-away / BEACH.over)) - flat * away * (1 + 0.22 * wide);
      const below = Math.max(-tide - laid, 0);
      const lies = laid - 0.0012 * below * below - 1.5 * below;
      const base = lerp(h, Math.max(h, lies), edge);
      smooth[at] = base;
      // Close under high water the beach stays smooth, and far below low water no wave builds a bar.
      const holds = smoothstep(9, 40, away) * smoothstep(-tide - 5, -tide - 0.5, base) * edge;
      const bend = 60 * wide + 22 * medium + 5 * value(x, z, 31, 3);
      // The first runnel lies at the foot of the beach, where the water in the sand comes out.
      const phase = (away - FIRST_RUNNEL + bend * smoothstep(20, 150, away)) / BAR_METERS;
      const f = phase - Math.floor(phase);
      // A bar is steep toward the land and gentle toward the sea, because every tide moves it up.
      const bar = f < 0.36 ? f / 0.36 : (1 - f) / 0.64;
      const round = bar * bar * (3 - 2 * bar);
      // No bar goes on for ever. Where one is low, its runnel drains.
      const breaks = smoothstep(
        -0.42,
        0.3,
        value(x, z, 150, 4 + Math.floor(phase)) + 0.35 * medium,
      );
      let own = high * (round - 0.5) * lerp(0.3, 1, breaks);
      // Currents dig wide shallow hollows. Waves level whatever is short: moving sand evens out a bump
      // the faster, the shorter it is, with the square of its length. So hardly any short one is left,
      // and the water behind a bar lies there as one long quiet band.
      own += 0.2 * value(x, z, 74, 11) + 0.05 * value(x, z, 33, 12) + 0.012 * value(x, z, 13, 13);
      heights[at] = Math.min(base + own * holds, base * 0.35);
      calm[at] = (1 - round) * holds;
    }

  // Water runs over it. On a slope it would take the straight way of the cells, so it feels lumps in
  // the sand that grow with the slope and are not there afterwards.
  const rough = heights.slice();
  for (let k = 0; k < size; k += 1)
    for (let i = 0; i < size; i += 1) {
      const at = k * size + i;
      if (smooth[at]! >= 0) continue;
      const [x, z] = placeOf(i, k);
      rough[at]! +=
        flat * (16 * value(x, z, 58, 44) + 7 * value(x, z, 27, 41) + 3 * value(x, z, 11, 42));
    }
  const first = filled(rough, size, 1e-4);
  steepest(first.level, first.to, size);
  const drains = new Float32Array(count);
  for (let n = count - 1; n >= 0; n -= 1) {
    const at = first.order[n]!;
    // Above high water nothing has been wet.
    drains[at]! += heights[at]! < 0 && heights[at]! > -tide - 3 ? step * step : 0;
    const to = first.to[at]!;
    if (to >= 0) drains[to]! += drains[at]!;
  }

  // Each channel is followed from its spring down to the sea, or to the channel that it meets.
  const carved = heights.slice();
  const runs = new Float32Array(count).fill(-1e3);
  const passed = new Float32Array(count).fill(Infinity);
  /** Where the middle of a channel lies in the end, for each cell that it was led through. */
  const bends = new Float32Array(2 * count);
  const springs: number[] = [];
  for (let at = 0; at < count; at += 1) if (drains[at]! >= SPRING) springs.push(at);
  const fed = new Uint8Array(count);
  for (const at of springs) if (first.to[at]! >= 0) fed[first.to[at]!] = 1;
  const heads = springs.filter((at) => !fed[at]).sort((a, b) => first.level[b]! - first.level[a]!);
  for (const head of heads) {
    const path: { x: number; z: number; deep: number; wide: number; bed: number; at: number }[] =
      [];
    let bed = Infinity;
    for (let at = head; at >= 0; at = first.to[at]!) {
      const grown = Math.sqrt(drains[at]!);
      const wide =
        CHANNEL_WIDTH *
        grown *
        lerp(0.8, 1.35, 0.5 + 0.5 * value(at % size, Math.floor(at / size), 24, 21));
      const deep = CHANNEL_DEPTH * wide * smoothstep(0, 24, path.length);
      const isKnown = passed[at]! < Infinity;
      bed = Math.min(bed, first.level[at]! - rough[at]! + heights[at]! - deep);
      if (isKnown) bed = Math.min(bed, passed[at]!);
      path.push({ x: at % size, z: Math.floor(at / size), deep, wide, bed, at });
      // A little farther, so that the two really meet.
      if (isKnown && path.length > 6 && passed[at]! <= bed + 1e-6) break;
      passed[at] = bed;
      if (first.level[at]! < -tide - 3) break;
    }
    // Water does not turn in steps of a cell.
    const mouth = path[path.length - 1]!;
    const isMet = path.length > 1 && bends[2 * mouth.at]! !== 0;
    let line = path.map(({ x, z }) => [x, z] as [number, number]);
    // It ends where the other one flows now, and not where that was led through at first.
    if (isMet) line[line.length - 1] = [bends[2 * mouth.at]!, bends[2 * mouth.at + 1]!];
    for (let round = 0; round < 70; round += 1)
      line = line.map((p, n) => {
        const [a, b] = [line[Math.max(n - 1, 0)]!, line[Math.min(n + 1, line.length - 1)]!];
        return n === 0 || n === line.length - 1
          ? p
          : [(a[0] + 2 * p[0] + b[0]) / 4, (a[1] + 2 * p[1] + b[1]) / 4];
      });
    // Then it swings from side to side: one bend and its counterpart take about eleven widths, and
    // reach out by a little more than one (Leopold and Wolman 1960, from memory).
    const swing: number[] = [];
    const across: [x: number, z: number][] = [];
    let phase = 6.28 * (0.5 + 0.5 * value(head % size, Math.floor(head / size), 9, 51));
    line = line.map(([x, z], n) => {
      const [a, b] = [line[Math.max(n - 4, 0)]!, line[Math.min(n + 4, line.length - 1)]!];
      const [dx, dz] = [b[0] - a[0], b[1] - a[1]];
      const long = Math.max(Math.hypot(dx, dz), 1e-6);
      const wide = Math.max(path[n]!.wide, 1.2) / step;
      phase += 6.28 / (11 * wide);
      const ends = smoothstep(0, 30, n) * (isMet ? smoothstep(0, 30, line.length - 1 - n) : 1);
      const side = Math.sin(phase + 1.2 * value(x, z, 60, 52)) * ends;
      swing.push(side);
      across.push([-dz / long, dx / long]);
      const far = 1.15 * wide * side;
      return [x - (dz / long) * far, z + (dx / long) * far];
    });
    path.forEach(({ deep, wide, bed: low }, n) => {
      const [cx, cz] = line[n]!;
      const { at: own } = path[n]!;
      if (bends[2 * own] === 0) {
        bends[2 * own] = cx;
        bends[2 * own + 1] = cz;
      }
      const r = Math.max(wide / 2 / step, 0.75);
      const reach = Math.ceil(2.6 * r);
      // Its water: a few centimeters, more where more of it comes.
      const flows = clamp(0.3 * deep, 0.012, 0.09);
      for (let dk = -reach; dk <= reach; dk += 1)
        for (let di = -reach; di <= reach; di += 1) {
          const [i, k] = [Math.round(cx) + di, Math.round(cz) + dk];
          if (i < 1 || k < 1 || i >= size - 1 || k >= size - 1) continue;
          const [nx, nz] = across[n]!;
          const aside = ((i - cx) * nx + (k - cz) * nz) / r;
          // Water runs fastest along the outside of a bend and cuts a steep bank there. On the inside
          // it lays down a gentle one.
          const outside = clamp(aside * swing[n]!, -1, 1);
          const far = (Math.hypot(i - cx, k - cz) / r) * (1 + 0.32 * outside);
          if (far > 2.6) continue;
          const at = k * size + i;
          // A flat bed with banks that slide in, and not a trough.
          const bank =
            low + Math.max(deep, 0.02) * (0.25 * far * far + 1.1 * Math.max(far - 0.8, 0) ** 2);
          carved[at] = Math.min(carved[at]!, bank);
          if (far < 1.6) runs[at] = Math.max(runs[at]!, low + flows);
        }
    });
  }
  const bed = blurred(carved, size, 1, 1);

  // What is left in the hollows now that they have an outlet.
  const { level } = filled(bed, size, 0);
  const wet = new Float32Array(count);
  const held = new Float32Array(count);
  for (let at = 0; at < count; at += 1) {
    const own = bed[at]!;
    if (runs[at]! > own && smooth[at]! < 0) level[at] = Math.max(level[at]!, runs[at]!);
    wet[at] = level[at]! - own > 0.004 && own < 0 ? 1 : 0;
    held[at] = wet[at]! * level[at]!;
  }
  // The level of the nearest water, and the level inside of the sand, which is smoother than the sand.
  const share = blurred(wet, size, 3);
  const nearby = blurred(held, size, 3);
  const table = blurred(level, size, Math.round(11 / step));
  const wideSlope = blurred(smooth, size, Math.round(16 / step));
  const values = new Float32Array(count * 4);
  for (let k = 0; k < size; k += 1)
    for (let i = 0; i < size; i += 1) {
      const at = k * size + i;
      const own = bed[at]!;
      const [w, e] = [Math.max(i - 1, 0), Math.min(i + 1, size - 1)];
      const [n, s] = [Math.max(k - 1, 0), Math.min(k + 1, size - 1)];
      const slopeX = (bed[k * size + e]! - bed[k * size + w]!) / ((e - w) * step);
      const slopeZ = (bed[s * size + i]! - bed[n * size + i]!) / ((s - n) * step);
      const steep = Math.hypot(
        (wideSlope[k * size + e]! - wideSlope[k * size + w]!) / ((e - w) * step),
        (wideSlope[s * size + i]! - wideSlope[n * size + i]!) / ((s - n) * step),
      );
      let deep = level[at]! - own;
      if (!wet[at]) {
        // Where the beach is steep, the water in the sand falls behind and leaves it dry on top.
        const above = Math.max(own - table[at]!, 0) + 7 * Math.max(steep - 0.024 - 0.3 * flat, 0);
        const near = smoothstep(0.02, 0.4, share[at]!);
        const over = share[at]! > 1e-3 ? own - nearby[at]! / share[at]! : above;
        deep = -Math.max(lerp(above, Math.max(over, 0), near), 0);
      }
      values[at * 4] = deep;
      values[at * 4 + 1] = slopeX;
      values[at * 4 + 2] = slopeZ;
      const [x, z] = placeOf(i, k);
      values[at * 4 + 3] =
        own > -0.5
          ? -clamp(own + 0.5, 0, KNOWN_ABOVE + 0.5)
          : calm[at]! * smoothstep(-0.25, 0.35, value(x, z, 64, 31) + 0.4 * value(x, z, 17, 32));
    }
  return {
    size,
    middle,
    half,
    heights: bed,
    values,
    ebb: 0,
    tide,
    skyline: new Float32Array(360),
    isSea: new Uint8Array(count),
  };
}

/** Lets the sea fall so far, and finds out where it still is. */
export function lower(bed: SeaBed, ebb: number): void {
  const { size, heights, isSea } = bed;
  bed.ebb = ebb;
  isSea.fill(0);
  // From the lowest place of the bed the sea spreads over all that lies below its level.
  let lowest = 0;
  for (let at = 1; at < heights.length; at += 1) if (heights[at]! < heights[lowest]!) lowest = at;
  const next = [lowest];
  isSea[lowest] = 1;
  while (next.length > 0) {
    const at = next.pop()!;
    const [x, k] = [at % size, Math.floor(at / size)];
    for (const [i, row] of [
      [x - 1, k],
      [x + 1, k],
      [x, k - 1],
      [x, k + 1],
    ] as const) {
      if (i < 0 || row < 0 || i >= size || row >= size) continue;
      const other = row * size + i;
      if (isSea[other] || heights[other]! >= -ebb) continue;
      isSea[other] = 1;
      next.push(other);
    }
  }
}

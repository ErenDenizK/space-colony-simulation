/**
 * The land around a town as water, wind, and slides have worn it, on two square maps.
 *
 * The heights of a planet come from waves of noise. Noise knows nothing of what lies above and below a
 * place, so its valleys lead nowhere, and its plains are as smooth as a sheet. Here, the plains first get the
 * low hills that they miss, and then water runs over all of it for ages, see `erosion.ts`. That happens on
 * coarse squares first and on finer ones after that, so the large valleys are there before the small ones that
 * lead into them. The same map tells the mesh how high a place lies, and the light how steep it is.
 *
 * Nothing here knows the name of a world. How much water has run, and how soft the edges are, follows from
 * the air, the sea, the frost, and the shell of ice that a world has.
 */

import { DataUtils } from 'three';
import { clamp, lerp, smoothstep } from '../core/math.ts';
import { RandomStream } from '../core/random.ts';
import { wearDown, type Wear } from './erosion.ts';
import type { Look } from './look.ts';
import { Noise } from './noise.ts';
import { directionFromSite, type SiteFrame, type Terrain, type Vector } from './terrain.ts';

export interface WornLand {
  /** Cells along each side of a map. */
  cells: number;
  /**
   * Half the width of each map in meters, the finest first. A direction from the middle of the planet lies on
   * them at its level part times the radius times `sqrt(2 / (1 + up))`, which keeps every area.
   */
  halves: readonly number[];
  /**
   * Four half numbers for each cell, map after map and row after row along z: height above the radius of the
   * planet without craters, in meters; how steeply that rises along x and z, on level ground; and from -1
   * where a stream has cut to 1 where it has laid something down.
   */
  values: Uint16Array<ArrayBuffer>;
  /**
   * Meters by which that land differs from the one that `Terrain` has by itself: for each map, first all cells,
   * and then the same in squares twice as wide, and so on, `LIFT_LEVELS` times.
   */
  lifts: Float32Array<ArrayBuffer>[][];
}

const CELLS = 512;
/** Half the width of each map in meters, and the cells and steps with which it is worked out. */
const MAPS = [
  {
    half: 32_000,
    rounds: [
      { cells: 128, steps: 10 },
      { cells: 256, steps: 8 },
      { cells: CELLS, steps: 6 },
    ],
  },
  {
    half: 6_000,
    rounds: [
      { cells: 256, steps: 6 },
      { cells: CELLS, steps: 6 },
    ],
  },
] as const;
const LIFT_LEVELS = 5;

/** Around the middle of a town, the land stays as its plan knows it, and farther out it is worn in full, in meters. */
const SPARED = { from: 900, to: 1_900 };
/** Hills begin where the level ground of a town has run out, in meters. */
const HILLY = { from: 900, to: 2_800 };
/** Heights above the sea between which the coast goes over into land that is worn in full, in meters. */
const INLAND = { from: 3, to: 45 };
/** Distance from one of the low hills to the next, in meters. */
const HILL_APART = [2_900, 1_350] as const;

/** Old craters of each size cover this share of a world without air. Younger ones are in `craters.ts`. */
const BATTERED = 0.17;
/** The smallest old crater that a round draws has this radius in cells, and the largest this many times more. */
const LEAST_CRATER = 6;
const LARGEST_CRATER = 6_500;

export interface Ages extends Wear {
  /** Height of the low hills on the plains, in meters. */
  hills: number;
  /** How much of the land shows old impacts, from 0 to 1, because nothing ever wiped them out. */
  battered: number;
}

/** What has worn the land of a world, and how much. */
export function wearOf(look: Look): Ages {
  // The same air that lets the light from far above show what has been cut. See `tonesOf`.
  const air = smoothstep(-3.3, -2, Math.log10(Math.max(look.surfaceBar, 1e-9)));
  const thick = smoothstep(0.02, 0.4, look.surfaceBar);
  const { snow } = look.climate;
  const frost = snow.reduce((sum, share) => sum + share, 0) / Math.max(snow.length, 1);
  const wet = look.sea.kind === 'none' ? 0 : 1;
  const shell = look.landforms.plates;
  // Where it freezes, ice moves slowly and rounds what water would cut. A shell of ice is young and soft.
  const water = air * lerp(lerp(3, 5, thick), 2.6, wet) * (1 - 0.45 * frost) * (1 - 0.7 * shell);
  return {
    water,
    slides: lerp(0.5, 0.55, wet),
    creep: clamp(lerp(0.9, lerp(0.24, 0.2, wet), air) + 0.35 * frost, 0, 1),
    fills: lerp(0.5, 0.7, wet) * air,
    rises: lerp(0.15, 0.1, thick * (1 - wet)),
    // Impacts have left the plains of a world without air uneven as well.
    hills: lerp(55, 24, wet) * (1 - 0.6 * shell),
    battered: smoothstep(0.1, 0.8, 1 - air) * look.craters,
  };
}

/** The direction, from the middle of the planet, of a place on a map. */
export function directionOnMap(frame: SiteFrame, radius: number, x: number, z: number): Vector {
  const far = Math.hypot(x, z);
  const half = Math.min(1, far / (2 * radius));
  const level = (2 * Math.sqrt(1 - half * half) * half) / Math.max(far, 1e-6);
  return directionFromSite({ ...frame, distance: 0 }, x * level, 1 - 2 * half * half, z * level);
}

/** A map while it is made. */
interface Sheet {
  map: Float32Array<ArrayBuffer>;
  cells: number;
  half: number;
}

/** Shares of four neighbors, so that a surface between cells bends and has no edges. */
function shares(t: number): [number, number, number, number] {
  const rest = 1 - t;
  return [
    (rest * rest * rest) / 6,
    (3 * t * t * t - 6 * t * t + 4) / 6,
    (-3 * t * t * t + 3 * t * t + 3 * t + 1) / 6,
    (t * t * t) / 6,
  ];
}

/** A number between the cells of a map, at x and z in meters. */
function smoothAt({ map, cells, half }: Sheet, x: number, z: number): number {
  const u = (x / (2 * half) + 0.5) * cells - 0.5;
  const v = (z / (2 * half) + 0.5) * cells - 0.5;
  const [i, row] = [Math.floor(u), Math.floor(v)];
  const [across, down] = [shares(u - i), shares(v - row)];
  let sum = 0;
  for (let b = 0; b < 4; b += 1) {
    const line = clamp(row + b - 1, 0, cells - 1) * cells;
    for (let a = 0; a < 4; a += 1)
      sum += across[a]! * down[b]! * map[line + clamp(i + a - 1, 0, cells - 1)]!;
  }
  return sum;
}

/** The same map in squares that are `times` as wide. */
function shrunk(map: Float32Array, cells: number, times: number): Float32Array<ArrayBuffer> {
  const fewer = cells / times;
  const small = new Float32Array(fewer * fewer);
  for (let row = 0; row < cells; row += 1)
    for (let i = 0; i < cells; i += 1) {
      const at = Math.floor(row / times) * fewer + Math.floor(i / times);
      small[at] = small[at]! + map[row * cells + i]! / (times * times);
    }
  return small;
}

/** The land as it began on one map, without craters, its height above the sea, and where it is a wall of rock. */
function landOn(
  terrain: Terrain,
  frame: SiteFrame,
  half: number,
): [Float32Array, Float32Array, Float32Array] {
  const wide = (2 * half) / CELLS;
  const heights = new Float32Array(CELLS * CELLS);
  const above = new Float32Array(CELLS * CELLS);
  const rocks = new Float32Array(CELLS * CELLS);
  for (let row = 0; row < CELLS; row += 1)
    for (let i = 0; i < CELLS; i += 1) {
      const [x, z] = [(i + 0.5) * wide - half, (row + 0.5) * wide - half];
      const s = terrain.sample(directionOnMap(frame, terrain.look.radius, x, z), wide);
      heights[row * CELLS + i] = s.height - s.crater;
      above[row * CELLS + i] = Math.min(s.aboveSea, 1000);
      rocks[row * CELLS + i] = s.rock;
    }
  return [heights, above, rocks];
}

/** Works out how the land around a town has worn, or null where there is none. */
export function wearLand(terrain: Terrain, frame: SiteFrame): WornLand | null {
  const { look } = terrain;
  if (look.cloudWorld || look.landless) return null;
  const { hills, battered, ...wear } = wearOf(look);
  const noise = new Noise(look.key, 'hills');
  const values = new Uint16Array(CELLS * CELLS * 4 * MAPS.length);
  const lifts: WornLand['lifts'] = [];
  let coarser: Sheet | null = null;
  let smallest = LARGEST_CRATER;
  for (const [order, { half, rounds }] of MAPS.entries()) {
    const [began, above, rocks] = landOn(terrain, frame, half);
    let streams = new Float32Array(0);
    for (const { cells, steps } of rounds) {
      const wide = (2 * half) / cells;
      const base = shrunk(began, CELLS, CELLS / cells);
      const dry = shrunk(above, CELLS, CELLS / cells);
      const start = base.slice();
      const sea = new Uint8Array(cells * cells);
      for (let row = 0; row < cells; row += 1)
        for (let i = 0; i < cells; i += 1) {
          const at = row * cells + i;
          if (dry[at]! < 0) {
            sea[at] = 1;
            continue;
          }
          const [x, z] = [(i + 0.5) * wide - half, (row + 0.5) * wide - half];
          const open =
            smoothstep(HILLY.from, HILLY.to, Math.hypot(x, z)) *
            smoothstep(INLAND.from, INLAND.to, dry[at]!);
          const wave = (length: number, shift: number): number =>
            noise.value(x / length + shift, 3.3 * shift, z / length);
          start[at]! += coarser
            ? smoothAt(coarser, x, z)
            : open * hills * (1.6 * wave(HILL_APART[0], 1) + wave(HILL_APART[1], 2));
          // Only these cells can show so small a dip, and water has to begin somewhere.
          start[at]! += open * wide * (0.09 * wave(wide * 7, 5) + 0.05 * wave(wide * 3.1, 7));
        }
      if (battered > 0.01) {
        const least = LEAST_CRATER * wide;
        batter(start, { cells, half, key: look.key, from: least, to: smallest, share: battered });
        smallest = least;
      }
      const walls = shrunk(rocks, CELLS, CELLS / cells);
      const worn = wearDown(start, sea, cells, wide, { ...wear, steps }, walls);
      streams = worn.streams;
      const map = worn.heights;
      for (let at = 0; at < map.length; at += 1) map[at] = map[at]! - base[at]!;
      coarser = { map, cells, half };
    }
    const lift = coarser!.map;
    settleLift(lift, above, half, order === 0);
    const place = MAPS.length - 1 - order;
    writeMap(values.subarray(place * CELLS * CELLS * 4), { began, lift, streams, half });
    lifts[place] = Array.from({ length: LIFT_LEVELS }, (_, k) =>
      k === 0 ? lift : shrunk(lift, CELLS, 2 ** k),
    );
  }
  return { cells: CELLS, halves: MAPS.map(({ half }) => half).reverse(), values, lifts };
}

/**
 * Lets craters fall on a land, between two radii in meters. The large ones come first, and each leaves little of
 * what was there before it. Dust that creeps for billions of years has made the old ones shallow and round.
 */
function batter(
  land: Float32Array,
  {
    cells,
    half,
    key,
    from,
    to,
    share,
  }: { cells: number; half: number; key: string; from: number; to: number; share: number },
): void {
  const random = new RandomStream(key, `old craters ${half} ${Math.round(from)}`);
  const wide = (2 * half) / cells;
  for (let most = to; most > from * 1.05; most /= Math.SQRT2) {
    const least = Math.max(most / Math.SQRT2, from);
    const count = Math.round((BATTERED * share * 4 * half * half) / (Math.PI * most * least) / 2);
    for (let i = 0; i < count; i += 1) {
      const radius = random.between(least, most);
      const [x, z] = [random.between(-half, half), random.between(-half, half)];
      const fresh = random.uniform() ** 3;
      const away = Math.hypot(x, z) - 2 * radius;
      const strength = smoothstep(HILLY.from, HILLY.to, away);
      if (strength <= 0) continue;
      const depth = radius * lerp(0.05, 0.26, fresh) * strength;
      const reach = 2.1 * radius;
      const range = (at: number): [number, number] => [
        Math.max(0, Math.ceil(((at - reach) / (2 * half) + 0.5) * cells - 0.5)),
        Math.min(cells - 1, Math.floor(((at + reach) / (2 * half) + 0.5) * cells - 0.5)),
      ];
      const [[left, right], [back, front]] = [range(x), range(z)];
      // The floor lies level, whatever the land was before. So its mean height has to be known.
      let [sum, places] = [0, 0];
      for (let row = back; row <= front; row += 1)
        for (let k = left; k <= right; k += 1) {
          sum += land[row * cells + k]!;
          places += 1;
        }
      if (places === 0) continue;
      const level = sum / places;
      for (let row = back; row <= front; row += 1)
        for (let k = left; k <= right; k += 1) {
          const at = row * cells + k;
          const r = Math.hypot((k + 0.5) * wide - half - x, (row + 0.5) * wide - half - z) / radius;
          if (r > 2.1) continue;
          const wiped = strength * 0.75 * smoothstep(1.15, 0.7, r);
          const ground = lerp(land[at]!, level, wiped);
          const bowl = -depth * (1 - Math.min(r, 1) ** lerp(2, 3.4, fresh));
          const edge = r < 1 ? smoothstep(0.55, 1, r) : ((2.1 - r) / 1.1) ** 3;
          land[at] = ground + bowl + depth * lerp(0.2, 0.34, fresh) * edge;
        }
    }
  }
}

/** Leaves the town and the coast as they are, and lets the widest map run out at its border. */
function settleLift(lift: Float32Array, above: Float32Array, half: number, isLast: boolean): void {
  const wide = (2 * half) / CELLS;
  for (let row = 0; row < CELLS; row += 1)
    for (let i = 0; i < CELLS; i += 1) {
      const at = row * CELLS + i;
      const [x, z] = [(i + 0.5) * wide - half, (row + 0.5) * wide - half];
      if (above[at]! <= 0) {
        lift[at] = 0;
        continue;
      }
      const border = Math.max(Math.abs(x), Math.abs(z)) / half;
      const share =
        smoothstep(SPARED.from, SPARED.to, Math.hypot(x, z)) *
        (isLast ? smoothstep(0.98, 0.78, border) : 1) *
        smoothstep(0, INLAND.to, above[at]!);
      // No valley is cut below the sea that it leads to.
      lift[at] = Math.max(lift[at]! * share, -0.85 * above[at]!);
    }
}

function writeMap(
  values: Uint16Array,
  {
    began,
    lift,
    streams,
    half,
  }: { began: Float32Array; lift: Float32Array; streams: Float32Array; half: number },
): void {
  const wide = (2 * half) / CELLS;
  const height = (row: number, i: number): number =>
    began[row * CELLS + i]! + lift[row * CELLS + i]!;
  for (let row = 0; row < CELLS; row += 1)
    for (let i = 0; i < CELLS; i += 1) {
      const at = row * CELLS + i;
      const [left, right] = [Math.max(i - 1, 0), Math.min(i + 1, CELLS - 1)];
      const [back, front] = [Math.max(row - 1, 0), Math.min(row + 1, CELLS - 1)];
      const along = (height(row, right) - height(row, left)) / ((right - left) * wide);
      const down = (height(front, i) - height(back, i)) / ((front - back) * wide);
      const cut = smoothstep(-0.5, -8, lift[at]!) * smoothstep(3e4, 6e5, streams[at]!);
      const laid = smoothstep(0.5, 8, lift[at]!) * smoothstep(0.35, 0.1, Math.hypot(along, down));
      values[at * 4] = DataUtils.toHalfFloat(height(row, i));
      values[at * 4 + 1] = DataUtils.toHalfFloat(along);
      values[at * 4 + 2] = DataUtils.toHalfFloat(down);
      values[at * 4 + 3] = DataUtils.toHalfFloat(laid * (1 - cut) - cut);
    }
}

/** Share of the finer map at a place that counts, and the coarser one has the rest. The shaders agree. */
const FINER = { from: 0.97, to: 0.8 };

/** Meters by which the land at a place has been worn down or filled up, as wide as a mesh there can show. */
export function wornLift(
  { halves, lifts }: WornLand,
  frame: SiteFrame,
  radius: number,
  d: Vector,
  spacing: number,
): number {
  const along = (a: Vector): number => a[0] * d[0] + a[1] * d[1] + a[2] * d[2];
  const up = along(frame.up);
  if (up <= 0) return 0;
  const flat = radius * Math.sqrt(2 / (1 + up));
  const [x, z] = [along(frame.east) * flat, along(frame.south) * flat];
  const far = Math.max(Math.abs(x), Math.abs(z));
  let lift = 0;
  let left = 1;
  for (const [order, half] of halves.entries()) {
    if (far >= half) continue;
    const share = order === halves.length - 1 ? 1 : smoothstep(FINER.from, FINER.to, far / half);
    if (share <= 0) continue;
    const levels = lifts[order]!;
    const fine = clamp(Math.log2((spacing * CELLS) / (2 * half)), 0, levels.length - 1);
    const level = Math.min(Math.floor(fine), levels.length - 2);
    lift +=
      left *
      share *
      lerp(
        between(levels[level]!, CELLS / 2 ** level, half, x, z),
        between(levels[level + 1]!, CELLS / 2 ** (level + 1), half, x, z),
        fine - level,
      );
    left *= 1 - share;
  }
  return lift;
}

/** A number between the four nearest cells of a map. */
function between(map: Float32Array, cells: number, half: number, x: number, z: number): number {
  const u = clamp((x / (2 * half) + 0.5) * cells - 0.5, 0, cells - 1.001);
  const v = clamp((z / (2 * half) + 0.5) * cells - 0.5, 0, cells - 1.001);
  const [i, row] = [Math.floor(u), Math.floor(v)];
  const at = row * cells + i;
  return lerp(
    lerp(map[at]!, map[at + 1]!, u - i),
    lerp(map[at + cells]!, map[at + cells + 1]!, u - i),
    v - row,
  );
}

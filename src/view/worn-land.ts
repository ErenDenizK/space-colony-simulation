/**
 * The land around a town as water, wind, and slides have worn it, on three square maps.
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
   * planet without craters, in meters; how steeply that rises along x and z, on level ground; and how far it
   * stands out of the land around it, from -1 in a narrow valley to 1 on a crest.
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
  { half: 14_000, rounds: [{ cells: CELLS, steps: 6 }] },
  { half: 6_000, rounds: [{ cells: CELLS, steps: 6 }] },
] as const;
const LIFT_LEVELS = 5;

/**
 * Around the middle of a town, the land stays as its plan knows it, and farther out it is worn in full, in meters.
 * That border sways by up to half of `sways`, so that no circle stands around the town.
 */
const SPARED = { from: 900, to: 2_500, sways: 1_500, apart: 1_100 };
/**
 * What a town has before its eyes stays: walls, lone buttes, and the land so many meters beside them, out to where
 * that ends between two distances. `rock` is the share of rock around a place from which that counts in full.
 */
const IN_VIEW = { keeps: 0.9, beside: 140, rock: 0.12, from: 2_600, to: 4_600 };
/** Near a town, land keeps its height over so many meters, out to where that ends between two distances. */
const LAY = { broad: 700, from: 1_600, to: 3_400 };
/** Hills begin where the level ground of a town has run out, in meters. */
const HILLY = { from: 900, to: 2_200 };
/** Heights above the sea between which the coast goes over into land that is worn in full, in meters. */
const INLAND = { from: 3, to: 28 };
/** From here to there, in radii of a volcano that is alive, its summit goes over into worn land. */
const YOUNG = { from: 0.16, to: 0.34 };
/** Distance from one of the low hills to the next, in meters. */
const HILL_APART = [2_900, 1_350] as const;
/** So far are their rows pushed aside, in meters. */
const BENDS = 1_500;

/** With less than this, no land has been worn: see `Wear.water`. */
const LEAST_WATER = 0.2;

export interface Ages extends Wear {
  /** Height of the low hills on the plains, in meters. */
  hills: number;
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
  const water = air * lerp(lerp(2.4, 5, thick), 2.6, wet) * (1 - 0.45 * frost) * (1 - 0.7 * shell);
  return {
    water,
    slides: lerp(0.5, 0.55, wet),
    creep: clamp(lerp(0.9, lerp(0.24, 0.2, wet), air) + 0.35 * frost, 0, 1),
    fills: lerp(0.5, 0.7, wet) * air,
    rises: lerp(0.15, 0.1, thick * (1 - wet)),
    hills: lerp(60, 48, wet) * (1 - 0.6 * shell),
  };
}

/** The direction, from the middle of the planet, of a place on a map. */
export function directionOnMap(frame: SiteFrame, radius: number, x: number, z: number): Vector {
  const far = Math.hypot(x, z);
  const half = Math.min(1, far / (2 * radius));
  const level = (2 * Math.sqrt(1 - half * half) * half) / Math.max(far, 1e-6);
  return directionFromSite({ ...frame, distance: 0 }, x * level, 1 - 2 * half * half, z * level);
}

/** Where a direction lies on the maps, in meters, or null on the far side of the planet. */
function placeOnMap(frame: SiteFrame, radius: number, d: Vector): [x: number, z: number] | null {
  const along = (a: Vector): number => a[0] * d[0] + a[1] * d[1] + a[2] * d[2];
  const up = along(frame.up);
  if (up <= 0) return null;
  const flat = radius * Math.sqrt(2 / (1 + up));
  return [along(frame.east) * flat, along(frame.south) * flat];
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
      const d = directionOnMap(frame, terrain.look.radius, x, z);
      const s = terrain.sample(d, wide);
      heights[row * CELLS + i] = s.height - s.crater;
      above[row * CELLS + i] = Math.min(s.aboveSea, 1000);
      rocks[row * CELLS + i] = s.rock;
    }
  return [heights, above, rocks];
}

/** One map when water has done its work: what it changed, and the land and its height above the sea before that. */
interface Worked {
  lift: Float32Array<ArrayBuffer>;
  began: Float32Array;
  above: Float32Array;
  rocks: Float32Array;
  half: number;
}

/**
 * Takes away what water has changed of the broad lay of the land near a town, and leaves every valley. Without
 * this, the town would stand on a base or in a pit, because its own ground stays.
 */
function keepLay(
  { lift, above, half }: Worked,
  hill: (x: number, z: number, above: number) => number,
): void {
  const wide = (2 * half) / CELLS;
  const middle = (i: number): number => (i + 0.5) * wide - half;
  // The low hills are meant to stand there.
  const changed = lift.map((meters, at) =>
    above[at]! < 0
      ? 0
      : meters - hill(middle(at % CELLS), middle(Math.floor(at / CELLS)), above[at]!),
  );
  const reach = Math.round(LAY.broad / wide);
  const broad = blurred(blurred(changed, reach), reach);
  for (let row = 0; row < CELLS; row += 1)
    for (let i = 0; i < CELLS; i += 1) {
      const at = row * CELLS + i;
      const away = Math.hypot(middle(i), middle(row));
      lift[at] = lift[at]! - broad[at]! * smoothstep(LAY.to, LAY.from, away);
    }
}

/** How much of the low hills a place has: none in a town or at the coast. */
function openAt(x: number, z: number, above: number): number {
  return (
    smoothstep(HILLY.from, HILLY.to, Math.hypot(x, z)) * smoothstep(INLAND.from, INLAND.to, above)
  );
}

/**
 * Noise around a town whose waves are so many meters long. Each shift is another pattern. Noise has a lattice,
 * and along it straight valleys would run. So each pattern is turned another way and cut across at an angle.
 */
function waveAt(noise: Noise, x: number, z: number, length: number, shift: number): number {
  const [sine, cosine] = [Math.sin(shift * 1.9), Math.cos(shift * 1.9)];
  const [u, v] = [(cosine * x - sine * z) / length, (sine * x + cosine * z) / length];
  return noise.value(u + shift, 0.53 * u + 0.71 * v + 3.3 * shift, v - 0.37 * u);
}

/** Height of the low hills at a place before any water runs, where a usual one is 1. */
function hillAt(noise: Noise, x: number, z: number, above: number): number {
  const open = openAt(x, z, above);
  if (open === 0) return 0;
  const [far, near] = HILL_APART;
  const [bentX, bentZ] = [
    x + BENDS * waveAt(noise, x, z, 2 * far, 3),
    z + BENDS * waveAt(noise, x, z, 2 * far, 4),
  ];
  return open * (1.6 * waveAt(noise, bentX, bentZ, far, 1) + waveAt(noise, bentX, bentZ, near, 2));
}

/** Works out how the land around a town has worn, or null where there is none. */
export function wearLand(terrain: Terrain, frame: SiteFrame): WornLand | null {
  const { look } = terrain;
  if (look.cloudWorld || look.landless) return null;
  const { hills, ...wear } = wearOf(look);
  // Without air, craters are all the relief there is, and they are drawn already.
  if (wear.water < LEAST_WATER) return null;
  const noise = new Noise(look.key, 'hills');
  const values = new Uint16Array(CELLS * CELLS * 4 * MAPS.length);
  const lifts: WornLand['lifts'] = [];
  const sheets: Worked[] = [];
  let coarser: Sheet | null = null;
  for (const { half, rounds } of MAPS) {
    const [began, above, rocks] = landOn(terrain, frame, half);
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
          const open = openAt(x, z, dry[at]!);
          start[at]! += coarser ? smoothAt(coarser, x, z) : hills * hillAt(noise, x, z, dry[at]!);
          // Only these cells can show so small a dip, and water has to begin somewhere.
          start[at]! +=
            open *
            wide *
            (0.09 * waveAt(noise, x, z, wide * 7, 5) + 0.05 * waveAt(noise, x, z, wide * 3.1, 7));
        }
      const walls = shrunk(rocks, CELLS, CELLS / cells);
      const map = wearDown(start, sea, cells, wide, { ...wear, steps }, walls).heights;
      for (let at = 0; at < map.length; at += 1) map[at] = map[at]! - base[at]!;
      coarser = { map, cells, half };
    }
    sheets.push({ lift: coarser!.map, began, above, rocks, half });
  }
  keepLay(sheets.at(-1)!, (x, z, above) => hills * hillAt(noise, x, z, above));
  for (const [order, sheet] of sheets.entries()) {
    const { lift, began, half } = sheet;
    settleLift(sheet, order === 0, noise, look.radius);
    spareVents(lift, terrain, frame, half);
    const place = MAPS.length - 1 - order;
    writeMap(
      values.subarray(place * CELLS * CELLS * 4),
      lift.map((meters, at) => meters + began[at]!),
      half,
    );
    lifts[place] = Array.from({ length: LIFT_LEVELS }, (_, k) =>
      k === 0 ? lift : shrunk(lift, CELLS, 2 ** k),
    );
  }
  return { cells: CELLS, halves: MAPS.map(({ half }) => half).reverse(), values, lifts };
}

/** From 0 in a town to 1 where its land is worn in full. */
function spared(noise: Noise, x: number, z: number): number {
  const away = Math.hypot(x, z);
  if (away <= SPARED.from) return 0;
  const sway = waveAt(noise, x, z, SPARED.apart, 6) * SPARED.sways;
  const begins = smoothstep(SPARED.from, SPARED.from + 500, away);
  return begins * smoothstep(SPARED.from, SPARED.to, away + sway);
}

/** Leaves the town and the coast as they are, and lets the widest map run out at its border. */
function settleLift(
  { lift, above, rocks, half }: Worked,
  isLast: boolean,
  noise: Noise,
  radius: number,
): void {
  const wide = (2 * half) / CELLS;
  // A wall alone would stand there like a dam, so the land on both sides of it stays as well.
  const reach = Math.max(1, Math.round(IN_VIEW.beside / wide));
  const walls = blurred(blurred(rocks, reach), reach);
  for (let row = 0; row < CELLS; row += 1)
    for (let i = 0; i < CELLS; i += 1) {
      const at = row * CELLS + i;
      const [x, z] = [(i + 0.5) * wide - half, (row + 0.5) * wide - half];
      if (above[at]! <= 0) {
        lift[at] = 0;
        continue;
      }
      const away = Math.hypot(x, z);
      const border = Math.max(Math.abs(x), Math.abs(z)) / half;
      // On the smallest worlds, the corners of the widest map lie on the far side.
      const ends = smoothstep(0.98, 0.78, border) * smoothstep(1.35, 1.1, away / radius);
      const stands =
        smoothstep(IN_VIEW.to, IN_VIEW.from, away) * smoothstep(0, IN_VIEW.rock, walls[at]!);
      const share =
        spared(noise, x, z) *
        (isLast ? ends : 1) *
        (1 - IN_VIEW.keeps * stands) *
        smoothstep(0, INLAND.to, above[at]!);
      // No valley is cut below the sea that it leads to.
      lift[at] = Math.max(lift[at]! * share, -0.85 * above[at]!);
    }
}

/** The summit of a volcano from which lava runs stays as it is, with the lake in it. Streams only cut its flanks. */
function spareVents(lift: Float32Array, terrain: Terrain, frame: SiteFrame, half: number): void {
  const wide = (2 * half) / CELLS;
  for (const { direction, radius } of terrain.vents) {
    const place = placeOnMap(frame, terrain.look.radius, direction);
    if (!place) continue;
    const cell = (at: number): number =>
      clamp(Math.round((at / (2 * half) + 0.5) * CELLS), 0, CELLS);
    const reach = YOUNG.to * radius;
    for (let row = cell(place[1] - reach); row < cell(place[1] + reach); row += 1)
      for (let i = cell(place[0] - reach); i < cell(place[0] + reach); i += 1) {
        const [x, z] = [(i + 0.5) * wide - half, (row + 0.5) * wide - half];
        const r = Math.hypot(x - place[0], z - place[1]) / radius;
        const at = row * CELLS + i;
        lift[at] = lift[at]! * smoothstep(YOUNG.from, YOUNG.to, r);
      }
  }
}

/** The mean of each cell and all that are up to `reach` cells away along x or z. */
function blurred(map: Float32Array, reach: number): Float32Array {
  const across = new Float32Array(map.length);
  const both = new Float32Array(map.length);
  const pass = (from: Float32Array, to: Float32Array, step: number, line: number): void => {
    for (let start = 0; start < CELLS; start += 1) {
      const first = start * line;
      const at = (i: number): number => from[first + clamp(i, 0, CELLS - 1) * step]!;
      let sum = 0;
      for (let i = -reach; i <= reach; i += 1) sum += at(i);
      for (let i = 0; i < CELLS; i += 1) {
        to[first + i * step] = sum / (2 * reach + 1);
        sum += at(i + reach + 1) - at(i - reach);
      }
    }
  };
  pass(map, across, 1, CELLS);
  pass(across, both, CELLS, 1);
  return both;
}

/** Cells over which a place is compared with the land around it, and the slope at which that counts in full. */
const STANDS = [
  { reach: 3, slope: 0.11 },
  { reach: 10, slope: 0.1 },
] as const;

function writeMap(values: Uint16Array, heights: Float32Array, half: number): void {
  const wide = (2 * half) / CELLS;
  const around = STANDS.map(({ reach }) => blurred(heights, reach));
  for (let row = 0; row < CELLS; row += 1)
    for (let i = 0; i < CELLS; i += 1) {
      const at = row * CELLS + i;
      const [left, right] = [Math.max(i - 1, 0), Math.min(i + 1, CELLS - 1)];
      const [back, front] = [Math.max(row - 1, 0), Math.min(row + 1, CELLS - 1)];
      const along = heights[row * CELLS + right]! - heights[row * CELLS + left]!;
      const down = heights[front * CELLS + i]! - heights[back * CELLS + i]!;
      let stands = 0;
      for (const [k, { reach, slope }] of STANDS.entries())
        stands += (heights[at]! - around[k]![at]!) / (reach * wide * slope);
      values[at * 4] = DataUtils.toHalfFloat(heights[at]!);
      values[at * 4 + 1] = DataUtils.toHalfFloat(along / ((right - left) * wide));
      values[at * 4 + 2] = DataUtils.toHalfFloat(down / ((front - back) * wide));
      values[at * 4 + 3] = DataUtils.toHalfFloat(Math.tanh(stands));
    }
}

/** Share of the finer map at a place that counts, and the coarser one has the rest. The shaders read it as well. */
export const FINER = { from: 0.97, to: 0.78 };

/**
 * A lift at a place so many meters above the sea, or below 0 under it. The sea and its bed stay, no valley is
 * cut below it, and the land right at the water hardly rises.
 */
export function ashore(lift: number, above: number): number {
  if (above <= 0) return 0;
  return Math.max(lift * smoothstep(0, INLAND.from, above), -0.85 * above);
}

/** The same as a change of the ground that `Terrain` can take. */
export function changeOf(
  worn: WornLand,
  frame: SiteFrame,
  { radius, sea }: Pick<Look, 'radius' | 'sea'>,
): (d: Vector, spacing: number, above: number) => number {
  // The map knows a place only as well as its cells, and nothing but a tide may move the edge of the sea.
  return (d, spacing, above) => {
    const lift = wornLift(worn, frame, radius, d, spacing);
    return sea.kind === 'none' ? lift : ashore(lift, above);
  };
}

/** Meters by which the land at a place has been worn down or filled up, as wide as a mesh there can show. */
export function wornLift(
  { halves, lifts }: WornLand,
  frame: SiteFrame,
  radius: number,
  d: Vector,
  spacing: number,
): number {
  const place = placeOnMap(frame, radius, d);
  if (!place) return 0;
  const [x, z] = place;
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

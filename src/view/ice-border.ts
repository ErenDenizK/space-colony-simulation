/**
 * Where ice can float at a shore, for the processor.
 *
 * The climate says how much of the sea freezes, and noise moves that border by kilometers and
 * breaks it into floes. This noise is the same in every picture. So what it does at a place can be known
 * before anything is drawn, and a shore where it never brings ice gets the shorter program. Whatever is
 * left out here would be missing in the picture, so every step of this errs toward ice.
 */

import { climateAt, type ClimateLook } from './look.ts';
import { canFreeze } from './open-sea.ts';
import { noiseBlock, NOISE_SIDE } from './patterns.ts';
import type { SiteFrame } from './terrain.ts';
import type { TerrainMeshData, TerrainPatch } from './terrain-mesh.ts';

/**
 * The readings of the noise in `climateAt` and `iceOnSea` of the shaders: how many meters its block
 * covers, which of its four numbers is read, and what that is worth. The first two move the border along
 * the axis of the planet, the others make floes. A test compares them with the text of the shaders.
 */
export const ICE_NOISE = {
  border: [
    { meters: 21000, channel: 0, worth: 0.16 },
    { meters: 5200, channel: 1, worth: 0.05 },
  ],
  floes: [
    { meters: 7400, channel: 2, worth: 0.6 },
    { meters: 1900, channel: 2, worth: 0.4 },
  ],
} as const;
/** Share of ice = the climate times the first, minus the second, plus the floes times the third. */
export const ICE_SHARE = { climate: 1.3, off: 0.15, floes: 0.5, from: 0.42 } as const;

/**
 * The ground is looked at in boxes of so many meters, each one a little wider than that. Most of it needs no
 * closer look than one box for `many` of them along each side.
 */
const BOX = { side: 64, edge: 8, many: 4 };
/** A triangle that is wider than so many boxes is taken to have the worst of the noise. */
const WIDEST = 8;
/** The card mixes and shrinks the noise in steps of a 255th, and is a few of them off. */
const NOISE_OFF = 3 / 255;
/** The card reads the climate from a table. So far that is off along the axis, by its steps and at the poles, and in its values. */
const TABLE_OFF = { along: 0.012, share: 1 / 255 };

type Reading = (typeof ICE_NOISE)['border' | 'floes'][number];
type Range = [least: number, most: number];

/** One size of the block of noise. Each has half as many texels along a side as the one before. */
interface Copy {
  side: number;
  data: Uint8Array | Float32Array;
}

let copies: Copy[] | null = null;
/** All sizes, as the card makes them. From afar and along the ground it reads the smaller ones. */
function allCopies(): Copy[] {
  if (copies) return copies;
  copies = [{ side: NOISE_SIDE, data: noiseBlock() }];
  for (let { side, data } = copies[0]!; side > 1; { side, data } = copies.at(-1)!) {
    const half = side / 2;
    const next = new Float32Array(half ** 3 * 4);
    for (let at = 0; at < side ** 3; at += 1) {
      const [x, y, z] = [at % side, Math.floor(at / side) % side, Math.floor(at / side ** 2)];
      const to = ((z >> 1) * half + (y >> 1)) * half + (x >> 1);
      for (let c = 0; c < 4; c += 1) next[to * 4 + c]! += data[at * 4 + c]! / 8;
    }
    copies.push({ side: half, data: next });
  }
  return copies;
}

/** The least and the most that the card can read from one copy anywhere in a box, from 0 to 1. */
function rangeIn(
  { side, data }: Copy,
  { meters, channel }: Reading,
  from: readonly number[],
  to: readonly number[],
): Range {
  // Between texels, the mix runs straight along each axis. So its ends lie at texels or at the sides.
  const stops = from.map((start, axis) => {
    const low = (start / meters) * side - 0.5;
    const high = Math.min((to[axis]! / meters) * side - 0.5, low + side);
    const found = [low];
    for (let texel = Math.floor(low) + 1; texel < high; texel += 1) found.push(texel);
    return [...found, high];
  }) as [number[], number[], number[]];
  const last = side - 1;
  let least = Infinity;
  let most = -Infinity;
  for (const z of stops[2]) {
    const lowZ = Math.floor(z);
    for (const y of stops[1]) {
      const lowY = Math.floor(y);
      for (const x of stops[0]) {
        const lowX = Math.floor(x);
        const [partX, partY, partZ] = [x - lowX, y - lowY, z - lowZ];
        let sum = 0;
        for (let k = 0; k < 8; k += 1) {
          const [upX, upY, upZ] = [k & 1, (k >> 1) & 1, k >> 2];
          const weight =
            (upX ? partX : 1 - partX) * (upY ? partY : 1 - partY) * (upZ ? partZ : 1 - partZ);
          if (weight === 0) continue;
          const row = (((lowZ + upZ) & last) * side + ((lowY + upY) & last)) * side;
          sum += weight * data[(row + ((lowX + upX) & last)) * 4 + channel]!;
        }
        least = Math.min(least, sum);
        most = Math.max(most, sum);
      }
    }
  }
  return [least / 255 - NOISE_OFF, most / 255 + NOISE_OFF];
}

/** The most ice that the climate has between two places along the axis. */
function mostBetween(ice: readonly number[], from: number, to: number): number {
  const last = ice.length - 1;
  const on = (along: number): number => (along * 0.5 + 0.5) * last;
  let most = Math.max(climateAt(ice, from), climateAt(ice, to));
  for (let i = Math.max(Math.ceil(on(from)), 0); i <= Math.min(on(to), last); i += 1)
    most = Math.max(most, ice[i]!);
  return most + TABLE_OFF.share;
}

const isIce = (climate: number, floes: number): boolean =>
  climate * ICE_SHARE.climate - ICE_SHARE.off + (floes - 0.5) * ICE_SHARE.floes > ICE_SHARE.from;

/** Whether any pixel in a box could show ice, from any distance. The box lies along the planet's axes. */
function boxFreezes(
  ice: readonly number[],
  from: number[],
  to: number[],
  isWide: boolean,
): boolean {
  const middle = from.map((low, axis) => (low + to[axis]!) / 2) as [number, number, number];
  const away = Math.hypot(...middle);
  const half = Math.hypot(...from.map((low, axis) => (to[axis]! - low) / 2)) / away;
  const [south, north] = [-1, 1].map(
    (way) => middle[1] / away + way * (half + TABLE_OFF.along),
  ) as Range;
  const strays = ICE_NOISE.border.reduce((sum, { worth }) => sum + worth / 2, 0);
  const coldest = mostBetween(ice, south - strays, north + strays);
  if (!isIce(coldest, 1)) return false;
  if (isWide) return true;

  const all = allCopies();
  const smallest = all.length - 1;
  const known = new Map<Reading, Range[]>();
  /** All that one reading can be while the finest one lies between two sizes. */
  const between = (reading: Reading, size: number): Range => {
    // The card takes the copy whose texels are as wide as a pixel, so all readings change it together.
    const later = Math.log2(reading.meters / ICE_NOISE.floes[1].meters);
    const [low, high] = [size - later, size + 1 - later].map((at) => Math.max(at, 0)) as Range;
    const own = known.get(reading) ?? [];
    known.set(reading, own);
    let [least, most] = [Infinity, -Infinity];
    for (
      let i = Math.min(Math.floor(low), smallest);
      i <= Math.min(Math.ceil(high), smallest);
      i += 1
    ) {
      const range = (own[i] ??= rangeIn(all[i]!, reading, from, to));
      least = Math.min(least, range[0]);
      most = Math.max(most, range[1]);
    }
    return [least, most];
  };
  const [wide, narrow] = ICE_NOISE.border;
  const [large, small] = ICE_NOISE.floes;
  // Steps of half a size, so that a card that is a little off still falls into one of them.
  for (let size = 0; size < smallest + 4; size += 0.5) {
    const floes = between(large, size)[1] * large.worth + between(small, size)[1] * small.worth;
    if (!isIce(coldest, floes)) continue;
    const [a, b] = [between(wide, size), between(narrow, size)];
    const moved = [0, 1].map(
      (end) => (a[end]! - 0.5) * wide.worth + (b[end]! - 0.5) * narrow.worth,
    );
    if (isIce(mostBetween(ice, south + moved[0]!, north + moved[1]!), floes)) return true;
  }
  return false;
}

/** Whether ice can show anywhere on the shore in one patch of the ground. */
export function shoreFreezes(
  { positions, indices }: Pick<TerrainMeshData, 'positions' | 'indices'>,
  patch: TerrainPatch,
  { ice }: Pick<ClimateLook, 'ice'>,
  frame: SiteFrame,
): boolean {
  const [land, shore] = patch.kinds ?? [0, 0];
  if (shore === 0 || !canFreeze({ ice }, frame, patch)) return false;
  const { east, up, south, distance } = frame;
  /** Whether a box can freeze that begins at a cell and is so many boxes wide. */
  const known = new Map<string, boolean>();
  const isCold = (cells: readonly number[], wide: number): boolean => {
    const key = `${cells.join(' ')} ${wide}`;
    const before = known.get(key);
    if (before !== undefined) return before;
    const half = (wide * BOX.side) / 2 + BOX.edge;
    const [x, y, z] = cells.map((cell) => (cell + wide / 2) * BOX.side) as [number, number, number];
    const middle = [0, 1, 2].map((i) => east[i]! * x + up[i]! * (y + distance) + south[i]! * z);
    // Turned to the planet's axes, the box needs more room.
    const reach = [0, 1, 2].map(
      (i) => half * (Math.abs(east[i]!) + Math.abs(up[i]!) + Math.abs(south[i]!)),
    );
    const from = middle.map((value, i) => value - reach[i]!);
    const to = middle.map((value, i) => value + reach[i]!);
    const freezes = boxFreezes(ice, from, to, wide > WIDEST);
    known.set(key, freezes);
    return freezes;
  };
  const start = patch.start + land;
  const [low, high, around] = [
    [0, 0, 0],
    [0, 0, 0],
    [0, 0, 0],
  ];
  for (let at = start; at < start + shore; at += 3) {
    // As large as the triangle is along its widest side, in boxes.
    let wide = 1;
    let isInOne = true;
    for (let axis = 0; axis < 3; axis += 1) {
      const a = positions[indices[at]! * 3 + axis]!;
      const b = positions[indices[at + 1]! * 3 + axis]!;
      const c = positions[indices[at + 2]! * 3 + axis]!;
      low[axis] = Math.floor(Math.min(a, b, c) / BOX.side);
      high[axis] = Math.floor(Math.max(a, b, c) / BOX.side);
      wide = Math.max(wide, high[axis]! - low[axis]! + 1);
      around[axis] = Math.floor(low[axis]! / BOX.many) * BOX.many;
      isInOne &&= high[axis]! < around[axis]! + BOX.many;
    }
    if (isInOne && !isCold(around, BOX.many)) continue;
    if (isCold(low, wide)) return true;
  }
  return false;
}

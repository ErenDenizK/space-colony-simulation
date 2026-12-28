/**
 * How waves arrive at a shore.
 *
 * Out at sea, waves cross each other without order. Where the water gets shallow, only its depth
 * decides how fast they run, so they turn toward the land and line up. This file finds out how long
 * a wave from the open sea takes to each place. Lines of equal time are its crests.
 *
 * The waves are numbered, and each has a height of its own. The shader (`SURF` in `shaders/sea.ts`)
 * and `surfAt` here follow one formula, so whatever floats rides the wave that is drawn.
 */

import { TAU, clamp, lerp, smoothstep } from '../core/math.ts';

/** The land around a town as the shaders read it, and what the waves need to know about it. */
export interface Lay {
  /**
   * Row by row, four numbers for each place: height of the ground, height above the sea squeezed
   * into a small range, when waves arrive, and how much of their height does.
   */
  values: Float32Array<ArrayBuffer>;
  size: number;
  /** Half of the width that it covers, in meters. */
  half: number;
  /** How steeply the beach rises beside the water, in meters per meter. */
  beach: number;
  /** Waves per meter on the open sea, along x and z. The third number of each place is on top of it. */
  plane: readonly [number, number];
  /**
   * When waves arrive outside of the map, on top of the plane: the first number, and the second
   * times the root of the depth plus half a meter, down to a depth of `BEYOND_DEPTH`.
   */
  beyond: readonly [number, number];
}

/** Depth from which waves no longer feel the bed outside of the map, in meters. */
export const BEYOND_DEPTH = 25;
/** Share of the height of the waves that arrives outside of the map (invented). */
export const BEYOND_REACH = 0.8;

/** Heights above the sea are stored as h / (1 + |h| / range). See `coastAt` in the shaders. */
export const LAY_SEA_RANGE = 3;

export function squeezed(aboveSea: number): number {
  return aboveSea / (1 + Math.abs(aboveSea) / LAY_SEA_RANGE);
}

function unsqueezed(value: number): number {
  const held = clamp(value, -2.92, 2.92);
  return held / (1 - Math.abs(held) / LAY_SEA_RANGE);
}

/** What makes the waves that arrive. */
export interface Arriving {
  /** Direction in which the waves travel on the open sea, as an angle around y. */
  heading: number;
  gravity: number;
  /** Seconds between two waves. */
  period: number;
}

/** Depth that a wave brings along, so that it still runs where there was hardly any. In meters. */
const OWN_DEPTH = 0.5;

/**
 * Speed of a wave over water of some depth, in meters per second (Fenton and McKee 1990, an
 * approximation of the linear theory, from memory).
 */
export function waveSpeed(depth: number, { gravity, period }: Arriving): number {
  const turn = TAU / period;
  const deep = (turn * turn * (Math.max(depth, 0) + OWN_DEPTH)) / gravity;
  return (gravity / turn) * Math.pow(Math.tanh(Math.pow(deep, 0.75)), 2 / 3);
}

/** A list from which the smallest key comes out first. */
class Queue {
  private readonly keys: number[] = [];
  private readonly items: number[] = [];

  get size(): number {
    return this.items.length;
  }

  push(key: number, item: number): void {
    const { keys, items } = this;
    let at = items.length;
    while (at > 0) {
      const above = (at - 1) >> 1;
      if (keys[above]! <= key) break;
      keys[at] = keys[above]!;
      items[at] = items[above]!;
      at = above;
    }
    keys[at] = key;
    items[at] = item;
  }

  pop(): number {
    const { keys, items } = this;
    const first = items[0]!;
    const key = keys.pop()!;
    const item = items.pop()!;
    const length = items.length;
    if (length === 0) return first;
    let at = 0;
    for (let below = 1; below < length; below = at * 2 + 1) {
      if (below + 1 < length && keys[below + 1]! < keys[below]!) below += 1;
      if (keys[below]! >= key) break;
      keys[at] = keys[below]!;
      items[at] = items[below]!;
      at = below;
    }
    keys[at] = key;
    items[at] = item;
    return first;
  }
}

/** Share of a wave's height that is left when it has turned this far away from its old way. */
function keptAfterTurn(cosine: number): number {
  // Waves reach into the shelter of a headland, but only weakly (a rough fit, invented).
  return 0.08 + 0.92 * smoothstep(-0.5, 0.6, cosine);
}

/**
 * Which places can see the open sea, looking against the waves, from 0 to 1. The edge of a shadow
 * gets wider with the distance from the headland that casts it.
 */
function seenFromSea(depths: Float32Array, size: number, heading: number): Float32Array {
  const [x, z] = [Math.sin(heading), Math.cos(heading)];
  const seen = new Float32Array(size * size);
  const alongX = Math.abs(x) >= Math.abs(z);
  const [main, side] = alongX ? [x, z] : [z, x];
  const back = side / Math.abs(main);
  const at = (step: number, lane: number): number =>
    alongX ? lane * size + step : step * size + lane;
  for (let k = 0; k < size; k += 1) {
    const step = main > 0 ? k : size - 1 - k;
    const before = main > 0 ? step - 1 : step + 1;
    for (let lane = 0; lane < size; lane += 1) {
      if (depths[at(step, lane)]! <= 0) continue;
      const from = lane - back;
      const low = Math.floor(from);
      const look = (other: number): number =>
        k === 0 || other < 0 || other >= size ? 1 : seen[at(before, other)]!;
      seen[at(step, lane)] = look(low) * (1 - from + low) + look(low + 1) * (from - low);
    }
  }
  return seen;
}

/** When waves arrive at each place of a grid, in waves, and the share of their height that does. */
export interface Arrivals {
  time: Float32Array;
  reach: Float32Array;
}

/**
 * Sends waves over a square grid of depths, in meters, where land is below 0. Every place gets the
 * time of the first wave that can reach it (fast marching, after Sethian 1996). On land, the time
 * of the nearest water goes on, for the waves that run up there.
 */
export function sendWaves(
  depths: Float32Array,
  size: number,
  step: number,
  arriving: Arriving,
): Arrivals {
  const { heading, gravity, period } = arriving;
  const [aheadX, aheadZ] = [Math.sin(heading), Math.cos(heading)];
  const deep = (gravity * period) / TAU;
  const time = new Float32Array(size * size).fill(Infinity);
  const reach = new Float32Array(size * size);
  const done = new Uint8Array(size * size);
  const queue = new Queue();
  const seen = seenFromSea(depths, size, heading);
  const plane = (i: number, row: number): number =>
    (((i + 0.5 - size / 2) * aheadX + (row + 0.5 - size / 2) * aheadZ) * step) / deep / period;

  // The open sea begins at the edges that the waves come over.
  for (const least of [10, 4, 1]) {
    for (let k = 0; k < size; k += 1)
      for (const [i, row, inward] of [
        [0, k, aheadX],
        [size - 1, k, -aheadX],
        [k, 0, aheadZ],
        [k, size - 1, -aheadZ],
      ] as const) {
        const at = row * size + i;
        if (inward < 0.05 || depths[at]! < least) continue;
        time[at] = plane(i, row);
        reach[at] = 1;
        queue.push(time[at]!, at);
      }
    if (queue.size > 0) break;
  }

  /** The earlier of two neighbors on a line, or none. */
  const earlier = (at: number, i: number, stride: number): number => {
    const low = i > 0 && done[at - stride] ? at - stride : -1;
    const high = i < size - 1 && done[at + stride] ? at + stride : -1;
    if (low < 0 || high < 0) return low < 0 ? high : low;
    return time[low]! <= time[high]! ? low : high;
  };
  const spread = (wants: (at: number) => boolean, costAt: (at: number) => number): void => {
    while (queue.size > 0) {
      const from = queue.pop();
      if (done[from]) continue;
      done[from] = 1;
      const [fromI, fromRow] = [from % size, Math.floor(from / size)];
      for (const [di, dRow] of [
        [1, 0],
        [-1, 0],
        [0, 1],
        [0, -1],
      ] as const) {
        const [i, row] = [fromI + di, fromRow + dRow];
        if (i < 0 || row < 0 || i >= size || row >= size) continue;
        const at = row * size + i;
        if (done[at] || !wants(at)) continue;
        const cost = costAt(at);
        const [a, b] = [earlier(at, i, 1), earlier(at, row, size)];
        const [ta, tb] = [a < 0 ? Infinity : time[a]!, b < 0 ? Infinity : time[b]!];
        // Two neighbors tell the direction of the wave, unless one of them is too late.
        const gap = ta - tb;
        const both = Math.abs(gap) < cost;
        const value = both
          ? (ta + tb + Math.sqrt(2 * cost * cost - gap * gap)) / 2
          : Math.min(ta, tb) + cost;
        if (value >= time[at]!) continue;
        time[at] = value;
        const [ga, gb] = [both || ta < tb ? value - ta : 0, both || tb <= ta ? value - tb : 0];
        const way = Math.hypot(ga, gb) || 1;
        const x = a < 0 ? 0 : (a < at ? ga : -ga) / way;
        const z = b < 0 ? 0 : (b < at ? gb : -gb) / way;
        const brought =
          ((a < 0 ? 0 : reach[a]! * ga) + (b < 0 ? 0 : reach[b]! * gb)) / Math.max(ga + gb, 1e-9);
        reach[at] = Math.min(brought, keptAfterTurn(x * aheadX + z * aheadZ));
        queue.push(value, at);
      }
    }
  };
  spread(
    (at) => depths[at]! > 0,
    (at) => step / waveSpeed(depths[at]!, arriving) / period,
  );
  // Behind a headland only what bends around it is left (the share is invented).
  for (let at = 0; at < reach.length; at += 1)
    reach[at] = reach[at]! * (0.3 + 0.7 * smoothstep(0, 0.6, seen[at]!));
  extendOntoLand(time, reach, done, size, Math.ceil(LAND_REACH_METERS / step));
  for (let at = 0; at < time.length; at += 1) if (time[at] === Infinity) time[at] = 0;
  return { time, reach };
}

/** How far onto land the time of the nearest water is known, in meters. */
const LAND_REACH_METERS = 90;

/** Rings of land around the water take over the mean of the places beside them that are known. */
function extendOntoLand(
  time: Float32Array,
  reach: Float32Array,
  done: Uint8Array,
  size: number,
  rings: number,
): void {
  let edge: number[] = [];
  for (let at = 0; at < done.length; at += 1) if (done[at]) edge.push(at);
  for (let ring = 0; ring < rings; ring += 1) {
    const next: number[] = [];
    const sums = new Map<number, [number, number, number]>();
    for (const from of edge) {
      const [i, row] = [from % size, Math.floor(from / size)];
      for (let dRow = -1; dRow <= 1; dRow += 1)
        for (let di = -1; di <= 1; di += 1) {
          const [toI, toRow] = [i + di, row + dRow];
          if (toI < 0 || toRow < 0 || toI >= size || toRow >= size) continue;
          const to = toRow * size + toI;
          if (done[to]) continue;
          const sum = sums.get(to) ?? [0, 0, 0];
          const weight = di === 0 || dRow === 0 ? 1 : 0.5;
          sum[0] += time[from]! * weight;
          sum[1] += reach[from]! * weight;
          sum[2] += weight;
          sums.set(to, sum);
        }
    }
    for (const [to, [t, r, weight]] of sums) {
      time[to] = t / weight;
      reach[to] = r / weight;
      done[to] = 1;
      next.push(to);
    }
    edge = next;
  }
}

/** The land and the sea around a place, from their heights in meters, row by row. */
export function layOf(
  ground: Float32Array,
  aboveSea: Float32Array,
  size: number,
  half: number,
  arriving: Arriving | null,
): Lay {
  const values = new Float32Array(size * size * 4);
  const step = (2 * half) / size;
  for (let at = 0; at < size * size; at += 1) {
    values[at * 4] = ground[at]!;
    values[at * 4 + 1] = squeezed(aboveSea[at]!);
  }
  if (!arriving) return { values, size, half, beach: 0.06, plane: [0, 0], beyond: [0, 0] };
  const { time, reach } = sendWaves(
    aboveSea.map((height) => -height),
    size,
    step,
    arriving,
  );
  const deep = (arriving.gravity * arriving.period) / TAU;
  const plane = [
    Math.sin(arriving.heading) / deep / arriving.period,
    Math.cos(arriving.heading) / deep / arriving.period,
  ] as const;
  // Waves reach the beach of the town at the beginning of their count.
  let first = 0;
  let nearest = Infinity;
  for (let at = 0; at < size * size; at += 1) {
    if (Math.abs(aboveSea[at]!) > 0.6 || reach[at]! < 0.3) continue;
    const away = Math.hypot((at % size) - size / 2, Math.floor(at / size) - size / 2);
    if (away >= nearest) continue;
    nearest = away;
    first = time[at]!;
  }
  for (let row = 0; row < size; row += 1)
    for (let i = 0; i < size; i += 1) {
      const at = row * size + i;
      const x = (i + 0.5 - size / 2) * step;
      const z = (row + 0.5 - size / 2) * step;
      // What a straight march over deep water does not explain is a small number.
      values[at * 4 + 2] = time[at]! - first - plane[0] * x - plane[1] * z;
      values[at * 4 + 3] = reach[at]!;
    }
  const beyond = delayByDepth(values, aboveSea);
  return { values, size, half, beach: beachSlope(aboveSea, size, step), plane, beyond };
}

/** The line that tells best how much later waves arrive over shallow water, from all of the map. */
function delayByDepth(values: Float32Array, aboveSea: Float32Array): [number, number] {
  let [count, x, y, xx, xy] = [0, 0, 0, 0, 0];
  for (let at = 0; at < aboveSea.length; at += 1) {
    const depth = -aboveSea[at]!;
    if (depth <= 0 || depth > BEYOND_DEPTH || values[at * 4 + 3]! < 0.6) continue;
    const [root, delay] = [Math.sqrt(depth + 0.5), values[at * 4 + 2]!];
    count += 1;
    x += root;
    y += delay;
    xx += root * root;
    xy += root * delay;
  }
  const spread = count * xx - x * x;
  if (spread < 1e-3) return [0, -1];
  const slope = Math.min((count * xy - x * y) / spread, -0.2);
  return [(y - slope * x) / count, slope];
}

/** How steeply the ground rises over the first meters beside the water, the middle of all places. */
function beachSlope(aboveSea: Float32Array, size: number, step: number): number {
  const slopes: number[] = [];
  for (let row = 1; row < size - 1; row += 1)
    for (let i = 1; i < size - 1; i += 1) {
      const at = row * size + i;
      const height = aboveSea[at]!;
      if (height < 0.1 || height > 1.2) continue;
      const across = aboveSea[at + 1]! - aboveSea[at - 1]!;
      const along = aboveSea[at + size]! - aboveSea[at - size]!;
      slopes.push(Math.hypot(across, along) / (2 * step));
    }
  if (slopes.length === 0) return 0.06;
  slopes.sort((a, b) => a - b);
  return clamp(slopes[slopes.length >> 1]!, 0.02, 0.4);
}

/** Depth or height, time, and share of the waves at a place near the settlement. */
export interface Coast {
  /** Above the still sea, in meters. */
  sea: number;
  /** In waves, later toward the shore. */
  arrival: number;
  reach: number;
}

/** Reads the map between its places. Null near its rim, where the picture turns to less exact waves. */
export function coastAt({ values, size, half, plane }: Lay, x: number, z: number): Coast | null {
  if (Math.max(Math.abs(x), Math.abs(z)) >= half * 0.8) return null;
  const u = ((x / half) * 0.5 + 0.5) * size - 0.5;
  const v = ((z / half) * 0.5 + 0.5) * size - 0.5;
  const i = clamp(Math.floor(u), 0, size - 2);
  const row = clamp(Math.floor(v), 0, size - 2);
  const read = (channel: number): number => {
    const at = (di: number, dRow: number): number =>
      values[((row + dRow) * size + i + di) * 4 + channel]!;
    const [a, b] = [u - i, v - row];
    return (at(0, 0) * (1 - a) + at(1, 0) * a) * (1 - b) + (at(0, 1) * (1 - a) + at(1, 1) * a) * b;
  };
  return {
    sea: unsqueezed(read(1)),
    arrival: read(2) + plane[0] * x + plane[1] * z,
    reach: read(3),
  };
}

/** Weights of a cubic B-spline for the four places around a place, `share` of the way past the second. */
function splineAt(share: number): [number, number, number, number] {
  const left = 1 - share;
  return [
    (left * left * left) / 6,
    (4 - 6 * share * share + 3 * share * share * share) / 6,
    (4 - 6 * left * left + 3 * left * left * left) / 6,
    (share * share * share) / 6,
  ];
}

/**
 * Height above the still sea as the shaders find it (`coastAt` in `SURF`). They read the map more
 * smoothly than `coastAt` does here, and up to its rim, so beside a cliff the two are off by more
 * than a meter. `otherwise` is the height of the mesh, which takes over toward the rim.
 */
export function drawnHeight(
  { values, size, half }: Pick<Lay, 'values' | 'size' | 'half'>,
  x: number,
  z: number,
  otherwise: number,
): number {
  const rim = Math.max(Math.abs(x), Math.abs(z)) / half;
  if (rim >= 0.97) return otherwise;
  const u = ((x / half) * 0.5 + 0.5) * size - 0.5;
  const v = ((z / half) * 0.5 + 0.5) * size - 0.5;
  const [i, row] = [Math.floor(u), Math.floor(v)];
  const [across, along] = [splineAt(u - i), splineAt(v - row)];
  let sum = 0;
  for (let dRow = 0; dRow < 4; dRow += 1)
    for (let di = 0; di < 4; di += 1) {
      const from = clamp(row + dRow - 1, 0, size - 1) * size + clamp(i + di - 1, 0, size - 1);
      sum += values[from * 4 + 1]! * across[di]! * along[dRow]!;
    }
  return lerp(unsqueezed(sum), otherwise, smoothstep(0.8, 0.97, rim));
}

/** Waves are counted up to here, and then from 0 again. */
export const TRAIN_WAVES = 64;
/** Height of a wave over the depth of the water where it breaks (McCowan 1894). */
const BREAKING_SHARE = 0.8;
/** The water of a storm never climbs higher than this, or it would stand in the houses (invented). */
const HIGHEST_CLIMB_METERS = 1.7;
/** Rise of the water at the beach on a calm day. The rest of it is part of the still sea (invented). */
const USUAL_RISE_METERS = 0.08;

/** The surf under some weather, as the shader gets it. See the uniforms of `SURF`. */
export interface Surf {
  /** Moment in waves, height of the waves, what turns a height into a depth, depth where they break. */
  train: [number, number, number, number];
  /** Rise of the water, highest climb, time of a climb in waves, slope of the beach. */
  run: [number, number, number, number];
  /** Waves per meter on the open sea along x and z, seconds between two waves, root of gravity. */
  plane: [number, number, number, number];
}

/** How far waves run up a beach above the water that they have pushed there, in meters. */
function swashOf(height: number, length: number, beach: number): number {
  const root = Math.sqrt(height * length);
  // Steep waves on a flat beach have spent themselves before they arrive.
  const steep = smoothstep(
    0.2,
    0.45,
    beach / Math.sqrt(Math.max(height, 1e-6) / Math.max(length, 1e-6)),
  );
  return 0.5 * root * Math.sqrt(0.563 * beach * beach + 0.004) * steep + 0.034 * root * (1 - steep);
}

/**
 * How high above the still sea the waves of a storm reach on a beach of some slope, in meters. Only
 * one in fifty climbs higher (Stockdon and others 2006, from memory).
 */
export function runUp(height: number, length: number, beach: number): number {
  return 1.1 * (0.35 * beach * Math.sqrt(height * length) + swashOf(height, length, beach));
}

/** Depth in which the lowest waves of all break, in meters. */
const LEAST_BREAKS_METERS = 1e-3;

/**
 * The surf that waves of some height make. `length` is their length on the open sea, in meters.
 * `usual` is the height times the length on a calm day.
 *
 * How high the water climbs follows Stockdon and others 2006 (measured on ten beaches, from
 * memory): it grows with the root of height times length, and on steep beaches with their slope.
 */
export function surfOf(
  { gravity, period }: Omit<Arriving, 'heading'>,
  height: number,
  length: number,
  usual: number,
  { beach, plane }: Pick<Lay, 'beach' | 'plane'>,
): Surf {
  const deep = (gravity * period) / TAU;
  // A wave of height H breaks where 0.8 of the depth h is H (h₀ / h)^¼, by Green's law.
  const toDepth = Math.sqrt(deep / (2 * Math.sqrt(gravity))) / BREAKING_SHARE;
  const root = Math.sqrt(height * length);
  const more = 0.35 * beach * Math.max(root - Math.sqrt(usual), 0);
  const rise = Math.min(USUAL_RISE_METERS, 0.1 * beach * root) + more;
  const swash = swashOf(height, length, beach);
  const held = Math.min(1, HIGHEST_CLIMB_METERS / Math.max(rise + 1.2 * swash, 1e-6));
  const climb = Math.max(swash * held, 1e-3);
  return {
    // A sea without waves still needs a depth, because others divide by it.
    train: [0, height, toDepth, Math.max(Math.pow(height * toDepth, 0.8), LEAST_BREAKS_METERS)],
    run: [
      rise * held,
      climb,
      clamp((2 * Math.sqrt((2 * climb * 0.7) / gravity)) / beach / period, 0.7, 1.9),
      beach,
    ],
    plane: [plane[0], plane[1], period, Math.sqrt(gravity)],
  };
}

/** How high above the still sea the highest waves of this surf climb, in meters. */
export function highestClimb({ run }: Surf): number {
  return run[0] + 1.15 * run[1];
}

/** Moment of the surf in waves, counted from 0 to 64. */
export function trainAt(period: number, seconds: number): number {
  return (seconds / period) % TRAIN_WAVES;
}

const fraction = (value: number): number => value - Math.floor(value);
const numberOf = (n: number): number => ((n % TRAIN_WAVES) + TRAIN_WAVES) % TRAIN_WAVES;

/** Height of a wave of the train, in units of that of the sea, in the middle of all places. */
function usualTall(number: number): number {
  return (
    0.38 +
    0.36 * (0.5 + 0.5 * Math.cos(number * 0.8976)) +
    0.28 * (0.5 + 0.5 * Math.sin(number * 2.4 + 1))
  );
}

/** Along its crest, a wave is up to this share higher or lower. */
const SIDEWAYS = 0.34;

/** Height of a wave of the train at a place, in units of that of the sea. */
export function tallOf(n: number, x: number, z: number, { plane }: Surf): number {
  const number = numberOf(n);
  const along = (-x * plane[1] + z * plane[0]) / Math.max(Math.hypot(plane[0], plane[1]), 1e-6);
  const side =
    0.6 * Math.sin(along * 0.031 + number * 1.7) + 0.4 * Math.sin(along * 0.083 - number * 2.9);
  return usualTall(number) * (1 + SIDEWAYS * side);
}

/** Share of a wave in front of its crest, for a depth in units of the depth where it breaks. */
const frontOf = (r: number): number => 0.5 - 0.45 * smoothstep(2.6, 0.95, r);

/** Height of the wave that arrives, above the water without it. `rollAt` in the shader. */
export function rollAt(
  surf: Surf,
  x: number,
  z: number,
  depth: number,
  arrival: number,
  reach: number,
): number {
  const { train } = surf;
  const phase = train[0] - arrival + frontOf((1.4 * depth) / train[3]);
  const past = fraction(phase);
  const own = tallOf(Math.floor(phase), x, z, surf) * train[1] * reach;
  const breaks = Math.pow(own * train[2], 0.8) + 0.02;
  const r = depth / breaks;
  const broken = smoothstep(1.02, 0.8, r);
  const front = frontOf(r);
  const tall =
    0.8 * breaks * (r > 1 ? Math.pow(r, -0.25) : 0.08 + r * (0.55 + 0.37 * smoothstep(0.55, 1, r)));
  const sharp = 1 + 1.2 * smoothstep(5, 1.3, r) - 0.5 * broken;
  const turn = Math.PI * (past < front ? past / front : 1 + (past - front) / (1 - front));
  const body = Math.pow(0.5 - 0.5 * Math.cos(turn), sharp);
  const drop = 0.3 * Math.min(0.6 * train[1] * reach, 0.5 * depth);
  return (tall * body - drop) * smoothstep(4.5 * train[3], 1.7 * train[3], depth);
}

/** Rise of the still water toward the beach. `pushedUp` in the shader. */
export function pushedUp(surf: Surf, depth: number, reach: number): number {
  return surf.run[0] * reach * smoothstep(1.2 * surf.train[3], 0, depth);
}

/** How high above the still sea the water has climbed the beach. `climbAt` in the shader. */
export function climbAt(surf: Surf, x: number, z: number, arrival: number, reach: number): number {
  const { train, run, plane } = surf;
  const along = (-x * plane[1] + z * plane[0]) / Math.max(Math.hypot(plane[0], plane[1]), 1e-6);
  let highest = 0;
  for (let i = 0; i < 2; i += 1) {
    const phase = train[0] - arrival;
    const n = Math.floor(phase) - i;
    const share = (phase - n) / run[2];
    if (share >= 1) continue;
    const number = numberOf(n);
    const lobes =
      1 + LOBES * Math.sin(along * 0.31 + number * 2.3 + 1.7 * Math.sin(along * 0.12 + number));
    highest = Math.max(highest, tallOf(n, x, z, surf) * lobes * share * (1 - share) * 4);
  }
  return reach * (run[0] + run[1] * highest);
}

/** Lobes along the edge of the water add up to this share to the climb of a wave. */
const LOBES = 0.24;
/** The highest climb of any wave at any place, in units of the usual one. See `climbAt`. */
export const HIGHEST_SHARE =
  (1 + LOBES) *
  (1 + SIDEWAYS) *
  Math.max(...Array.from({ length: TRAIN_WAVES }, (_, number) => usualTall(number)));

/** How high the surf stands above the still sea, or how thick its sheet on the beach is. */
export function surfLift(surf: Surf, { sea, arrival, reach }: Coast, x: number, z: number): number {
  const depth = Math.max(-sea, 0);
  const pushed = pushedUp(surf, depth, reach);
  const level = pushed + rollAt(surf, x, z, depth + pushed, arrival, reach);
  if (sea <= 0) return level;
  const top = climbAt(surf, x, z, arrival, reach);
  return Math.max(level, 0) * clamp(1 - sea / Math.max(top, 1e-3), 0, 1);
}

/** Share of the waves of the open sea at a place. `freeSwell` in the shader. */
export function freeShare(surf: Surf, open: number, depth: number, coast: Coast | null): number {
  const free = smoothstep(0, open, depth);
  if (!coast) return free;
  const [, , , breaks] = surf.train;
  return free * coast.reach * (1 - 0.75 * smoothstep(4.5 * breaks, 1.7 * breaks, depth));
}

/**
 * Room on a deck. The works of a town are almost as long as a side of a raft, so each one looks for
 * a place where it hangs over no edge and stands in no neighbor, and people walk around it.
 *
 * All of this is flat and in meters to the right of the middle of a raft and ahead of it.
 */

import { RAFT_HALF } from './honeycomb.ts';

export type Flat = readonly [right: number, ahead: number];

/** The ground that a thing covers. Without `tilt`, its sides run along the two axes of the deck. */
export interface Spot {
  right: number;
  ahead: number;
  /** Direction in which its front looks, against that of the deck. */
  turn: number;
  wide: number;
  long: number;
  /** How far its sides are turned against those of the deck. */
  tilt?: number;
}

/** The two directions along the sides of a spot. */
function axesOf({ tilt = 0 }: Spot): readonly [Flat, Flat] {
  const [s, c] = [Math.sin(tilt), Math.cos(tilt)];
  return [
    [c, -s],
    [s, c],
  ];
}

/** How far a spot reaches from its middle in a direction, in meters. */
function reachOf(spot: Spot, [x, z]: Flat): number {
  const [a, b] = axesOf(spot);
  return (
    (Math.abs(a[0] * x + a[1] * z) * spot.wide) / 2 +
    (Math.abs(b[0] * x + b[1] * z) * spot.long) / 2
  );
}

/** Room that a building leaves for the rail and for whoever walks along it, in meters. */
const FROM_EDGE = 0.7;
/** Room between two buildings, in meters. */
const APART = 0.9;
/** Half the width of the free ways that cross in the middle of a deck, in meters. */
const WAY_HALF = 0.9;
/** How far from the middle a building looks for a place, and in which steps, in meters. */
const LOOKS = { far: 15, step: 0.6 };

const SIDES = Array.from({ length: 6 }, (_, side): Flat => {
  const angle = (side * Math.PI) / 3;
  return [Math.sin(angle), Math.cos(angle)];
});

/** How far a place lies out from the middle, toward the nearest side of the raft. */
export const outOf = (right: number, ahead: number): number =>
  Math.max(...SIDES.map(([s, c]) => right * s + ahead * c));

/** How far a spot reaches over the edge that buildings keep, in meters. */
export function overEdge(spot: Spot): number {
  let out = -Infinity;
  if (spot.tilt)
    for (const side of SIDES)
      out = Math.max(out, spot.right * side[0] + spot.ahead * side[1] + reachOf(spot, side));
  else {
    // The deck is alike on both sides of both axes, so the outermost corner tells.
    const [right, ahead] = [
      Math.abs(spot.right) + spot.wide / 2,
      Math.abs(spot.ahead) + spot.long / 2,
    ];
    out = Math.max(ahead, right * SIDES[1]![0] + ahead * SIDES[1]![1]);
  }
  return Math.max(0, out - (RAFT_HALF - FROM_EDGE));
}

/** How deep two spots stand in each other, in meters, with `room` between them. */
export function overlap(a: Spot, b: Spot, room = 0): number {
  if (!a.tilt && !b.tilt)
    return Math.max(
      0,
      Math.min(
        (a.wide + b.wide) / 2 + room - Math.abs(a.right - b.right),
        (a.long + b.long) / 2 + room - Math.abs(a.ahead - b.ahead),
      ),
    );
  const [x, z] = [a.right - b.right, a.ahead - b.ahead];
  // Most of them are far from each other, and circles around them tell that at once.
  const near = Math.hypot(a.wide, a.long) / 2 + Math.hypot(b.wide, b.long) / 2 + room;
  if (x * x + z * z >= near * near) return 0;
  let least = Infinity;
  // Two boxes stand apart if they do so along one of their sides.
  const [ta, tb] = [a.tilt ?? 0, b.tilt ?? 0];
  const [s, c] = [Math.abs(Math.sin(ta - tb)), Math.abs(Math.cos(ta - tb))];
  for (const [one, other, tilt] of [
    [a, b, ta],
    [b, a, tb],
  ] as const) {
    const [sin, cos] = [Math.sin(tilt), Math.cos(tilt)];
    const across = (one.wide + other.wide * c + other.long * s) / 2;
    const along = (one.long + other.wide * s + other.long * c) / 2;
    least = Math.min(
      least,
      across + room - Math.abs(x * cos - z * sin),
      along + room - Math.abs(x * sin + z * cos),
    );
    if (least <= 0) return 0;
  }
  return least;
}

/** How much of the free cross in the middle a spot covers, in meters. */
function onCross({ right, ahead, wide, long }: Spot): number {
  const [across, along] = [wide / 2 + WAY_HALF, long / 2 + WAY_HALF];
  /** One of the two ways: how far it lies beside the spot, and where along it the spot lies. */
  const covered = (off: number, middle: number, half: number, reach: number): number =>
    Math.abs(off) >= half
      ? 0
      : Math.max(0, Math.min(RAFT_HALF, middle + reach) - Math.max(-RAFT_HALF, middle - reach));
  return covered(right, ahead, across, along) + covered(ahead, right, along, across);
}

export interface Size {
  width: number;
  depth: number;
}

/** What a building may take of the room that it should leave, before it counts as crowded, in meters. */
const CLOSE = { edge: 0.45, apart: 0.3 };

/** Whether a building stands well: on its raft, and in no other one. */
export const isClear = (spot: Spot, others: readonly Spot[]): boolean =>
  overEdge(spot) <= CLOSE.edge && others.every((other) => overlap(spot, other, CLOSE.apart) === 0);

/**
 * Keeps the answers of a slow search in mind. A town that grows while somebody watches asks again
 * for everything that stands already, with the same plain values.
 */
export function remembering<Values extends readonly unknown[], Answer>(
  search: (...values: Values) => Answer,
): (...values: Values) => Answer {
  const answers = new Map<string, Answer>();
  return (...values) => {
    const key = JSON.stringify(values);
    const known = answers.get(key);
    if (known !== undefined) return known;
    if (answers.size >= 2000) answers.clear();
    const answer = search(...values);
    answers.set(key, answer);
    return answer;
  };
}

/** Every place of a grid at which a building of a size stands on the deck, lengthwise or across. */
function* placesOf({ width, depth }: Size, step: number): Generator<Spot> {
  const { far } = LOOKS;
  for (const [wide, long, isTurned] of [
    [width, depth, false],
    [depth, width, true],
  ] as const)
    for (let right = -far; right <= far; right += step)
      for (let ahead = -far; ahead <= far; ahead += step) {
        const turn = isTurned ? (right < 0 ? -1 : 1) * (Math.PI / 2) : ahead < 0 ? Math.PI : 0;
        const spot: Spot = { right, ahead, turn, wide, long };
        if (overEdge(spot) === 0) yield spot;
      }
}

/** The places of what decks keep room for, because many buildings ask for the same ones. */
const known = new Map<string, readonly Spot[]>();

/** The places that are still free for a building of a size, on a coarse grid. */
export function placesBeside(size: Size, others: readonly Spot[]): readonly Spot[] {
  const key = `${size.width} ${size.depth}`;
  const places = known.get(key) ?? [...placesOf(size, 2 * LOOKS.step)];
  known.set(key, places);
  return places.filter((spot) => others.every((other) => overlap(spot, other, APART) === 0));
}

/** Whether a building stands as far out as it can, along one side of the deck. */
export const isOutside = ({ right, ahead, turn, wide, long }: Spot): boolean =>
  overEdge({
    ...{ turn, wide, long },
    right: right + 2 * LOOKS.step * Math.sin(turn),
    ahead: ahead + 2 * LOOKS.step * Math.cos(turn),
  }) > 0;

/**
 * A place like that of `findSpot`, after which everything in `leaving` still finds room.
 * Null if there is none.
 */
export function findSpotBeside(
  size: Size,
  wish: Pick<Spot, 'right' | 'ahead' | 'turn'>,
  others: readonly Spot[],
  leaving: readonly (readonly Size[])[],
): Spot | null {
  const usual = findSpot(size, wish, others);
  const free = leaving.map((company) => company.map((one) => placesBeside(one, others)));
  const apart = (a: Spot, b: Spot): boolean => overlap(a, b, APART) === 0;
  const leaves = (spot: Spot): boolean =>
    free.every(([first = [], second]) =>
      first.some(
        (a) => apart(a, spot) && (!second || second.some((b) => apart(b, spot) && apart(a, b))),
      ),
    );
  if (isClear(usual, others) && leaves(usual)) return usual;
  const isLong = leaving.some((company) => company.length > 1);
  const ranked: [number, Spot][] = [];
  for (const spot of placesOf(size, LOOKS.step)) {
    if (others.some((other) => overlap(spot, other, APART) > 0)) continue;
    // Room for two more is left only beside a building at the edge, and all other trials take long.
    if (isLong && !isOutside(spot)) continue;
    const isTurned = spot.wide !== size.width;
    const away = (spot.right - wish.right) ** 2 + (spot.ahead - wish.ahead) ** 2;
    ranked.push([0.12 * away + (isTurned ? 3 : 0) + 0.5 * onCross(spot), spot]);
  }
  ranked.sort(([a], [b]) => a - b);
  const tried = isLong ? ranked.filter((_, i) => i % 4 === 0) : ranked;
  return tried.find(([, spot]) => leaves(spot))?.[1] ?? null;
}

/**
 * The best place for a building of a size near the one it wishes for. `others` stand there already
 * and stay where they are. Its front looks to the nearer edge.
 */
export function findSpot(
  size: Size,
  wish: Pick<Spot, 'right' | 'ahead' | 'turn'>,
  others: readonly Spot[],
): Spot {
  const cost = (spot: Spot): number => {
    let sum = 60 * overEdge(spot) ** 2;
    for (const other of others) sum += 45 * overlap(spot, other, APART) ** 2;
    return sum;
  };
  const first = { ...wish, wide: size.width, long: size.depth };
  if (cost(first) === 0) return first;
  let best = first;
  let least = Infinity;
  const { far, step } = LOOKS;
  for (const isTurned of [false, true]) {
    const [wide, long] = isTurned ? [size.depth, size.width] : [size.width, size.depth];
    for (let right = -far; right <= far; right += step)
      for (let ahead = -far; ahead <= far; ahead += step) {
        const away =
          0.12 * ((right - wish.right) ** 2 + (ahead - wish.ahead) ** 2) + (isTurned ? 3 : 0);
        if (away >= least) continue;
        const turn = isTurned ? (right < 0 ? -1 : 1) * (Math.PI / 2) : ahead < 0 ? Math.PI : 0;
        const spot: Spot = { right, ahead, turn, wide, long };
        const total = away + cost(spot) + 0.5 * onCross(spot);
        if (total < least) [best, least] = [spot, total];
      }
  }
  return best;
}

/** Cells of the grid on which people look for their way, and the size of each, in meters. */
const GRID = 57;
const CELL = 1;
const HALF_GRID = (GRID - 1) / 2;
/** Room that people leave between themselves and a wall, in meters. */
const ELBOW = 0.65;
/** From the edge of the deck to the way along the rail, in meters. */
const BESIDE_RAIL = 1.1;
/** A door may open close to another wall. One meter there counts as much as this many in the open. */
const TIGHT = 12;
/** How far a way may lie beside its straight parts, in meters. */
const STRAIGHT = 0.9;

/** Finds ways over one deck, around what stands there. */
export class DeckMap {
  /** 0 where people walk freely, 1 close to a wall or inside it, and 2 beside the deck. */
  private readonly blocked = new Uint8Array(GRID * GRID);
  /** Where all ways of this deck meet. */
  readonly hub: Flat;
  /** For each place, the next one on the way to the hub, once somebody has asked. */
  private next: Int32Array | null = null;

  constructor(spots: readonly Spot[]) {
    for (let at = 0; at < this.blocked.length; at += 1) {
      const [right, ahead] = this.placeOf(at);
      const isOff = outOf(right, ahead) > RAFT_HALF - BESIDE_RAIL;
      const isTight = spots.some((spot) => this.isIn(spot, right, ahead));
      this.blocked[at] = isOff ? 2 : isTight ? 1 : 0;
    }
    this.hub = this.placeOf(this.nearest(0, 0));
  }

  private isIn(spot: Spot, x: number, z: number): boolean {
    const [a, b] = axesOf(spot);
    const [dx, dz] = [x - spot.right, z - spot.ahead];
    return (
      Math.abs(dx * a[0] + dz * a[1]) < spot.wide / 2 + ELBOW &&
      Math.abs(dx * b[0] + dz * b[1]) < spot.long / 2 + ELBOW
    );
  }

  private placeOf(at: number): Flat {
    return [((at % GRID) - HALF_GRID) * CELL, (Math.floor(at / GRID) - HALF_GRID) * CELL];
  }

  /** The nearest place where people walk freely, or, with `tight`, where they can walk at all. */
  private nearest(right: number, ahead: number, tight = false): number {
    let [best, least] = [0, Infinity];
    for (let at = 0; at < this.blocked.length; at += 1) {
      if (this.blocked[at]! > (tight ? 1 : 0)) continue;
      const [x, z] = this.placeOf(at);
      const away = (x - right) ** 2 + (z - ahead) ** 2;
      if (away < least) [best, least] = [at, away];
    }
    return best;
  }

  /** Whether somebody can walk straight from one place to another. */
  private isOpen([ax, az]: Flat, [bx, bz]: Flat): boolean {
    const steps = Math.ceil(Math.hypot(bx - ax, bz - az) / (CELL / 2));
    for (let i = 0; i <= steps; i += 1) {
      const x = Math.round((ax + ((bx - ax) * i) / steps) / CELL) + HALF_GRID;
      const z = Math.round((az + ((bz - az) * i) / steps) / CELL) + HALF_GRID;
      if (this.blocked[z * GRID + x]) return false;
    }
    return true;
  }

  /** The way from a place to where all ways meet, without its first point. */
  toHub(right: number, ahead: number): Flat[] {
    this.next ??= this.search();
    const start = this.nearest(right, ahead, true);
    const goal = this.nearest(...this.hub);
    if (start !== goal && this.next[start] === -1) return [this.hub];
    const line: Flat[] = [];
    for (let at = start; at !== -1; at = this.next[at]!) line.push(this.placeOf(at));
    return this.straightened(line);
  }

  /** Finds the shortest way to the hub from everywhere. */
  private search(): Int32Array {
    const goal = this.nearest(...this.hub);
    const cost = new Float32Array(GRID * GRID).fill(Infinity);
    const from = new Int32Array(GRID * GRID).fill(-1);
    // From the middle outward, so that all ways fan out alike. Buckets of half a meter are enough.
    const buckets: number[][] = [[goal]];
    cost[goal] = 0;
    for (let bucket = 0; bucket < buckets.length; bucket += 1)
      for (const at of buckets[bucket] ?? []) {
        if (cost[at]! < bucket / 2 - 1e-6) continue;
        for (let k = 0; k < 9; k += 1) {
          const [dx, dz] = [(k % 3) - 1, Math.floor(k / 3) - 1];
          const next = at + dz * GRID + dx;
          if (k === 4 || this.blocked[next] === 2) continue;
          const total =
            cost[at]! + Math.hypot(dx, dz) * CELL * (this.blocked[next] === 1 ? TIGHT : 1);
          if (total >= cost[next]! - 1e-6) continue;
          cost[next] = total;
          from[next] = at;
          (buckets[Math.floor(total * 2)] ??= []).push(next);
        }
      }
    return from;
  }

  /** Leaves out every point that a straight line passes closely, as long as nothing is in its way. */
  private straightened(line: readonly Flat[]): Flat[] {
    if (line.length < 3) return [...line];
    const [a, b] = [line[0]!, line.at(-1)!];
    const long = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1;
    let [far, most] = [0, 0];
    line.forEach(([x, z], i) => {
      const off = Math.abs((x - a[0]) * (b[1] - a[1]) - (z - a[1]) * (b[0] - a[0])) / long;
      if (off > most) [far, most] = [i, off];
    });
    if (most <= STRAIGHT && this.isOpen(a, b)) return [a, b];
    if (far === 0) far = Math.floor(line.length / 2);
    return [
      ...this.straightened(line.slice(0, far + 1)),
      ...this.straightened(line.slice(far)).slice(1),
    ];
  }
}

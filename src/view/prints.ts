/**
 * Who has walked where, and every print that they have left near the eye.
 *
 * Where many go, no print can be told from another, and the ground itself shows the way (see
 * `trampled` in `settling.ts`). What this file adds are the last walks before the wind wipes them
 * out: those over the ways, those who step aside, and those who turn in front of a door.
 *
 * The prints are kept by fixed squares of the ground. A map that follows the eye finds most of them
 * there already, and a new way only lets the squares be done again that it comes to.
 */

import { clamp, lerp, smoothstep } from '../core/math.ts';
import type { Footing } from '../core/planet/footing.ts';
import { openKey, RandomStream } from '../core/random.ts';
import { doorstepOf } from './doors.ts';
import { objectModel } from './objects/catalog.ts';
import type { Placement } from './settlement.ts';
import { treadOf, WALKS_A_DAY } from './settling.ts';
import { wayNameOf, type Way } from './ways.ts';
import { pairOf } from './yards.ts';

/** Length of a step, half the distance between both feet, and half the length of a boot, in meters. */
const STEP = 0.66;
const ASIDE = 0.1;
const BOOT = 0.15;
/** Distance from the middle of a rover to its wheels. */
const WHEEL_ASIDE = 0.95;

/** Where people walked, or a single point on which they turned and waited. */
export interface Walk {
  /** Stays the same while the town changes around it. */
  key: string;
  points: readonly (readonly [number, number])[];
  /** Number of people whose prints are still there. */
  walkers: number;
  /** Half the width of the lane in which most of them stay, in meters. */
  spread: number;
  /** Whether a rover drove there too. */
  rover: boolean;
  /** How far time has wiped out what they left, from 0 to 1, because nobody comes any more. */
  faded: number;
}

/** Something that people still use, from 0 to 1, or that nobody uses any more. */
export interface InUse<T> {
  what: T;
  used: number;
}

/** So many walks over each other are all that an eye can tell apart. */
const MOST = 6;
/** So many steps are taken in front of a door for each walk through it that still shows. */
const TURNS = 4;
const MOST_TURNS = 26;

/** Tracks of rovers over each other that an eye can tell apart. */
const MOST_WHEELS = 4;

/**
 * The way of a rover out of a gate. It first drives so many meters straight ahead, until its load
 * is clear of the posts, and only then swings onto the way that feet have taken from the door.
 * It starts `from` meters before the door, or behind it where a rover fits through.
 */
function swung(points: Walk['points'], gate: number, from: number, ahead: number): Walk['points'] {
  const [x, z] = points[0]!;
  const out = (meters: number): readonly [number, number] => [
    x + Math.sin(gate) * meters,
    z + Math.cos(gate) * meters,
  ];
  const joins = points.findIndex(([toX, toZ]) => Math.hypot(toX - x, toZ - z) > 1.7 * ahead);
  return joins < 0 ? points : [out(from), out(ahead), ...points.slice(joins)];
}

/** All walks that have left prints which are still there. */
export function walksOf(
  homes: readonly InUse<Placement>[],
  ways: readonly InUse<Way>[],
  footing: Footing,
): Walk[] {
  const { walks: kept } = treadOf(footing);
  // Nobody breaks a new way through deep snow while there is an old one.
  const deep = smoothstep(60, 220, footing.sinkMillimeters);
  /** How many of so many walks have left something. Where it is less than one, luck decides. */
  const seen = (walks: number, most: number, random: RandomStream): number =>
    Math.min(Math.floor(walks + random.uniform()), most);
  // Steps are enough, or every day of a dying town would be drawn anew.
  const fadedOf = (used: number): number => Math.round((1 - used) * 8) / 8;

  const walks: Walk[] = [];
  for (const { what, used } of ways) {
    const { points, used: load, half, loads, gate } = what;
    const key = wayNameOf(what);
    const random = new RandomStream('walkers', key);
    const faded = fadedOf(used);
    walks.push({
      key,
      points,
      walkers: seen(kept * load, lerp(MOST, 4, deep), random),
      spread: Math.max(half, 0.4),
      rover: false,
      faded,
    });
    // At the gate of a hall, somebody has always just been there.
    const passes = seen((kept / WALKS_A_DAY) * loads, MOST_WHEELS, random);
    for (let i = 0; i < Math.max(passes, loads >= 1 ? 1 : 0); i += 1)
      walks.push({
        key: `wheels ${key} ${i}`,
        points:
          gate === null
            ? points
            : swung(points, gate, loads >= 1 ? -1 : 2.4, random.between(3.5, 7)),
        walkers: 0,
        spread: 0,
        rover: true,
        faded,
      });
  }
  for (const { what: p, used } of homes) {
    if (p.kind !== 'house') continue;
    const faded = fadedOf(used);
    const random = new RandomStream('errands', p.structure ?? 0);
    const { width, depth } = objectModel(p.kind, p.variant);
    const s = Math.sin(p.heading);
    const c = Math.cos(p.heading);
    const at = (x: number, z: number): [number, number] => [
      p.x + c * x + s * z,
      p.z - s * x + c * z,
    ];
    const w = width / 2;
    const d = depth / 2;
    const step = doorstepOf(p)!;
    const [stepX, stepZ] = [step.x - p.x, step.z - p.z];
    const [door, front] = [c * stepX - s * stepZ, s * stepX + c * stepZ];
    // The way around the house begins at the side where the door is.
    const side = door < 0 ? -1 : 1;
    // Some doors lie deeper than the rest of the front.
    const before = Math.max(front, d + 0.3);
    // Whoever lives here walks around the house and looks after its ropes and its skin.
    walks.push({
      key: `around ${p.structure}`,
      points: [
        at(door, front),
        at(0, before + random.between(0, 0.8)),
        at(-side * 3.1, before + random.between(-0.3, 0.8)),
        at(-side * (w + 1.8), d * 0.7),
        at(-side * (w + 2.1), -d * 0.6),
        at(-side * w * 0.4, -d - 1.9),
        at(side * (w + 1.9), -d * 0.8),
        at(side * (w + 1.7), d * 0.8),
        at(door, front + 0.4),
      ],
      walkers: seen(0.12 * kept, deep > 0.5 ? 1 : 2, random),
      spread: 0.3,
      rover: false,
      faded,
    });
    // Now and then somebody leaves the way to look at something and comes back.
    for (let i = 0; i < 3; i += 1) {
      const angle = random.between(-1.25, 1.25);
      const far = random.between(4, 12);
      const bend = random.between(-1.5, 1.5);
      const walkers = seen(0.12 * kept * (1 - 0.6 * deep), 1, random);
      if (i > 1 - deep) break;
      walks.push({
        key: `before ${p.structure} ${i}`,
        points: [
          at(door, front),
          at(door + Math.sin(angle) * far * 0.5 + bend, front + Math.cos(angle) * far * 0.5),
          at(door + Math.sin(angle) * far, front + Math.cos(angle) * far),
          at(door + Math.sin(angle) * far * 0.5 - bend, front + Math.cos(angle) * far * 0.45),
          at(door, front),
        ],
        walkers,
        spread: 0.3,
        rover: false,
        faded,
      });
    }
    walks.push({
      key: `step ${p.structure}`,
      points: [at(door, front)],
      walkers: seen(TURNS * kept, MOST_TURNS, random),
      spread: 0.42,
      rover: false,
      faded,
    });
  }
  return walks;
}

/** Rounds the corners of a line. */
function rounded(points: Walk['points']): [number, number][] {
  let line = points.map((p): [number, number] => [p[0], p[1]]);
  for (let round = 0; round < 2 && line.length > 1; round += 1) {
    const next: [number, number][] = [line[0]!];
    for (let i = 0; i + 1 < line.length; i += 1) {
      const [ax, az] = line[i]!;
      const [bx, bz] = line[i + 1]!;
      next.push(
        [ax * 0.75 + bx * 0.25, az * 0.75 + bz * 0.25],
        [ax * 0.25 + bx * 0.75, az * 0.25 + bz * 0.75],
      );
    }
    next.push(line[line.length - 1]!);
    line = next;
  }
  return line;
}

export interface Prints {
  /** Place in x and z, direction, and half the length of each print. */
  spots: Float32Array;
  /**
   * 1 or more for a left boot, -1 or less for a right one, and 0 for a wheel: what is beyond 1 says
   * how far the foot turned on the ground. Then its depth in meters, its age from 0 to 1, and a
   * number that differs for each, or for wheels the place along the track.
   */
  presses: Float32Array;
}

/** Middle of a tile along x and z, and half its width. */
export interface Tile {
  x: number;
  y: number;
  z: number;
}

/** Half a print, and how far feet and wheels sway, in meters. */
const SWAY = 1.5;
/** Nobody strays farther from a way than this many times its spread. */
const FARTHEST_STRAY = 3;
/** How far a rover strays from a way, as a standard deviation in meters. */
const ROVER_SPREAD = 0.4;

/** How far a random line beside a way lies from it. */
const strayOf = (random: RandomStream, spread: number, most = FARTHEST_STRAY * spread): number =>
  clamp(random.normal(0, spread), -most, most);

const leavesNothing = ({ walkers, rover }: Walk): boolean => walkers === 0 && !rover;
/** How far beside its line a walk may leave prints, in meters. */
const besideOf = ({ spread, rover }: Walk): number =>
  Math.max(FARTHEST_STRAY * spread, rover ? WHEEL_ASIDE + FARTHEST_STRAY * ROVER_SPREAD : 0) + SWAY;

/**
 * Whether any print of a walk may lie in a tile. A rounded corner stays in the box around itself and
 * the corners beside it, and a long way comes to few tiles of all that lie in the box around it.
 */
export function comesTo(walk: Walk, tile: Tile): boolean {
  if (leavesNothing(walk)) return false;
  const { points } = walk;
  const reach = tile.z + besideOf(walk);
  for (let i = 0; i < Math.max(points.length - 2, 1); i += 1) {
    const corners = points.slice(i, i + 3);
    const isBeside = (side: 0 | 1, middle: number): boolean =>
      corners.every((corner) => corner[side] - middle > reach) ||
      corners.every((corner) => corner[side] - middle < -reach);
    if (!isBeside(0, tile.x) && !isBeside(1, tile.y)) return true;
  }
  return false;
}

/**
 * Goes along a line with even steps. `each` also gets the direction, the meters so far, and the
 * number of the step. Stretches of which no place `isNear` are counted and not walked, because most
 * ways lead far beyond a tile.
 */
function along(
  line: readonly [number, number][],
  step: number,
  isNear: (x: number, z: number, more: number) => boolean,
  each: (x: number, z: number, heading: number, at: number, count: number) => void,
): void {
  let ahead = 0;
  let gone = 0;
  let count = 0;
  for (let i = 0; i + 1 < line.length; i += 1) {
    const [ax, az] = line[i]!;
    const [bx, bz] = line[i + 1]!;
    const length = Math.hypot(bx - ax, bz - az);
    if (length < 1e-4) continue;
    const steps = Math.max(Math.ceil((length - ahead) / step), 0);
    if (steps > 0 && isNear((ax + bx) / 2, (az + bz) / 2, length / 2)) {
      const heading = Math.atan2(bx - ax, bz - az);
      for (let k = 0; k < steps; k += 1) {
        const t = ahead + k * step;
        const share = t / length;
        each(ax + (bx - ax) * share, az + (bz - az) * share, heading, gone + t, count + k);
      }
    }
    count += steps;
    ahead += steps * step - length;
    gone += length;
  }
}

/** How deep a boot is drawn into this ground at most, in meters. The map only bends the light. */
const DEEPEST = 0.07;

/** Side of the squares by which prints are kept, in meters. */
const SQUARE = 16;
/** People are followed over so many squares on each side at once, because most of them go on. */
const BLOCK = 4;
/** More squares than this are not kept once nobody has asked for them for the longest time. */
const MOST_SQUARES = 900;

/** What one person or one rover has left in a square, step after step. */
interface Track {
  walk: Walk;
  /** The place of the walk in the list of all. */
  row: number;
  /** Which of the tracks of this walk it is. */
  number: number;
  /** From 0 to 1, or more for wheels, over which everybody has walked since. */
  age: number;
  /** Where its prints begin in the list, and how many there are. */
  from: number;
  count: number;
}

/** The prints in a square, the oldest first, because a later one wipes out what lies under it. */
export interface Square extends Prints {
  /** Everything that has changed since then is still missing. See `Tracks.revision`. */
  readonly version: number;
  readonly tracks: readonly Track[];
  /** Everybody who comes here, also those who happen to leave nothing. */
  readonly walks: ReadonlySet<Walk>;
}

/** Prints of a square as somebody finds them. */
interface Found {
  spots: number[];
  presses: number[];
  tracks: Track[];
}

/** Middle and half the width of a tile, as its first and last columns and rows of squares. */
interface Range {
  low: readonly [number, number];
  high: readonly [number, number];
}

const squareAt = (meters: number): number => Math.floor(meters / SQUARE);

/** A print just outside of a tile reaches into it. */
const rangeOf = ({ x, y, z }: Tile): Range => ({
  low: [squareAt(x - z - 1), squareAt(y - z - 1)],
  high: [squareAt(x + z + 1), squareAt(y + z + 1)],
});

function* squaresIn({ low, high }: Range): Generator<readonly [i: number, k: number]> {
  for (let i = low[0]; i <= high[0]; i += 1)
    for (let k = low[1]; k <= high[1]; k += 1) yield [i, k];
}

/** The squares that a walk comes to. `comesTo` says the same for a tile. */
function squaresOf(walk: Walk): Set<number> {
  const found = new Set<number>();
  if (walk.faded >= 1 || leavesNothing(walk)) return found;
  const { points } = walk;
  const reach = besideOf(walk);
  for (let i = 0; i < Math.max(points.length - 2, 1); i += 1) {
    let [minX, minZ, maxX, maxZ] = [Infinity, Infinity, -Infinity, -Infinity];
    for (let k = i; k < Math.min(i + 3, points.length); k += 1) {
      const [x, z] = points[k]!;
      [minX, minZ] = [Math.min(minX, x), Math.min(minZ, z)];
      [maxX, maxZ] = [Math.max(maxX, x), Math.max(maxZ, z)];
    }
    for (let a = squareAt(minX - reach); a <= squareAt(maxX + reach); a += 1)
      for (let b = squareAt(minZ - reach); b <= squareAt(maxZ + reach); b += 1)
        found.add(pairOf(a, b));
  }
  return found;
}

/** All prints of a town, as far as anybody has looked for them. */
export class Tracks {
  /** Grows whenever a walk or a square has changed. */
  revision = 0;
  private footing: Footing | null = null;
  /** The walks by name, with their row in the list and the squares that they come to. */
  private walks = new Map<string, { walk: Walk; row: number; squares: ReadonlySet<number> }>();
  /** The names of the walks that come to each square, and when they have changed the last time. */
  private readonly comers = new Map<number, Set<string>>();
  private readonly changed = new Map<number, number>();
  private readonly squares = new Map<number, Square>();
  private dropped: Square[] = [];

  /**
   * Takes all walks there are now. Returns those that have changed, as they were and as they are, or
   * null if everything has.
   */
  setWalks(walks: readonly Walk[], footing: Footing): Walk[] | null {
    const isOther = footing !== this.footing;
    if (isOther) this.forget();
    this.footing = footing;
    this.revision += 1;
    const before = this.walks;
    this.walks = new Map();
    const changed: Walk[] = [];
    const come: [name: string, squares: ReadonlySet<number>][] = [];
    walks.forEach((walk, row) => {
      // Two ways between the same ends can be equally long.
      let name = walk.key;
      while (this.walks.has(name)) name += '+';
      const old = before.get(name);
      if (old && isSameWalk(old.walk, walk)) {
        old.row = row;
        this.walks.set(name, old);
        before.delete(name);
        return;
      }
      const squares = squaresOf(walk);
      changed.push(walk);
      come.push([name, squares]);
      this.walks.set(name, { walk, row, squares });
    });
    for (const [name, { walk, squares }] of before) {
      changed.push(walk);
      for (const square of squares) {
        this.comers.get(square)!.delete(name);
        this.changed.set(square, this.revision);
      }
    }
    for (const [name, squares] of come)
      for (const square of squares) {
        const there = this.comers.get(square);
        if (there) there.add(name);
        else this.comers.set(square, new Set([name]));
        this.changed.set(square, this.revision);
      }
    return isOther ? null : changed;
  }

  private forget(): void {
    this.dropped.push(...this.squares.values());
    for (const known of [this.walks, this.comers, this.changed, this.squares]) known.clear();
  }

  /** Whether all prints in a tile are there, and none that are gone. */
  isWhole(tile: Tile): boolean {
    for (const at of squaresIn(rangeOf(tile))) if (!this.isDone(pairOf(...at))) return false;
    return true;
  }

  private isDone(square: number): boolean {
    return (this.squares.get(square)?.version ?? 0) >= (this.changed.get(square) ?? 0);
  }

  /** What was found in the squares that a tile touches. */
  over(tile: Tile): Square[] {
    const found: Square[] = [];
    for (const at of squaresIn(rangeOf(tile))) {
      const square = this.squares.get(pairOf(...at));
      if (!square) continue;
      // Those that nobody has asked for since long ago stand first.
      this.squares.delete(pairOf(...at));
      this.squares.set(pairOf(...at), square);
      if (square.spots.length > 0) found.push(square);
    }
    return found;
  }

  /** The squares that `over` will never give again. Each of them is told once. */
  takeDropped(): readonly Square[] {
    const { dropped } = this;
    this.dropped = [];
    return dropped;
  }

  /**
   * Looks for the prints that a tile lacks, from its middle outward, with room for a picture after
   * every walk. A square stays as it was until all of it is there.
   */
  *find(tile: Tile): Generator<void, void> {
    for (const [at, square] of this.squares) {
      if (this.squares.size <= MOST_SQUARES) break;
      this.squares.delete(at);
      this.dropped.push(square);
    }
    const blocks = new Map<string, (readonly [number, number])[]>();
    for (const at of squaresIn(rangeOf(tile))) {
      if (this.isDone(pairOf(...at))) continue;
      const block = at.map((one) => Math.floor(one / BLOCK)).join();
      const there = blocks.get(block);
      if (there) there.push(at);
      else blocks.set(block, [at]);
    }
    const awayFrom = (squares: readonly (readonly [number, number])[]): number =>
      Math.min(
        ...squares.map(([i, k]) =>
          Math.hypot((i + 0.5) * SQUARE - tile.x, (k + 0.5) * SQUARE - tile.y),
        ),
      );
    const nearest = [...blocks.values()].sort((one, other) => awayFrom(one) - awayFrom(other));
    for (const squares of nearest) yield* this.walkOver(squares);
  }

  private *walkOver(squares: readonly (readonly [number, number])[]): Generator<void, void> {
    const { footing, revision } = this;
    const found = new Map<number, Found>();
    const come = new Map<string, { walk: Walk; row: number }>();
    for (const at of squares) {
      const number = pairOf(...at);
      const known = this.squares.get(number)?.walks;
      found.set(number, { spots: [], presses: [], tracks: [] });
      for (const name of this.comers.get(number) ?? []) {
        const { walk, row } = this.walks.get(name)!;
        if (!known?.has(walk)) come.set(name, { walk, row });
      }
    }
    const [is, ks] = [squares.map(([i]) => i), squares.map(([, k]) => k)];
    const range: Range = {
      low: [Math.min(...is), Math.min(...ks)],
      high: [Math.max(...is), Math.max(...ks)],
    };
    for (const { walk, row } of come.values()) {
      // Somebody has left for another world meanwhile.
      if (footing !== this.footing) return;
      follow(walk, row, footing!, range, found);
      yield;
    }
    for (const [number, news] of found) {
      if (footing !== this.footing) return;
      const old = this.squares.get(number);
      const comers = [...(this.comers.get(number) ?? [])].map((name) => this.walks.get(name)!);
      const rows = new Map(comers.map(({ walk, row }) => [walk, row]));
      this.squares.set(number, joined(old, news, rows, revision));
      if (old) this.dropped.push(old);
      this.revision += 1;
      yield;
    }
  }
}

/** Puts what is new in a square to those of its prints that are still there. */
function joined(
  old: Square | undefined,
  news: Found,
  rows: ReadonlyMap<Walk, number>,
  version: number,
): Square {
  const fresh = new Set(news.tracks.map(({ walk }) => walk));
  const all = [
    ...(old?.tracks ?? [])
      .filter(({ walk }) => rows.has(walk) && !fresh.has(walk))
      .map((track) => ({ track, of: old! as Prints | Found })),
    ...news.tracks.map((track) => ({ track, of: news as Prints | Found })),
  ].map(({ track, of }) => ({ track: { ...track, row: rows.get(track.walk) ?? track.row }, of }));
  all.sort(
    ({ track: one }, { track: other }) =>
      other.age - one.age || one.row - other.row || one.number - other.number,
  );
  const count = all.reduce((sum, { track }) => sum + track.count, 0);
  const [spots, presses] = [new Float32Array(count), new Float32Array(count)];
  let at = 0;
  for (const { track, of } of all) {
    const { from } = track;
    for (let i = 0; i < track.count; i += 1) {
      spots[at + i] = of.spots[from + i]!;
      presses[at + i] = of.presses[from + i]!;
    }
    track.from = at;
    at += track.count;
  }
  const tracks = all.map(({ track }) => track);
  return { spots, presses, version, tracks, walks: new Set(rows.keys()) };
}

/**
 * Follows a walk through a range of squares and puts its prints to those that were `found` there.
 *
 * A town has hundreds of thousands of prints, and nearly all of them are far away. So each walker
 * has random numbers of their own, and each of their steps too: a print looks the same whoever asks,
 * and stays as it is when somebody else moves in.
 */
function follow(
  walk: Walk,
  row: number,
  footing: Footing,
  { low, high }: Range,
  found: ReadonlyMap<number, Found>,
): void {
  const { key, points, rover, spread, faded } = walk;
  const line = rounded(points);
  const middle = [0, 1].map((side) => ((low[side]! + high[side]! + 1) / 2) * SQUARE);
  const half = [0, 1].map((side) => ((high[side]! - low[side]! + 1) / 2) * SQUARE);
  let [number, age] = [0, 0];
  const bootSinks = footing.sinkMillimeters / 1000;
  const deep = smoothstep(0.06, 0.2, bootSinks);
  // Drawn a little deeper than they are. On a small screen, a centimeter would not be seen.
  const sink = Math.min(
    Math.max(bootSinks, 0.002) + 0.012 * smoothstep(0.001, 0.008, bootSinks),
    DEEPEST,
  );
  const wheelSink = Math.min(sink * 0.8 + 0.004, 0.06);
  // Wind that moves ripples softens every print long before it is gone. Without wind, all look new.
  const oldest = footing.rippleMeters > 0 ? 0.8 : 0.4;
  const isWithin = (x: number, z: number, more: number): boolean =>
    Math.abs(x - middle[0]!) <= half[0]! + more && Math.abs(z - middle[1]!) <= half[1]! + more;
  const keep = (x: number, z: number, heading: number, size: number, press: number[]): void => {
    const square = found.get(pairOf(squareAt(x), squareAt(z)));
    if (!square) return;
    const { spots, presses, tracks } = square;
    let track = tracks.at(-1);
    if (track?.walk !== walk || track.number !== number)
      tracks.push((track = { walk, row, number, age, from: spots.length, count: 0 }));
    track.count += 4;
    spots.push(x, z, heading, size);
    presses.push(...press);
  };
  if (rover) {
    age = 2;
    const random = new RandomStream('tracks', key);
    const aside = strayOf(random, ROVER_SPREAD);
    const wear = lerp(random.between(0.1, 0.2 + 0.7 * oldest), 1, faded);
    const near = (x: number, z: number, half: number): boolean =>
      isWithin(x, z, half + WHEEL_ASIDE + Math.abs(aside) + 1);
    along(line, 0.42, near, (x, z, heading, at) => {
      for (const side of [-WHEEL_ASIDE, WHEEL_ASIDE]) {
        const o = side + aside;
        const [toX, toZ] = [x + Math.cos(heading) * o, z - Math.sin(heading) * o];
        keep(toX, toZ, heading, 0.27, [0, wheelSink, wear, at % 100]);
      }
    });
  }

  for (let walker = 0; walker < walk.walkers; walker += 1) {
    const own = openKey('prints', key, walker);
    const random = RandomStream.after(own, 0);
    age = random.between(0, oldest);
    number = walker + 1;
    // Some carry a load, and sink in deeper with shorter steps.
    const isLoaded = random.chance(0.22);
    const depth = sink * random.between(0.75, 1) * (isLoaded ? 1.3 : 1);
    const size = BOOT * random.between(0.88, 1.06) * (1 + 0.1 * deep);
    const apart = ASIDE + 0.03 * deep + (isLoaded ? 0.03 : 0);
    const print = (x: number, z: number, turn: number, foot: number, luck: RandomStream): void => {
      // Now and then a foot turns while it is down.
      const slur = luck.chance(points.length === 1 ? 0.6 : 0.07) ? luck.between(0.3, 1) : 0;
      const press = [
        foot * (1 + slur),
        depth * luck.between(0.7, 1.1),
        lerp(clamp(age + luck.normal(0, 0.08), 0, 0.9), 1, faded),
        luck.uniform() * 10,
      ];
      keep(x, z, turn, size, press);
    };
    if (line.length === 1) {
      // Somebody stops here, turns, and goes on. Both feet come down close to each other.
      const [x, z] = [line[0]![0] + strayOf(random, spread), line[0]![1] + strayOf(random, spread)];
      const heading = random.between(-Math.PI, Math.PI);
      for (const foot of [1, -1]) {
        const luck = RandomStream.after(own, foot + 2);
        const o = foot * (apart + 0.04);
        const ahead = luck.normal(0, 0.09);
        print(
          x + Math.cos(heading) * o + Math.sin(heading) * ahead,
          z - Math.sin(heading) * o + Math.cos(heading) * ahead,
          heading + foot * 0.2 + luck.normal(0, 0.2),
          foot,
          luck,
        );
      }
      continue;
    }
    // Most keep to the lane. Some leave it and come back, and only their prints stand alone.
    const strays = random.chance(0.35 * (1 - 0.6 * deep));
    const aside = strays ? strayOf(random, spread, 2.6 * spread) : 0.42 * strayOf(random, spread);
    const back = random.chance(0.5) ? Math.PI : 0;
    const step = STEP * random.between(0.86, 1.08) * (isLoaded ? 0.88 : 1) * (1 - 0.18 * deep);
    const sway = random.between(0, 6);
    const near = (x: number, z: number, half: number): boolean =>
      isWithin(x, z, half + Math.abs(aside) + SWAY);
    along(line, step, near, (x, z, heading, at, count) => {
      if (!near(x, z, 0)) return;
      const foot = count % 2 === 0 ? -1 : 1;
      const luck = RandomStream.after(own, count + 1);
      const o =
        aside * (strays ? 0.5 + 0.5 * Math.sin(at * 0.13 + 2 * sway) : 1) +
        foot * apart +
        Math.sin(at * 0.35 + sway) * 0.16;
      const ahead = luck.normal(0, 0.035);
      // Whoever comes back has the other foot on this side.
      const boot = back === 0 ? foot : -foot;
      print(
        x + Math.cos(heading) * o + Math.sin(heading) * ahead,
        z - Math.sin(heading) * o + Math.cos(heading) * ahead,
        heading + back + boot * 0.12 + luck.normal(0, 0.09),
        boot,
        luck,
      );
    });
  }
}

const isSameWalk = (a: Walk, b: Walk): boolean =>
  a.walkers === b.walkers &&
  a.spread === b.spread &&
  a.rover === b.rover &&
  a.faded === b.faded &&
  a.points.length === b.points.length &&
  a.points.every(([x, z], i) => x === b.points[i]![0] && z === b.points[i]![1]);

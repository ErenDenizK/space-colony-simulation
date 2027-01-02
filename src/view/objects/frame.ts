/**
 * The plan of a scaffold: a box of poles close around what people build, and over it a roof of cloth
 * that follows the shape of the building.
 *
 * All numbers are meters in the space of the site, as in `ObjectModel`: x to the right, z ahead.
 */

import { clamp } from '../../core/math.ts';
import { bulkOf, type Bulk } from './bulk.ts';
import type { ObjectModel } from './model.ts';
import { ACTS_IN_STAGE, type Act } from './raising.ts';

/** One building behind the cloth. */
export interface Block {
  bulk: Bulk;
  scale: number;
  /** Half of its designed width and depth, which are more exact than its bulk. */
  half: readonly [number, number];
  /** Where its middle is, to the right and ahead. Nearly all stand in the middle of the site. */
  at?: readonly [number, number];
  /** Nobody takes anything in around a wreck, so the cloth goes around all of it. */
  isWreck?: boolean;
}

/** Where people go in and out of a house that they live in while others build on it. */
export interface Gate {
  /** The front, the right, the back, or the left side, from 0 to 3. */
  side: number;
  /** The field of that side that is open. */
  field: number;
}

/** A corner that the scaffold leaves out, because something else stands there. */
export interface Notch {
  isRight: boolean;
  isFront: boolean;
  /** The lines at which it begins. It goes on from there to the corner. */
  column: number;
  row: number;
}

/** A frame, or what the cloth and the poles have in common. */
export interface Frame {
  /** Lines of the grid that the cloth lies on. The first and the last ones are the walls. */
  readonly xs: readonly number[];
  readonly zs: readonly number[];
  /** Height of the cloth where two lines cross, row after row. */
  readonly heights: readonly number[];
  readonly gates: readonly Gate[];
  readonly notches: readonly Notch[];
  /** For each wall and each of its fields, how far out the ground is free and nearly level. */
  readonly room: readonly (readonly number[])[];
  /** Everything goes on so far below the site, because the ground is not even. */
  readonly buried: number;
  /** How far the cloth of the front, the right, the back, and the left wall may hang inward. */
  readonly loose: readonly number[];
  /** Whether people put it up act by act while somebody watches. See `Act` in `raising.ts`. */
  readonly isInActs?: true;
}

/** What a scaffold has to go around, and what it has to leave alone. */
export interface Lot {
  blocks: readonly Block[];
  /** Ground in front of the doors that stay open, and the way in which each of them looks. */
  doors?: readonly { x: number; z: number; heading: number }[];
  /** How far the ground is free from a place in a direction, up to `FARTHEST`. */
  freeFrom?: (x: number, z: number, out: readonly [number, number]) => number;
  /** Whether something else stands at a place. */
  isTaken?: (x: number, z: number) => boolean;
  /** Height of the ground at a place, against the ground that the site was set on. */
  levelTo?: (x: number, z: number) => number;
  /** Whether it stands on a deck, below which people see whatever reaches through. */
  isOnDeck?: boolean;
  /** See `Frame.isInActs`. */
  isInActs?: boolean;
}

/** Nothing that belongs to a site lies farther out than this. */
export const FARTHEST = 3.5;
/** What stands beside a site needs ground that differs from its level by no more than this. */
const LEVEL = 0.22;
/** Rooms that make a difference to what fits there. Fewer kinds of them make fewer scaffolds. */
const ROOMS = [0, 0.7, 1.3, 1.75, 2.1, 2.6, 3.25] as const;
/**
 * What is no higher than this needs no cover. Where it reaches out beyond the walls, people take it
 * in before they put up a scaffold, see `src/view/sites.ts`.
 */
export const LOW = 1.5;
/** Distance from one pole to the next. */
const BAY = 2.2;
/** The ridge of a roof has poles of its own if it is at least this far from the walls. */
const LEAST_BAY = 1.2;
/** Distance from a building to the cloth beside it: usually, and where there is hardly any room. */
const APART = { usual: 0.35, least: 0.08 };
/** Poles, ledgers, and folds reach so far out from the cloth. */
export const THICK = 0.2;
/** So close to a wall, folds of cloth end, in meters. */
const TOUCHES = 0.05;
/** Distance from a building to the cloth over it. The cloth hangs a little between its lines. */
const ABOVE = 0.4;
/** The least height of the cloth, and that beside a gate. */
const LOWEST = 1.9;
const OVER_GATE = 2.75;
/** Half the width of a gate. */
export const GATE_HALF = 0.8;

/** The direction out of each side. */
export const OUT = [
  [0, 1],
  [1, 0],
  [0, -1],
  [-1, 0],
] as const;

interface Cell {
  low: readonly [number, number];
  high: readonly [number, number];
  height: number;
}

/** The squares of a building that need cover. */
function cellsOf({ bulk, scale, half, at = [0, 0] }: Block, above: number): Cell[] {
  const within = (value: number, axis: 0 | 1): number =>
    at[axis] + clamp(value, -half[axis], half[axis]) * scale;
  return bulk.heights.flatMap((height, i): Cell[] => {
    if (height <= above) return [];
    const [column, row] = [bulk.x + (i % bulk.columns), bulk.z + Math.floor(i / bulk.columns)];
    return [
      {
        low: [within(column, 0), within(row, 1)],
        high: [within(column + 1, 0), within(row + 1, 1)],
        height: height * scale,
      },
    ];
  });
}

/** From where to where cells reach along one axis. */
const spanOf = (cells: readonly Cell[], axis: 0 | 1): readonly [number, number] => [
  Math.min(...cells.map(({ low }) => low[axis])),
  Math.max(...cells.map(({ high }) => high[axis])),
];

/** The left, the back, the right, and the front of what cloth has to cover of an object. */
export function wallsAround(
  model: ObjectModel,
): [left: number, back: number, right: number, front: number] {
  const half = [model.width / 2, model.depth / 2] as const;
  const cells = cellsOf({ bulk: bulkOf(model), scale: 1, half }, LOW);
  if (cells.length === 0) return [-half[0], -half[1], ...half];
  const [[left, right], [back, front]] = [spanOf(cells, 0), spanOf(cells, 1)];
  return [left, back, right, front];
}

const rounded = (value: number): number => Math.round(value * 100) / 100;

/** Lines at nearly equal distances that hold all of the fixed ones. */
function divided(fixed: readonly number[]): number[] {
  const sorted = [...fixed].sort((a, b) => a - b).filter((v, i, all) => i === 0 || v - all[i - 1]! > 0.05);
  return sorted.flatMap((from, i) => {
    const to = sorted[i + 1];
    if (to === undefined) return [from];
    const count = Math.max(1, Math.round((to - from) / BAY));
    return Array.from({ length: count }, (_, k) => from + ((to - from) * k) / count);
  });
}

/** Where a building is highest along one axis: the middle of all that is nearly as high. */
function ridgeOf(cells: readonly Cell[], axis: 0 | 1): number {
  const profile = new Map<number, { sum: number; count: number }>();
  for (const { low, high, height } of cells) {
    const middle = (low[axis] + high[axis]) / 2;
    const at = profile.get(middle) ?? { sum: 0, count: 0 };
    profile.set(middle, { sum: at.sum + height, count: at.count + 1 });
  }
  const means = [...profile].map(([middle, { sum, count }]) => ({ middle, mean: sum / count }));
  const most = Math.max(...means.map(({ mean }) => mean));
  const top = means.filter(({ mean }) => mean > most - 0.3);
  return top.reduce((sum, { middle }) => sum + middle, 0) / top.length;
}

/** The place in a grid of lines: the field, and how far along it. */
function placeIn(lines: readonly number[], value: number): [field: number, share: number] {
  let field = 0;
  while (field < lines.length - 2 && lines[field + 1]! < value) field += 1;
  const [from, to] = [lines[field]!, lines[field + 1]!];
  return [field, clamp((value - from) / (to - from), 0, 1)];
}

/** A corner of a building under the cloth, and by which crossings that is held over it. */
interface Need {
  at: readonly number[];
  shares: readonly number[];
  height: number;
}

/** Lets cloth down onto the buildings until it lies closely over each of them, and never in one. */
function drapedOver(cells: readonly Cell[], xs: readonly number[], zs: readonly number[]): number[] {
  const needs = cells.flatMap(({ low, high, height }) =>
    [low, high].flatMap(([x]) =>
      [low, high].map(([, z]): Need => {
        const [column, s] = placeIn(xs, x);
        const [row, t] = placeIn(zs, z);
        const first = row * xs.length + column;
        return {
          at: [first, first + 1, first + xs.length, first + xs.length + 1],
          shares: [(1 - s) * (1 - t), s * (1 - t), (1 - s) * t, s * t],
          height: height + ABOVE,
        };
      }),
    ),
  );
  const heights = Array<number>(xs.length * zs.length).fill(LOWEST);
  for (const { at, height } of needs)
    for (const node of at) heights[node] = Math.max(heights[node]!, height);
  const heldBy = heights.map((_, node) =>
    needs.flatMap((need) => {
      const share = need.shares[need.at.indexOf(node)] ?? 0;
      return share > 0.02 ? [{ need, share }] : [];
    }),
  );
  // Everybody lets go of a little at a time, so that no crossing hangs lower at the cost of others.
  for (let round = 0; round < 50; round += 1)
    heights.forEach((height, node) => {
      const least = heldBy[node]!.reduce((most, { need, share }) => {
        const others = need.at.reduce(
          (sum, other, i) => (other === node ? sum : sum + heights[other]! * need.shares[i]!),
          0,
        );
        return Math.max(most, (need.height - others) / share);
      }, LOWEST);
      heights[node] = height - 0.3 * Math.max(0, height - least);
    });
  return heights;
}

/** The ridge and the eaves of the cloth rise and fall by no more than this along a site. */
const GENTLE = 0.4;

/** Takes the bumps out of the cloth along the site, as people do who tie poles to a straight line. */
function tidied(heights: number[], xs: readonly number[], zs: readonly number[]): number[] {
  const isWide = xs.at(-1)! - xs[0]! >= zs.at(-1)! - zs[0]!;
  const along = isWide ? xs : zs;
  const node = (i: number, k: number): number =>
    isWide ? k * xs.length + i : i * xs.length + k;
  return heights.map((_, at) => {
    const [column, row] = [at % xs.length, Math.floor(at / xs.length)];
    const [i, k] = isWide ? [column, row] : [row, column];
    return Math.max(
      ...along.map((place, other) => heights[node(other, k)]! - GENTLE * Math.abs(place - along[i]!)),
    );
  });
}

/** Free ground between a notch and whatever stands in it, in meters, and the grid of the search. */
const NOTCH_APART = { usual: 0.4, least: 0.2 };
const NOTCH_STEP = 0.1;
/** So much is left of each wall beside a notch, in meters. */
const LEFT_OF_WALL = 1.2;

/** A corner that is left out, before the scaffold has lines. */
interface Gap {
  isRight: boolean;
  isFront: boolean;
  x: number;
  z: number;
}

/**
 * The corners that something else stands on. A round hall leaves them free, and a gangway may end
 * there. Where the building itself reaches into the corner, nothing can be left out.
 */
function gapsOf(
  cells: readonly Cell[],
  [left, right]: readonly [number, number],
  [back, front]: readonly [number, number],
  isTaken: (x: number, z: number) => boolean,
): Gap[] {
  const [midX, midZ] = [(left + right) / 2, (back + front) / 2];
  const gapAt = (
 isRight: boolean, isFront: boolean, beside: number, apart: number): Gap | null => {
    const [endX, endZ] = [(right - left) / 2, (front - back) / 2];
    const [signX, signZ] = [isRight ? 1 : -1, isFront ? 1 : -1];
    let [fromX, fromZ] = [Infinity, Infinity];
    for (let x = 0; x <= endX + beside; x += NOTCH_STEP)
      for (let z = 0; z <= endZ + beside; z += NOTCH_STEP) {
        if (!isTaken(midX + signX * x, midZ + signZ * z)) continue;
        fromX = Math.min(fromX, x - apart);
        fromZ = Math.min(fromZ, z - apart);
      }
    if (fromX > endX || fromZ > endZ || fromX < LEFT_OF_WALL || fromZ < LEFT_OF_WALL) return null;
    // What reaches out beyond the walls lies against them for now.
    const isNeeded = cells.some(({ low, high }) => {
      const x = Math.min(endX, isRight ? high[0] - midX : midX - low[0]);
      const z = Math.min(endZ, isFront ? high[1] - midZ : midZ - low[1]);
      return x > fromX && z > fromZ;
    });
    return isNeeded ? null : { isRight, isFront, x: midX + signX * fromX, z: midZ + signZ * fromZ };
  };
  // What only stands beside a wall may reach along all of it. Then the corner alone has to do.
  const tries = [APART.least + THICK, 0].flatMap((beside) =>
    [NOTCH_APART.usual, NOTCH_APART.least].map((apart) => [beside, apart] as const),
  );
  return [true, false].flatMap((isRight) =>
    [true, false].flatMap((isFront) => {
      for (const [beside, apart] of tries) {
        const gap = gapAt(isRight, isFront, beside, apart);
        if (gap) return gap;
      }
      return [];
    }),
  );
}

/** The scaffold around a lot. */
export function frameAround({
  blocks,
  doors = [],
  freeFrom = () => FARTHEST,
  isTaken = () => false,
  levelTo = () => 0,
  isOnDeck = false,
  isInActs = false,
}: Lot): Frame {
  const cells = blocks.flatMap((block) => cellsOf(block, block.isWreck ? 0 : LOW));
  const [[left, right], [back, front]] = [spanOf(cells, 0), spanOf(cells, 1)];
  /** Where whoever comes out of a door goes through a wall. */
  const passages = doors.map(({ x, z, heading }) => {
    const [dx, dz] = [Math.sin(heading), Math.cos(heading)];
    const side = Math.abs(dz) >= Math.abs(dx) ? (dz > 0 ? 0 : 2) : dx > 0 ? 1 : 3;
    const passes = (wall: number): number =>
      side % 2 === 0 ? x + ((wall - z) / dz) * dx : z + ((wall - x) / dx) * dz;
    return { side, passes };
  });
  // A gate needs its whole wall.
  const everything = blocks.flatMap((block) => cellsOf(block, 0));
  const gaps = doors.length > 0 ? [] : gapsOf(everything, [left, right], [back, front], isTaken);
  const isInGap = (side: number, along: number): boolean =>
    gaps.some(({ isRight, isFront, x, z }) =>
      side % 2 === 0
        ? isFront === (side === 0) && (isRight ? along > x - 0.01 : along < x + 0.01)
        : isRight === (side === 1) && (isFront ? along > z - 0.01 : along < z + 0.01),
    );
  /** How far the ground is free in front of a part of a wall, without its gates. */
  const roomAt = (
    side: number,
    wall: number,
    [from, to]: readonly [number, number],
    isLevel: boolean,
  ): number => {
    const steps = Math.max(2, Math.ceil((to - from) / 0.5));
    let least = FARTHEST;
    for (let i = 0; i <= steps; i += 1) {
      const along = from + ((to - from) * i) / steps;
      const isInGate = passages.some(
        (one) => one.side === side && Math.abs(one.passes(wall) - along) < GATE_HALF - 0.01,
      );
      if (isInGate || isInGap(side, along)) continue;
      const at = side % 2 === 0 ? ([along, wall] as const) : ([wall, along] as const);
      const out = OUT[side]!;
      least = Math.min(least, freeFrom(...at, out));
      for (let away = 0.5; isLevel && away < least; away += 0.5)
        if (Math.abs(levelTo(at[0] + away * out[0], at[1] + away * out[1])) > LEVEL) least = away;
    }
    return least;
  };
  const bare = [front, right, back, left];
  const aparts = bare.map((wall, side) => {
    const free = roomAt(side, wall, side % 2 === 0 ? [left, right] : [back, front], false);
    return clamp(free - THICK - 0.05, APART.least, APART.usual);
  });
  const walls = bare.map(
    (wall, side) => wall + OUT[side]!.reduce((a: number, b) => a + b, 0) * aparts[side]!,
  );
  const [frontWall, rightWall, backWall, leftWall] = walls as [number, number, number, number];

  const passes = passages.map((one) => ({
    side: one.side,
    along: one.passes(walls[one.side]!),
  }));
  const edgesOn = (axis: 0 | 1): number[] =>
    passes
      .filter(({ side }) => side % 2 === axis)
      .flatMap(({ along }) => [along - GATE_HALF, along + GATE_HALF]);
  /** The line below the ridge, on which the cloth lies closely over both sides of a roof. */
  const isWide = right - left >= front - back;
  const ridge = ridgeOf(cells, isWide ? 1 : 0);
  const linesOn = (axis: 0 | 1, from: number, to: number): number[] => {
    const hasRidge = isWide === (axis === 1) && ridge > from + LEAST_BAY && ridge < to - LEAST_BAY;
    const gated = edgesOn(axis).filter((edge) => edge > from + 0.2 && edge < to - 0.2);
    const left = gaps.map((gap) => (axis === 0 ? gap.x : gap.z));
    return divided([from, ...gated, ...left, ...(hasRidge ? [ridge] : []), to]).map(rounded);
  };
  const [xs, zs] = [linesOn(0, leftWall, rightWall), linesOn(1, backWall, frontWall)];
  const gates = passes.map(({ side, along }) => ({
    side,
    field: placeIn(side % 2 === 0 ? xs : zs, along)[0],
  }));
  const heights = tidied(drapedOver(cells, xs, zs), xs, zs);
  for (const { side, field } of gates)
    for (const line of [field, field + 1]) {
      const node = nodeOn({ xs, zs }, side, line);
      heights[node] = Math.max(heights[node]!, OVER_GATE);
    }
  const nearest = (lines: readonly number[], value: number): number =>
    lines.reduce((best, line, i) => (Math.abs(line - value) < Math.abs(lines[best]! - value) ? i : best), 0);
  const notches = gaps.map(({ isRight, isFront, x, z }) => ({
    ...{ isRight, isFront },
    ...{ column: nearest(xs, x), row: nearest(zs, z) },
  }));
  const room = wallsOf({ xs, zs, notches, gates, room: [], heights, buried: 0, loose: [] }).map((wall, i) =>
    wall.lines.slice(1).map((to, field) => {
      // Nothing fits between a notch and what stands in it.
      if (i > 3) return 0;
      const free = roomAt(wall.side, walls[wall.side]!, [wall.lines[field]!, to], true);
      return ROOMS.findLast((room) => room <= free) ?? 0;
    }),
  );
  /** The lowest ground under the cloth. */
  const lowest = Math.min(
    0,
    ...walls.flatMap((wall, side) =>
      (side % 2 === 0 ? xs : zs).map((along) =>
        side % 2 === 0 ? levelTo(along, wall) : levelTo(wall, along),
      ),
    ),
  );
  const buried = isOnDeck ? 0.03 : 0.25 + Math.ceil(-lowest / 0.25) * 0.25;
  return {
    ...{ xs, zs, gates, notches, room, buried },
    ...(isInActs && { isInActs: true as const }),
    loose: aparts.map((apart) => rounded(apart - TOUCHES)),
    heights: heights.map(rounded),
  };
}

/** The number of the crossing at the end of a field on one side. */
export function nodeOn(
  { xs, zs }: Pick<Frame, 'xs' | 'zs'>,
  side: number,
  line: number,
): number {
  if (side % 2 === 0) return (side === 0 ? zs.length - 1 : 0) * xs.length + line;
  return line * xs.length + (side === 1 ? xs.length - 1 : 0);
}

/** Whether people go through a field of a wall. */
export const isGate = ({ gates }: Frame, side: number, field: number): boolean =>
  gates.some((gate) => gate.side === side && gate.field === field);

/** Whether a field of the grid is in a corner that the scaffold leaves out. */
export const isLeftOut = ({ notches }: Pick<Frame, 'notches'>, column: number, row: number): boolean =>
  notches.some(
    (one) =>
      (one.isRight ? column >= one.column : column < one.column) &&
      (one.isFront ? row >= one.row : row < one.row),
  );

/** One wall of a frame, seen from outside. */
export class Wall {
  readonly side: number;
  readonly frame: Frame;
  /** Places of its poles along the wall. */
  readonly lines: readonly number[];
  /** For each field, how far out the ground is free. */
  readonly room: readonly number[];
  /** Its end in the inner corner of a notch, where another wall stands across: 0, `fields`, or null. */
  readonly inner: number | null;
  private readonly isAtNotch: boolean;
  /** The line that it stands on, and that of its first pole. */
  private readonly across: number;
  private readonly first: number;

  constructor(
    frame: Frame,
    side: number,
    [across, first, last]: readonly [number, number, number],
    number = side,
    inner: number | null = null,
  ) {
    this.side = side;
    this.frame = frame;
    this.across = across;
    this.first = first;
    this.lines = (side % 2 === 0 ? frame.xs : frame.zs).slice(first, last + 1);
    this.room = frame.room[number] ?? [];
    this.inner = inner;
    this.isAtNotch = number !== side;
  }

  /** How far its cloth may hang inward, in meters. */
  get loose(): number {
    return (this.isAtNotch ? null : this.frame.loose[this.side]) ?? TOUCHES;
  }

  /** Where it stands on the other axis. */
  private get wall(): number {
    return (this.side % 2 === 0 ? this.frame.zs : this.frame.xs)[this.across]!;
  }

  /** The number of the crossing at one of its poles. */
  node(line: number): number {
    const { across, first, side } = this;
    const { xs } = this.frame;
    return side % 2 === 0
      ? across * xs.length + first + line
      : (first + line) * xs.length + across;
  }

  /** Number of fields between its poles. */
  get fields(): number {
    return this.lines.length - 1;
  }

  /** A place at some meters along the axis of the wall, over the ground, and out from its cloth. */
  at(along: number, y: number, out: number): [number, number, number] {
    const [ox, oz] = OUT[this.side]!;
    return this.side % 2 === 0
      ? [along, y, this.wall + oz * out]
      : [this.wall + ox * out, y, along];
  }

  /** Sizes along the wall, up, and out from it, in the order x, y, z. */
  sized(long: number, high: number, deep: number): [number, number, number] {
    return this.side % 2 === 0 ? [long, high, deep] : [deep, high, long];
  }

  /** Height of the cloth at one of its poles. */
  high(line: number): number {
    return this.frame.heights[this.node(line)]!;
  }

  /** The lower one of the two ends of a field. */
  low(field: number): number {
    return Math.min(this.high(field), this.high(field + 1));
  }

  isGate(field: number): boolean {
    return isGate(this.frame, this.side, field);
  }

  /** The longest rows of fields that all pass a test, as first and last field, the longest first. */
  runs(passes: (field: number) => boolean): (readonly [first: number, last: number])[] {
    const runs: [number, number][] = [];
    for (let field = 0; field < this.fields; field += 1) {
      if (!passes(field)) continue;
      const run = runs.at(-1);
      if (run && run[1] === field - 1) run[1] = field;
      else runs.push([field, field]);
    }
    return runs.sort((a, b) => b[1] - b[0] - (a[1] - a[0]));
  }
}

/** Where a place is along the site, from 0 to 1. People work from one end of it to the other. */
export function alongOf({ xs, zs }: Frame, [x, , z]: readonly [number, number, number]): number {
  const [wide, deep] = [xs.at(-1)! - xs[0]!, zs.at(-1)! - zs[0]!];
  return wide >= deep ? (x - xs[0]!) / wide : (z - zs[0]!) / deep;
}

/** Meters from one bar across the poles to the next. The lowest is as high above the ground. */
export const BARS = 1.05;

/** People are done with one part and go on along the site, so many meters of work for each meter. */
const ONWARD = 0.12;

/** When people come to a place on their way along the site, in meters. See `raising.ts`. */
export function laterAt(frame: Frame, at: readonly [number, number, number]): number {
  const { xs, zs } = frame;
  return ONWARD * alongOf(frame, at) * Math.max(xs.at(-1)! - xs[0]!, zs.at(-1)! - zs[0]!);
}

/** The front, the right, the back, and the left wall, and then two more around each notch. */
export function wallsOf(frame: Frame): Wall[] {
  const { xs, zs, notches } = frame;
  const [right, front] = [xs.length - 1, zs.length - 1];
  const outer = OUT.map((_, side) => {
    const isFlat = side % 2 === 0;
    let [first, last] = [0, isFlat ? right : front];
    for (const { isRight, isFront, column, row } of notches) {
      if (isFlat ? isFront !== (side === 0) : isRight !== (side === 1)) continue;
      const [line, isLate] = isFlat ? [column, isRight] : [row, isFront];
      if (isLate) last = Math.min(last, line);
      else first = Math.max(first, line);
    }
    return new Wall(frame, side, [[front, right, 0, 0][side]!, first, last]);
  });
  const around = notches.flatMap(({ isRight, isFront, column, row }, i) => [
    new Wall(
      frame,
      isFront ? 0 : 2,
      [row, ...(isRight ? ([column, right] as const) : ([0, column] as const))],
      4 + 2 * i,
      isRight ? 0 : column,
    ),
    new Wall(
      frame,
      isRight ? 1 : 3,
      [column, ...(isFront ? ([row, front] as const) : ([0, row] as const))],
      5 + 2 * i,
      isFront ? 0 : row,
    ),
  ]);
  return [...outer, ...around];
}

/** Fields and poles of all walls that people deal with in one act, and the acts of a round. */
const ROUND = { poles: 11, bars: 11, cloth: 21 } as const;
/** What comes after what, where people put a scaffold up act by act. */
const STAGES = { poles: 0, bars: 1, roof: 2 } as const;

/**
 * The acts in which people put up a scaffold or its cloth. They go around the site once for each
 * kind of work, and what is close together belongs to one act.
 */
export class Acts {
  private readonly walls: readonly Wall[];
  /** How many fields there are before each wall. */
  private readonly before: readonly number[];
  private readonly fields: number;

  constructor(frame: Frame) {
    this.walls = wallsOf(frame);
    let sum = 0;
    this.before = this.walls.map(({ fields }) => (sum += fields) - fields);
    this.fields = sum;
  }

  private actAt(stage: number, wall: Wall, field: number, most: number): Act {
    // Whoever draws has walls of their own, with the same corners.
    const start = wall.at(wall.lines[0]!, 0, 0).join();
    const i = this.walls.findIndex(
      (one) => one.side === wall.side && one.at(one.lines[0]!, 0, 0).join() === start,
    );
    const each = Math.ceil(this.fields / most);
    // Whoever goes around to the right meets the lines of two walls from their far end.
    const isBack = wall.side === 0 || wall.side === 1 ? 0 : 1;
    const along = isBack ? wall.fields - 1 - field : field;
    const step = Math.floor((this.before[i]! + along) / each);
    return this.beside(ACTS_IN_STAGE * stage + step, wall, (wall.lines[field]! + wall.lines[field + 1]!) / 2);
  }

  private beside(order: number, wall: Wall, along: number): Act {
    return { order, at: wall.at(along, 0, 0), out: OUT[wall.side]! };
  }

  pole(wall: Wall, line: number): Act {
    return this.actAt(STAGES.poles, wall, Math.min(line, wall.fields - 1), ROUND.poles);
  }
  bars(wall: Wall, field: number): Act {
    return this.actAt(STAGES.bars, wall, field, ROUND.bars);
  }
  strip(wall: Wall, field: number): Act {
    return this.actAt(0, wall, field, ROUND.cloth);
  }
  /** What lies across the roof is pulled over it from the front or from the right. */
  roof(line: number, along: number, isAlongX: boolean, stage: number = STAGES.roof): Act {
    const wall = this.walls[isAlongX ? 1 : 0]!;
    return this.beside(ACTS_IN_STAGE * stage + line, wall, along);
  }
}

/**
 * The scaffold that people put around a building site, and the cloth that hangs on it.
 *
 * Poles stand around what will be there and on it, two meters apart, as high as the building needs
 * them at that place. So the scaffold has the shape of the building and not that of a hall. Cloth
 * lies over the poles and hangs down outside of them. Behind it, a building may change in ways that
 * nobody has to believe. Work goes on under lamps, so by night the cloth glows.
 */

import { RandomStream } from '../../core/random.ts';
import type { Rgb } from '../look.ts';
import type { Bulk } from './bulk.ts';
import { FINISH, type ObjectMesh, type ObjectModel } from './model.ts';
import { Shape, type Point } from './shape.ts';

/** What a scaffold goes around: heights of the cloth over a grid of poles, `BAY` meters apart. */
export interface Frame {
  /** Place of the first pole, in meters from the origin of the building. */
  readonly x: number;
  readonly z: number;
  /** Number of poles along x, and along z. */
  readonly columns: number;
  readonly rows: number;
  /** Height of the cloth at each pole, row after row, in meters. 0 where no pole stands. */
  readonly heights: readonly number[];
  /** Whether cloth lies between four poles, by the first of them. */
  readonly bays: readonly boolean[];
}

/** Meters from one pole to the next. */
const BAY = 2;
/** What is lower than this stands in the open. */
const LOW = 0.5;
/** Room between a building and the cloth over it, and the heights of the cloth, in meters. */
const ROOM = 0.35;
const LEAST = 1.7;
const STEP = 0.9;
/** The poles around a site stand outside of it by so many meters. */
const OUTSIDE = 0.35;
/** Meters from one level of a scaffold to the next. */
const LEVEL = 2;
/** The cloth and the poles go on below the ground, because that is not even. */
const BURIED = 0.6;
/** How far the cloth hangs between its poles, in meters. */
const SAG = 0.2;

/** Cloth as it was woven, faded ocher, the gray green of old sails, and what was dyed with rust. */
const CLOTHS: readonly Rgb[] = [
  [0.62, 0.55, 0.42],
  [0.57, 0.45, 0.28],
  [0.36, 0.42, 0.36],
  [0.5, 0.26, 0.15],
];
const POLE: Rgb = [0.38, 0.29, 0.17];
const LASHING: Rgb = [0.13, 0.13, 0.12];
const BOARD: Rgb = [0.36, 0.28, 0.18];

const toned = ([r, g, b]: Rgb, light: number): Rgb => [r * light, g * light, b * light];

/** All scaffolds that a site has asked for so far. The number of one is its place in this list. */
const frames: Frame[] = [];
const numbers = new Map<string, number>();

/**
 * The scaffold around everything that comes or goes on a lot. It reaches over whatever `stays`, but
 * only where something is `built`.
 */
export function scaffoldAround(built: readonly Bulk[], stays: readonly Bulk[] = []): number {
  const all = [...built, ...stays];
  const [x, z] = [Math.min(...all.map((b) => b.x)), Math.min(...all.map((b) => b.z))];
  const across = Math.ceil((Math.max(...all.map((b) => b.x + b.columns)) - x) / BAY);
  const deep = Math.ceil((Math.max(...all.map((b) => b.z + b.rows)) - z) / BAY);
  const highest = (bulks: readonly Bulk[], column: number, row: number): number => {
    let most = 0;
    for (const bulk of bulks)
      for (let i = 0; i < BAY * BAY; i += 1) {
        const c = x + column * BAY + (i % BAY) - bulk.x;
        const r = z + row * BAY + Math.floor(i / BAY) - bulk.z;
        if (c >= 0 && r >= 0 && c < bulk.columns && r < bulk.rows)
          most = Math.max(most, bulk.heights[r * bulk.columns + c]!);
      }
    return most;
  };
  const [columns, rows] = [across + 1, deep + 1];
  const heights = Array<number>(columns * rows).fill(0);
  const bays = Array<boolean>(columns * rows).fill(false);
  for (let row = 0; row < deep; row += 1)
    for (let column = 0; column < across; column += 1) {
      if (highest(built, column, row) < LOW) continue;
      const over = highest(all, column, row) + ROOM - LEAST;
      const height = LEAST + STEP * Math.max(0, Math.ceil(over / STEP));
      bays[row * columns + column] = true;
      for (const pole of [0, 1, columns, columns + 1]) {
        const at = row * columns + column + pole;
        heights[at] = Math.max(heights[at]!, height);
      }
    }
  const frame: Frame = { x, z, columns, rows, heights, bays };
  const key = JSON.stringify(frame);
  const known = numbers.get(key);
  if (known !== undefined) return known;
  numbers.set(key, frames.length);
  return frames.push(frame) - 1;
}

/** How many scaffolds there are by now. There is always one. */
export function scaffoldCount(): number {
  if (frames.length === 0)
    scaffoldAround([{ x: -3, z: -2, columns: 6, rows: 4, heights: Array<number>(24).fill(3) }]);
  return frames.length;
}

/** One side of a bay that nothing is built behind. */
interface Side {
  from: Point;
  to: Point;
  /** Away from the site. */
  out: readonly [number, number];
}

/** Everything about a scaffold that both of its parts need. */
class Plan {
  readonly random: RandomStream;
  readonly cloth: Rgb;
  readonly poles: Point[] = [];
  readonly sides: Side[] = [];
  readonly height: number;
  readonly frame: Frame;

  constructor(number: number) {
    this.frame = frames[number]!;
    this.random = new RandomStream('scaffold', number);
    this.cloth = CLOTHS[this.random.integer(0, 1)]!;
    this.height = Math.max(...this.frame.heights);
    const { columns, rows, heights } = this.frame;
    for (let at = 0; at < columns * rows; at += 1)
      if (heights[at]! > 0) this.poles.push(this.pole(at % columns, Math.floor(at / columns)));
    // Around the site, with it on the left.
    for (let row = 0; row < rows; row += 1)
      for (let column = 0; column < columns; column += 1) {
        if (!this.isBay(column, row)) continue;
        const [a, b, c, d] = [
          this.pole(column, row),
          this.pole(column + 1, row),
          this.pole(column + 1, row + 1),
          this.pole(column, row + 1),
        ];
        if (!this.isBay(column, row - 1)) this.sides.push({ from: b, to: a, out: [0, -1] });
        if (!this.isBay(column + 1, row)) this.sides.push({ from: c, to: b, out: [1, 0] });
        if (!this.isBay(column, row + 1)) this.sides.push({ from: d, to: c, out: [0, 1] });
        if (!this.isBay(column - 1, row)) this.sides.push({ from: a, to: d, out: [-1, 0] });
      }
  }

  isBay(column: number, row: number): boolean {
    const { columns, rows, bays } = this.frame;
    return column >= 0 && row >= 0 && column < columns && row < rows && bays[row * columns + column]!;
  }

  /** Top of the cloth at a pole. Poles at the edge stand a little outside of it. */
  pole(column: number, row: number): Point {
    const { x, z, columns, heights } = this.frame;
    const around = [-1, 0].flatMap((i) => [-1, 0].map((k) => [i, k] as const));
    const [inX, inZ] = around.reduce(
      ([sx, sz], [i, k]) =>
        this.isBay(column + i, row + k) ? [sx + 2 * i + 1, sz + 2 * k + 1] : [sx, sz],
      [0, 0],
    );
    return [
      x + column * BAY - Math.sign(inX) * OUTSIDE,
      heights[row * columns + column]!,
      z + row * BAY - Math.sign(inZ) * OUTSIDE,
    ];
  }

  /** A stable number from 0 to 1 for something at a place. */
  luck(name: string, i: number): number {
    return new RandomStream(`scaffold ${name}`, Math.round(i * 8 + this.height * 100)).uniform();
  }
}

const between = (a: Point, b: Point, t: number): Point => [
  a[0] + (b[0] - a[0]) * t,
  a[1] + (b[1] - a[1]) * t,
  a[2] + (b[2] - a[2]) * t,
];

function modelOf(
  number: number,
  build: (plan: Plan, shape: Shape, isFine: boolean) => void,
  lamps: ObjectModel['lamps'],
  windows: ObjectModel['windows'],
): ObjectModel {
  const make = (isFine: boolean): ObjectMesh => {
    const shape = new Shape();
    build(new Plan(number), shape, isFine);
    return shape.build();
  };
  const { x, z, columns, rows, heights } = frames[number]!;
  const levels = [true, false].map((isFine) => ({
    error: isFine ? 0 : 0.12,
    mesh: null as ObjectMesh | null,
    request(): void {
      this.mesh ??= make(isFine);
    },
  }));
  // Whoever asks for the size of a thing may never see it, and a far eye needs only the plain one.
  levels[1]!.request();
  const reach = (from: number, count: number): number =>
    2 * (OUTSIDE + Math.max(-from, from + (count - 1) * BAY));
  return {
    ...{ width: reach(x, columns), depth: reach(z, rows), height: Math.max(...heights) },
    ...{ levels, lamps, windows, stands: [], outside: null, hosted: false, joints: null, door: null },
  };
}

/** Lamps of the site: they hang under the cloth where it is highest, and at the far end of it. */
function lampsOf(number: number): Point[] {
  const { poles } = new Plan(number);
  const first = poles.reduce((a, b) => (b[1] > a[1] ? b : a));
  const way = (p: Point): number => Math.hypot(p[0] - first[0], p[2] - first[2]);
  const second = poles.reduce((a, b) => (way(b) > way(a) ? b : a));
  const middle = poles
    .reduce<Point>((sum, p) => [sum[0] + p[0], 0, sum[2] + p[2]], [0, 0, 0])
    .map((v) => v / poles.length);
  return [first, second].map(([x, y, z]) => [
    x + (middle[0]! - x) * 0.4,
    y * 0.7,
    z + (middle[2]! - z) * 0.4,
  ]);
}

/** The cloth: over the poles, and down to the ground around them. */
export function scaffoldCloth(number: number): ObjectModel {
  const plan = new Plan(number);
  const lamps = lampsOf(number);
  // Light comes through all of the cloth. These stand for that on the ground, in the air, and afar.
  const windows = plan.sides
    .filter((_, i) => i % Math.max(1, Math.ceil(plan.sides.length / 4)) === 0)
    .slice(0, 4)
    .map(({ from, to, out }) => ({
      center: [(from[0] + to[0]) / 2, 1.2, (from[2] + to[2]) / 2] as const,
      heading: Math.atan2(out[0], out[1]),
      ...{ width: 1.6, height: 1, room: 0 },
    }));
  return modelOf(
    number,
    (p, shape, isFine) => drape(p, lamps, shape, isFine),
    lamps.map((at) => ({ at, room: 0 })),
    windows,
  );
}

function drape(plan: Plan, lamps: readonly Point[], shape: Shape, isFine: boolean): void {
  const { frame, cloth, random, sides } = plan;
  /** Share of the light inside that comes through. It is bright close to a lamp. */
  const glow = ([x, y, z]: Point): number => {
    const near = lamps.map((at) => Math.hypot(at[0] - x, at[1] - y, at[2] - z));
    return 0.2 + 0.72 * Math.exp(-Math.min(...near) / 2.2);
  };
  // One field in five has been mended with whatever there was.
  const paint = (): Rgb => {
    const isMended = random.chance(0.2);
    return toned(isMended ? random.pick(CLOTHS) : cloth, random.between(0.88, 1.08));
  };
  const folds = isFine ? 6 : 2;
  for (let row = 0; row + 1 < frame.rows; row += 1)
    for (let column = 0; column + 1 < frame.columns; column += 1) {
      if (!plan.isBay(column, row)) continue;
      const [a, b, c, d] = [
        plan.pole(column, row),
        plan.pole(column + 1, row),
        plan.pole(column + 1, row + 1),
        plan.pole(column, row + 1),
      ];
      const grid = Array.from({ length: folds + 1 }, (_, i) =>
        Array.from({ length: folds + 1 }, (_, k): Point => {
          const [s, t] = [i / folds, k / folds];
          const [px, py, pz] = between(between(a, d, t), between(b, c, t), s);
          return [px, py - SAG * 4 * Math.max(s * (1 - s), t * (1 - t)), pz];
        }),
      );
      const color = paint();
      sheet(shape, grid, (at) => ({ color, gloss: glow(at) }), true);
    }
  const down = isFine ? 5 : 2;
  sides.forEach(({ from, to, out }, number) => {
    const color = paint();
    const waves = random.between(1.6, 3.2);
    const phase = random.uniform() * 6;
    // Some fields end above the ground, where people go in and out.
    const lifted = isFine && plan.luck('door', number) < 0.16 ? 1.1 : -BURIED;
    const grid = Array.from({ length: folds + 1 }, (_, i) => {
      const s = i / folds;
      const top = between(from, to, s);
      const high = top[1] - SAG * 4 * s * (1 - s);
      return Array.from({ length: down + 1 }, (_, k): Point => {
        const t = k / down;
        const fold = (0.03 + 0.09 * t) * Math.sin(s * Math.PI * 2 * waves + phase);
        const y = high + (lifted - high) * t;
        return [top[0] + out[0] * fold, y, top[2] + out[1] * fold];
      });
    });
    sheet(shape, grid, (at) => ({ color: toned(color, 0.95), gloss: glow(at) }), true);
  });
}

/** The poles, what ties them together, and everything that lies around such a place. */
export function scaffoldFrame(number: number): ObjectModel {
  return modelOf(number, buildFrame, [], []);
}

function buildFrame(plan: Plan, shape: Shape, isFine: boolean): void {
  const { poles, sides, random, height } = plan;
  const round = isFine ? 7 : 4;
  const wood = (light = random.between(0.75, 1.2)): void => {
    shape.use({ color: toned(POLE, light), gloss: 0.08 });
  };
  const tops = new Map<string, number>();
  for (const [x, y, z] of poles) {
    wood();
    const top = y + random.between(0.25, 1.1);
    tops.set(`${x} ${z}`, top);
    // Poles are trees, or what stands in for them. No two are alike, and none is quite straight.
    const lean = [random.normal(0, 0.05), random.normal(0, 0.05)] as const;
    shape.bar([x, -BURIED, z], [x + lean[0], top, z + lean[1]], 0.06, round, 0.042);
  }
  sides.forEach(({ from, to, out }, number) => {
    const low = Math.min(from[1], to[1]);
    const beyond = 0.09;
    const along = [Math.sign(to[0] - from[0]) * 0.3, Math.sign(to[2] - from[2]) * 0.3] as const;
    const at = ([x, , z]: Point, y: number, way: number): Point => [
      x + out[0] * beyond + along[0] * way,
      y,
      z + out[1] * beyond + along[1] * way,
    ];
    for (let y = LEVEL * 0.55; y < low + 0.3; y += LEVEL * 0.55) {
      wood();
      shape.bar(at(from, y, -1), at(to, y + random.normal(0, 0.04), 1), 0.036, round);
    }
    if (plan.luck('brace', number) < 0.3) {
      wood();
      shape.bar(at(from, 0, 0), at(to, low, 0), 0.032, round);
    }
    if (!isFine) return;
    shape.use({ color: LASHING, gloss: 0.05 });
    for (let y = LEVEL * 0.55; y < low + 0.3; y += LEVEL * 0.55)
      shape.ball([from[0] + out[0] * 0.05, y, from[2] + out[1] * 0.05], [0.09, 0.07, 0.09], 6);
  });

  walkway(plan, shape, round);
  hoist(plan, shape, round, tops);
  supplies(plan, shape, random);
  if (height < LEVEL + 1) return;
  // A ladder at the middle of the first side that is high enough.
  const side = sides.find(({ from, to }) => Math.min(from[1], to[1]) > LEVEL);
  if (!side) return;
  const [mx, , mz] = between(side.from, side.to, 0.5);
  const [ox, oz] = side.out;
  const foot = (aside: number, y: number, away: number): Point => [
    mx + ox * away - oz * aside,
    y,
    mz + oz * away + ox * aside,
  ];
  const top = Math.min(side.from[1], side.to[1]) + 0.5;
  for (const aside of [-0.22, 0.22]) {
    wood();
    shape.bar(foot(aside, -0.1, 0.3 + 0.27 * top), foot(aside, top, 0.2), 0.03, round);
  }
  for (let y = 0.3; y < top - 0.2; y += 0.32) {
    const away = 0.3 + 0.27 * top - ((y + 0.1) / (top + 0.1)) * (0.1 + 0.27 * top);
    shape.bar(foot(-0.24, y, away), foot(0.24, y, away), 0.02, 4);
  }
}

/** Boards to walk on along the longest straight side, one level up, and a rail. */
function walkway({ sides, random }: Plan, shape: Shape, round: number): void {
  const isHigh = ({ from, to }: Side): boolean => Math.min(from[1], to[1]) > LEVEL + 0.6;
  let best: Side[] = [];
  for (const side of sides) {
    const run = sides.filter(
      (one) =>
        isHigh(one) &&
        one.out[0] === side.out[0] &&
        one.out[1] === side.out[1] &&
        (side.out[0] === 0 ? one.from[2] === side.from[2] : one.from[0] === side.from[0]),
    );
    if (run.length > best.length) best = run;
  }
  if (best.length < 2) return;
  const [ox, oz] = best[0]!.out;
  const axis = ox === 0 ? 0 : 2;
  const all = best.flatMap(({ from, to }) => [from[axis], to[axis]]);
  const [first, last] = [Math.min(...all) - 0.4, Math.max(...all) + 0.4];
  const wall = best[0]!.from[2 - axis]!;
  const side = ox + oz;
  const place = (along: number, y: number, away: number): Point =>
    axis === 0 ? [along, y, wall + side * away] : [wall + side * away, y, along];
  for (let lane = 0; lane < 3; lane += 1)
    for (let from = first; from < last - 0.4; ) {
      const to = Math.min(last, from + random.between(2.4, 3.8));
      shape.use({ color: toned(BOARD, random.between(0.75, 1.3)), gloss: 0.06 });
      const long = to - from - 0.02;
      shape.box(
        place((from + to) / 2, LEVEL + random.between(0, 0.02), 0.3 + lane * 0.26),
        axis === 0 ? [long, 0.05, 0.24] : [0.24, 0.05, long],
        0,
      );
      from = to;
    }
  shape.use({ color: POLE, gloss: 0.08 });
  for (let along = first + 0.3; along <= last; along += BAY)
    shape.bar(place(along, -BURIED, 1), place(along, LEVEL + 1.1, 1), 0.045, round);
  for (const y of [LEVEL - 0.05, LEVEL + 0.95])
    shape.bar(place(first, y, 1.04), place(last, y, 1.04), 0.032, round);
}

/** A pole with an arm over the highest place, and a load that hangs from it. */
function hoist({ sides, random }: Plan, shape: Shape, round: number, tops: ReadonlyMap<string, number>): void {
  const { from, out } = sides.reduce((a, b) => (b.from[1] > a.from[1] ? b : a));
  const [x, y, z] = from;
  const top = Math.max(tops.get(`${x} ${z}`) ?? y, y + 0.8) + 0.9;
  const [ex, ez] = [x + out[0] * 1.3, z + out[1] * 1.3];
  shape.use({ color: toned(POLE, 0.8), gloss: 0.08 });
  shape.bar([x, y * 0.5, z], [x, top, z], 0.055, round);
  shape.bar([x - out[0] * 0.5, top - 0.25, z - out[1] * 0.5], [ex, top + 0.05, ez], 0.045, round);
  shape.bar([x, top - 0.9, z], [x + out[0] * 0.75, top - 0.08, z + out[1] * 0.75], 0.032, round);
  const hangs = y * random.between(0.45, 0.75);
  shape.use({ color: LASHING, gloss: 0.03 });
  shape.bar([ex, top, ez], [ex, hangs + 0.5, ez], 0.014, 4);
  shape.use({ color: toned(BOARD, 1.1), gloss: 0.06 });
  for (let i = 0; i < 4; i += 1)
    shape.box(
      [ex, hangs + i * 0.09, ez],
      out[0] === 0 ? [1.7, 0.08, 0.3] : [0.3, 0.08, 1.7],
      0,
    );
}

/** What waits beside the site: boards on two beams, crates, and a roll of cloth. */
function supplies({ sides }: Plan, shape: Shape, random: RandomStream): void {
  // In front of the building, or wherever there is room.
  const { from, to, out } =
    sides.filter(({ out: [, z] }) => z > 0).toSorted((a, b) => b.from[2] - a.from[2])[0] ?? sides[0]!;
  const [mx, , mz] = between(from, to, 0.5);
  const at = (aside: number, y: number, away: number): Point => [
    mx + out[0] * away - out[1] * aside,
    y,
    mz + out[1] * away + out[0] * aside,
  ];
  const size = (long: number, high: number, deep: number): Point =>
    out[0] === 0 ? [long, high, deep] : [deep, high, long];
  for (const beam of [-0.9, 0.9]) {
    shape.use({ color: toned(BOARD, 0.7), gloss: 0.05 });
    shape.box(at(2.4 + beam, -0.15, 2.2), size(0.12, 0.27, 1), 0);
  }
  for (let i = 0; i < 12; i += 1) {
    shape.use({ color: toned(BOARD, random.between(0.8, 1.3)), gloss: 0.06 });
    shape.box(
      at(2.4 + random.between(-0.12, 0.12), 0.12 + Math.floor(i / 3) * 0.085, 1.9 + (i % 3) * 0.31),
      size(random.between(2.5, 3.1), 0.075, 0.27),
      0.01,
    );
  }
  shape.use({ color: [0.1, 0.17, 0.16], gloss: 0.2 });
  shape.box(at(-0.6, -0.1, 2.1), size(0.95, 0.85, 0.7), 0.04);
  shape.use({ color: [0.34, 0.25, 0.13], gloss: 0.15 });
  shape.box(at(-1.6, -0.1, 2.3), size(0.7, 0.6, 0.7), 0.04);
  shape.use({ color: toned(CLOTHS[0]!, 0.9), gloss: 0.03 });
  shape.bar(at(-2.3, 0.16, 1.5), at(-2.5, 0.16, 3), 0.17, 10);
}

/** A smooth sheet of cloth through a grid of points. */
function sheet(
  shape: Shape,
  grid: readonly (readonly Point[])[],
  look: (at: Point) => { color: Rgb; gloss: number },
  isTurned = false,
): void {
  const at = (i: number, k: number): Point => {
    const row = grid[Math.min(Math.max(i, 0), grid.length - 1)]!;
    return row[Math.min(Math.max(k, 0), row.length - 1)]!;
  };
  const sign = isTurned ? -1 : 1;
  const ids = grid.map((row, i) =>
    row.map((point, k) => {
      const [a, b, c, d] = [at(i, k - 1), at(i, k + 1), at(i - 1, k), at(i + 1, k)];
      const u = [b[0] - a[0], b[1] - a[1], b[2] - a[2]] as const;
      const v = [d[0] - c[0], d[1] - c[1], d[2] - c[2]] as const;
      const n = [
        u[1] * v[2] - u[2] * v[1],
        u[2] * v[0] - u[0] * v[2],
        u[0] * v[1] - u[1] * v[0],
      ] as const;
      const long = (Math.hypot(...n) || 1) * sign;
      shape.use({ ...look(point), finish: FINISH.membrane, slot: 0 });
      return shape.vertex(point, [n[0] / long, n[1] / long, n[2] / long]);
    }),
  );
  for (let i = 0; i + 1 < grid.length; i += 1)
    for (let k = 0; k + 1 < grid[0]!.length; k += 1) {
      const [a, b, c, d] = [ids[i]![k]!, ids[i]![k + 1]!, ids[i + 1]![k + 1]!, ids[i + 1]![k]!];
      if (isTurned) shape.triangle(a, c, b).triangle(a, d, c);
      else shape.triangle(a, b, c).triangle(a, c, d);
    }
}

/** The poles and bays of a scaffold. */
export const frameOf = (number: number): Frame => frames[number]!;

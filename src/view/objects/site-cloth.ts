/**
 * The cloth on a scaffold: strips that hang down between its poles, one over the other so that rain
 * runs off, and a roof that lies over its bars.
 *
 * Behind it, a building may change in ways that nobody has to believe. Work goes on under lamps, so by
 * night the cloth glows.
 */

import { lerp } from '../../core/math.ts';
import { RandomStream } from '../../core/random.ts';
import type { Rgb } from '../look.ts';
import { Acts, laterAt, BARS, isLeftOut, wallsOf, type Frame, type Wall } from './frame.ts';
import { FINISH } from './model.ts';
import {
  MOST_ACTS,
  outOfPlane,
  reached,
  type Origin,
  type PieceModel,
  type RaisedModel,
  type Raising,
  type Turn,
} from './raising.ts';
import { actModel, Drawings, frameOf, raisedModel } from './scaffold.ts';
import type { Point, Shape } from './shape.ts';

/** A strip hangs down over two bars, and a little over the next strip. No strip is lower than this. */
const STRIP = 2 * BARS;
const LAPS = 0.16;
const LOWEST = 0.9;
/** So much of a strip hangs when people begin with the one below it. */
const BELOW = 0.4;
/** When people begin with the roof, in meters of work. By then, its bars are there. */
const ROOF = 3;
/** So much of a field of the roof is covered when they pull the cloth over the next bar. */
const NEXT = 0.35;
/** How far the roof hangs in the middle of a field, and its folds between two bars, in meters. */
const SAG = 0.17;
const RIPPLE = 0.035;
/** The roof hangs over the walls by so much, in meters. */
const EAVES = 0.3;
/** Folds between two poles go in by no more than this, where there is room for them, in meters. */
const DEEPEST = 0.16;
/** Steps down a strip, as shares of it: a hem at either end, and the folds between them. */
const DOWN = { fine: [0, 0.04, 0.25, 0.5, 0.75, 0.96, 1], plain: [0, 0.5, 1] } as const;
/** A lamp hangs so far from the wall beside it, in meters, or in a quarter of a small site. */
const LAMP_ASIDE = 1.5;
const LAMP_HIGH = 1.7;
/** Height of a gate. */
const GATE = 2.2;

/** What most of a site is covered with: raw linen, faded ocher, and the gray green of old sails. */
const CLOTHS: readonly Rgb[] = [
  [0.4, 0.345, 0.255],
  [0.4, 0.3, 0.17],
  [0.27, 0.285, 0.23],
];
/** Red, green, and blue of raw linen together. */
const PALE = 1;
/** What people mend it with. */
const RAGS: readonly Rgb[] = [...CLOTHS, [0.27, 0.16, 0.1], [0.24, 0.255, 0.24]];

const ROPE: Rgb = [0.13, 0.11, 0.08];
/** Whether a step down a strip belongs to a hem. */
const isHem = (k: number): boolean => k === 0 || k >= DOWN.fine.length - 2;

const toned = ([r, g, b]: Rgb, light: number): Rgb => [r * light, g * light, b * light];
const between = (a: Point, b: Point, t: number): Point => [
  a[0] + (b[0] - a[0]) * t,
  a[1] + (b[1] - a[1]) * t,
  a[2] + (b[2] - a[2]) * t,
];

/** A lamp of the site hangs at each of two walls that face each other, toward the ends of them. */
function lampsOf({ xs, zs }: Frame): { at: Point; side: number }[] {
  const [wide, deep] = [xs.at(-1)! - xs[0]!, zs.at(-1)! - zs[0]!];
  const isWide = wide >= deep;
  const aside = Math.min(LAMP_ASIDE, (isWide ? deep : wide) / 4);
  return [0, 1].map((end) => {
    const long = 0.22 + 0.56 * end;
    const at: Point = isWide
      ? [xs[0]! + long * wide, LAMP_HIGH, end === 0 ? zs.at(-1)! - aside : zs[0]! + aside]
      : [end === 0 ? xs.at(-1)! - aside : xs[0]! + aside, LAMP_HIGH, zs[0]! + long * deep];
    return { at, side: (isWide ? 0 : 1) + 2 * end };
  });
}

const cloths = new Drawings((frame, raising, isFine) =>
  new Weaver(frame, raising, isFine).build(),
);

/** The lamps behind the cloth of a frame, and what comes through it. */
function litBy(frame: Frame): Pick<RaisedModel, 'lamps' | 'windows'> {
  const lamps = lampsOf(frame);
  const walls = wallsOf(frame);
  return {
    lamps: lamps.map(({ at }) => ({ at, room: 0 })),
    // Light comes through the cloth beside a lamp. These stand for that on the ground and in the air.
    windows: lamps.map(({ at, side }) => ({
      center: walls[side]!.at(side % 2 === 0 ? at[0] : at[2], 1.2, 0),
      heading: (side * Math.PI) / 2,
      ...{ width: 1.6, height: 1, room: 0 },
    })),
  };
}

/** All cloth of a scaffold, by the number of its frame. */
export const scaffoldCloth = (number: number): RaisedModel =>
  raisedModel((isFine) => cloths.of(number, isFine), litBy(frameOf(number)));

/** The cloth that goes up in one act, see `actVariant`. */
export const clothAct = (variant: number): PieceModel =>
  actModel(cloths, variant, litBy(frameOf(Math.floor(variant / MOST_ACTS))));

/** Even steps from 0 to 1. */
const even = (count: number): number[] => Array.from({ length: count + 1 }, (_, i) => i / count);
/** The points of a surface at some shares along both of its sides. */
const spread = (
  across: readonly number[],
  down: readonly number[],
  at: (s: number, t: number) => Point,
): Point[][] => across.map((s) => down.map((t) => at(s, t)));

class Weaver {
  private readonly frame: Frame;
  private readonly lamps: readonly Point[];
  private readonly raising: Raising;
  private readonly isFine: boolean;
  private readonly random: RandomStream;
  private readonly cloth: Rgb;
  private readonly acts: Acts | null;

  constructor(
    frame: Frame,
    raising: Raising,
    isFine: boolean,
  ) {
    this.frame = frame;
    this.lamps = lampsOf(frame).map(({ at }) => at);
    this.raising = raising;
    this.isFine = isFine;
    this.acts = frame.isInActs ? new Acts(frame) : null;
    this.random = new RandomStream('site cloth', JSON.stringify(frame));
    this.cloth = this.random.pick(CLOTHS);
  }

  build(): void {
    for (const wall of wallsOf(this.frame))
      for (let field = 0; field < wall.fields; field += 1) this.hang(wall, field);
    this.cover();
  }

  /** Share of the light inside that comes through: a soft spot beside each lamp, and hardly any else. */
  private glow([x, y, z]: Point, [r, g, b]: Rgb): number {
    const near = this.lamps.map((at) => Math.hypot(at[0] - x, at[1] - y, at[2] - z));
    const light = 0.004 + 0.75 * Math.exp(-((Math.min(...near) / 1.7) ** 1.5));
    return light * Math.min(1.2, (r + g + b) / PALE);
  }

  /** The color of one strip. For some of them, there was only other cloth. */
  private paint(other = 0.12): Rgb {
    const { random } = this;
    const color = random.chance(other) ? random.pick(CLOTHS) : this.cloth;
    return toned(color, random.between(0.8, 1.12));
  }

  private hang(wall: Wall, field: number): void {
    const { raising, random, isFine } = this;
    if (this.acts) raising.act = this.acts.strip(wall, field);
    const [from, to] = [wall.lines[field]!, wall.lines[field + 1]!];
    const [highFrom, highTo] = [wall.high(field), wall.high(field + 1)];
    const top = (share: number): number => highFrom + (highTo - highFrom) * share;
    const isGate = wall.isGate(field);
    const lowest = isGate ? GATE : -this.frame.buried;
    // Each strip but the first is tied to a bar.
    const bars: number[] = [];
    for (let y = STRIP; y < Math.min(highFrom, highTo) - LOWEST; y += STRIP)
      if (y > lowest + LOWEST) bars.unshift(y);
    const count = bars.length + 1;
    const columns = even(isFine ? 20 : 2);
    const down = isFine ? DOWN.fine : DOWN.plain;
    let begins = laterAt(this.frame, wall.at((from + to) / 2, 0, 0));
    const depth = Math.min(DEEPEST, wall.loose);
    /** Folds are as wide in a wide field as in a narrow one. */
    const fold = (to - from) / random.between(0.55, 0.95);
    const phase = random.uniform() * 6;
    for (let strip = 0; strip < count; strip += 1) {
      const color = this.paint();
      const isLast = strip === count - 1;
      const start = (share: number): number => (strip === 0 ? top(share) : bars[strip - 1]!);
      const foot = isLast ? lowest : bars[strip]! - LAPS;
      // An upper strip lies over the lower one.
      const out = 0.012 * (count - 1 - strip);
      const slack = random.between(0.2, 0.6);
      /** Where a fold is on its way down. It wanders a little, as cloth hangs. */
      const lean = random.between(-0.5, 0.5);
      const uneven = random.uniform() * 6;
      const surface = (s: number, t: number, more = 0): Point => {
        // It is tied to the poles and hangs loosely between them, in folds that open downward.
        const wave = Math.sin(Math.PI * s) ** 0.7;
        const turn = 6.28 * fold * s + phase + strip + lean * t;
        const ridge = 0.5 + 0.35 * Math.sin(turn) + 0.15 * Math.sin(1.7 * turn + uneven);
        // The uppermost strip is sewn to the edge of the roof all along.
        const free = strip === 0 ? Math.min(1, 1.6 * t) : 0.3 + 0.7 * t;
        const deep = wave * depth * (ridge * free + slack * Math.sin(Math.PI * t) ** 2);
        const swell = 0.03 * wave * Math.sin(Math.PI * t);
        const drop = isLast && !isGate ? 0 : 0.07 * t * wave * (0.6 + Math.sin(turn + uneven));
        const y = start(s) + (foot - start(s)) * t - drop;
        const inward = Math.min(depth, deep) - swell;
        return wall.at(from + (to - from) * s, y, out - inward + more);
      };
      // It unrolls from the edge of the roof, or from its bar. Whoever puts it up in one act pulls
      // all strips up from the ground together, on a rope.
      const origin = (at: Point): Point => {
        if (this.acts) return [at[0], 0.06, at[2]];
        const share = ((wall.side % 2 === 0 ? at[0] : at[2]) - from) / (to - from);
        return [at[0], start(share), at[2]];
      };
      const isTurned = wall.side < 2 === (wall.side % 2 === 0);
      const grid = spread(columns, down, surface);
      const turn = raising.part(begins, origin, (shape) =>
        // Cloth is darker at its foot, where it is wet and dirty, and where it is sewn double.
        this.sheet(shape, grid, isTurned, ([, y], k) =>
          toned(
            color,
            (0.62 + 0.38 * Math.min(1, Math.max(0, y) / 1.1)) * (isFine && isHem(k) ? 0.72 : 1),
          ),
        ),
      );
      if (isFine && strip > 0) this.ties(wall, turn, [from, to], start(0));
      if (!this.acts) begins = reached(turn, isLast ? 1 : BELOW);
      const isMended = random.chance(0.2) && !isGate && to - from > 1.4;
      // From afar nobody sees a mended hole, and all else has to be the same there.
      if (!isFine || !isMended) continue;
      const own = new RandomStream('patch', wall.side, field, strip);
      this.mend(turn, origin, isTurned, own, {
        size: [to - from, Math.max(0.8, start(0.5) - foot)],
        surface,
      });
    }
    if (isGate) this.curtains(wall, field, begins);
  }

  /** Short ropes that hold the upper edge of a strip on its bar. */
  private ties(wall: Wall, turn: Turn, [from, to]: readonly [number, number], y: number): void {
    const { raising, random } = this;
    raising.shape.use({ color: ROPE, gloss: 0.05 });
    raising.part(turn, outOfPlane([0, y + 0.07, 0], [0, 1, 0]), (shape) => {
      const count = Math.round((to - from) / 0.55);
      for (let i = 1; i < count; i += 1) {
        const along = from + ((to - from) * (i + random.between(-0.15, 0.15))) / count;
        shape.bar(wall.at(along, y - 0.07, 0.17), wall.at(along, y + 0.07, 0.17), 0.012, 4);
        shape.bar(wall.at(along, y + 0.055, -0.02), wall.at(along, y + 0.055, 0.18), 0.012, 4);
      }
    });
  }

  /** A rag over a hole. Whoever sewed it on did not measure. */
  private mend(
    turn: Turn,
    origin: Origin,
    isTurned: boolean,
    own: RandomStream,
    {
      size: [long, high],
      surface,
    }: { size: readonly [number, number]; surface: (s: number, t: number, more: number) => Point },
  ): void {
    const [wide, tall] = [own.between(0.2, 0.36), own.between(0.16, 0.3)];
    const [middle, down] = [own.between(0.45, long - 0.45), own.between(0.4, high - 0.4)];
    const angle = own.between(-0.5, 0.5);
    const [sin, cos] = [Math.sin(angle), Math.cos(angle)];
    const pulls = Array.from({ length: 4 }, () => own.between(0.8, 1.15));
    const piece = (more: number, out: number): Point[][] =>
      spread(even(7), even(6), (i, k) => {
        const [u, v] = [2 * i - 1, 2 * k - 1];
        // Each corner is somewhere else than it should be, and the edges between them are round.
        const pull = lerp(lerp(pulls[0]!, pulls[1]!, i), lerp(pulls[2]!, pulls[3]!, i), k);
        const round = 1 - 0.09 * u * u * v * v;
        const [x, y] = [u * (wide + more) * pull * round, v * (tall + more) * pull * round];
        return surface((middle + cos * x - sin * y) / long, (down + sin * x + cos * y) / high, out);
      });
    const rag = toned(own.pick(RAGS), own.between(0.75, 1.05));
    // The seam around it is dark with wax.
    for (const [more, out, tone] of [
      [0.022, 0.026, 0.45],
      [0, 0.032, 1],
    ] as const)
      this.raising.part(turn, origin, (shape) =>
        this.sheet(shape, piece(more, out), isTurned, () => toned(rag, tone)),
      );
  }

  /** Both halves of the cloth in a gate are tied to its poles, so that people can walk through. */
  private curtains(wall: Wall, field: number, begins: number): void {
    const { raising, random } = this;
    const ends = [wall.lines[field]!, wall.lines[field + 1]!] as const;
    ends.forEach((along, i) => {
      const inward = i === 0 ? 1 : -1;
      const color = this.paint(0.5);
      raising.shape.use({ color, finish: FINISH.membrane, gloss: 0.2, slot: 0 });
      raising.part(begins, outOfPlane([0, GATE + 0.1, 0], [0, -1, 0]), (shape) => {
        // A bundle that is slim where the rope holds it.
        const at = (y: number, wide: number): Point => wall.at(along + inward * wide, y, 0);
        shape.bar(at(GATE + 0.08, 0.1), at(1.15, 0.055), 0.095, 7, 0.05);
        shape.bar(at(1.15, 0.055), at(0.06, 0.08), 0.05, 7, 0.085 + random.uniform() * 0.02);
      });
    });
  }

  /**
   * The roof. People pull each length of cloth up from the eaves on both sides, field by field, until
   * the two meet.
   */
  private cover(): void {
    const { raising, frame, isFine } = this;
    const { xs, zs, heights } = frame;
    const isLong = xs.at(-1)! - xs[0]! >= zs.at(-1)! - zs[0]!;
    const steps = even(isFine ? 8 : 2);
    const node = (column: number, row: number): Point => [
      xs[column]!,
      heights[row * xs.length + column]!,
      zs[row]!,
    ];
    // One length of cloth reaches from wall to wall, so the fields of a row have one color.
    const [rows, columns] = [zs.length - 1, xs.length - 1];
    const colors = Array.from({ length: isLong ? columns : rows }, () => this.paint(0.1));
    const [lengths, fields] = isLong ? [columns, rows] : [rows, columns];
    for (let length = 0; length < lengths; length += 1) {
      const phase = this.random.uniform() * 6;
      const [before, after] = (isLong ? xs : zs).slice(length, length + 2) as [number, number];
      if (this.acts) raising.act = this.acts.roof(length, (before + after) / 2, !isLong, 1);
      /** The fields that one end of a length covers, from the eaves up. */
      const cellAt = (field: number): [column: number, row: number] =>
        isLong ? [length, field] : [field, length];
      const open = Array.from({ length: fields }, (_, field) => field).filter(
        (field) => !isLeftOut(frame, ...cellAt(field)),
      );
      const half = Math.ceil(open.length / 2);
      for (const [from, isBack] of [
        [open.slice(0, half), false],
        [open.slice(half).toReversed(), true],
      ] as const) {
        let begins = ROOF + laterAt(frame, node(...cellAt(from[0] ?? 0)));
        for (const field of from) {
          const [column, row] = cellAt(field);
          const [a, b, c, d] = [
            node(column, row),
            node(column + 1, row),
            node(column + 1, row + 1),
            node(column, row + 1),
          ];
          /** `s` goes along the site and `t` along the length, from its lower end. */
          const corner = (s: number, t: number): Point => {
            const far = isBack ? 1 - t : t;
            return isLong
              ? between(between(a, d, far), between(b, c, far), s)
              : between(between(a, b, far), between(d, c, far), s);
          };
          const surface = (s: number, t: number): Point => {
            const [x, y, z] = corner(s, t);
            const loose = 4 * s * (1 - s);
            const ripple = RIPPLE * Math.sin(9 * s + 1.5 * t + phase) * Math.sin(Math.PI * t);
            return [x, y - loose * (SAG * 4 * t * (1 - t) + ripple), z];
          };
          const grid = spread(steps, steps, surface);
          const color = this.random.chance(0.06) ? this.paint(1) : colors[length]!;
          // Each thread of it is pulled along its own slope, so it lies on its bars all the time.
          const along = isLong ? 0 : 2;
          const [begin, end] = [a[along], c[along]];
          const origin: Origin = (at) => corner((at[along] - begin) / (end - begin), 0);
          const isTurned = isLong !== isBack;
          const turn = raising.part(
            begins,
            origin,
            (shape) =>
              this.sheet(shape, grid, isTurned, (_point, _down, i) =>
                toned(color, isFine && (i === 0 || i === steps.length - 1) ? 0.78 : 1),
              ),
          );
          begins = reached(turn, NEXT);
        }
      }
    }
    if (isFine) this.eaves(isLong ? [0, 2] : [1, 3], colors);
  }

  /** The ends of the roof hang down over the walls. */
  private eaves(sides: readonly number[], colors: readonly Rgb[]): void {
    const { raising, random, frame } = this;
    for (const wall of wallsOf(frame).filter(({ side }) => sides.includes(side)))
      for (let field = 0; field < wall.fields; field += 1) {
        const [from, to] = [wall.lines[field]!, wall.lines[field + 1]!];
        if (this.acts) raising.act = this.acts.roof(field, (from + to) / 2, wall.side % 2 === 1, 1);
        const phase = random.uniform() * 6;
        const top = (s: number): number => lerp(wall.high(field), wall.high(field + 1), s) + 0.01;
        const grid = spread(even(12), [0, 0.12, 0.45, 0.92, 1], (s, t) => {
          const free = Math.sin(Math.PI * s) ** 0.6;
          const deep = EAVES * (0.75 + 0.25 * Math.sin(5 * s + phase)) * t;
          // It lies over the bar at the edge, and goes behind the poles.
          const lap = 0.115 + 0.025 * t * Math.sin(11 * s + phase);
          const out = 0.015 + free * lap * Math.min(1, 9 * t);
          return wall.at(lerp(from, to, s), top(s) - deep, out);
        });
        const color = colors[Math.min(colors.length - 1, field)]!;
        const isTurned = wall.side < 2 === (wall.side % 2 === 0);
        raising.part(
          ROOF + laterAt(frame, wall.at(from, 0, 0)),
          (at) => {
            const s = ((wall.side % 2 === 0 ? at[0] : at[2]) - from) / (to - from);
            return [at[0], top(s), at[2]];
          },
          (shape) => this.sheet(shape, grid, isTurned, (_, k) => toned(color, k > 2 ? 0.72 : 0.92)),
        );
      }
  }

  /** A smooth sheet through a grid of points. */
  private sheet(
    shape: Shape,
    grid: readonly (readonly Point[])[],
    isTurned: boolean,
    colorAt: (at: Point, down: number, across: number) => Rgb,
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
        const color = colorAt(point, k, i);
        shape.use({
          color,
          gloss: this.glow(point, color),
          finish: FINISH.membrane,
          slot: 0,
        });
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
}

/**
 * The cloth on a scaffold: strips that hang down between its poles, one over the other so that rain
 * runs off, and a roof that lies over its bars.
 *
 * Behind it, a building may change in ways that nobody has to believe. Work goes on under lamps, so by
 * night the cloth glows.
 */

import { RandomStream } from '../../core/random.ts';
import type { Rgb } from '../look.ts';
import { laterAt, BARS, isLeftOut, wallsOf, type Frame, type Wall } from './frame.ts';
import { FINISH, type ObjectModel } from './model.ts';
import { outOfPlane, reached, type Raising } from './raising.ts';
import { frameOf, raisedModel } from './scaffold.ts';
import type { Point, Shape } from './shape.ts';

/** A strip hangs down over two bars, and a little over the next strip. No strip is lower than this. */
const STRIP = 2 * BARS;
const LAPS = 0.16;
const LOWEST = 0.9;
/** So much of a strip hangs when people begin with the one below it. */
const BELOW = 0.4;
/** When people begin with the roof, in meters of work. By then, its bars are there. */
const ROOF = 3.2;
/** How far the roof hangs in the middle of a field, in meters. */
const SAG = 0.16;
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

const toned = ([r, g, b]: Rgb, light: number): Rgb => [r * light, g * light, b * light];
const between = (a: Point, b: Point, t: number): Point => [
  a[0] + (b[0] - a[0]) * t,
  a[1] + (b[1] - a[1]) * t,
  a[2] + (b[2] - a[2]) * t,
];

/** Lamps of the site hang under the roof, one toward each end of it. */
function lampsOf({ xs, zs, heights }: Frame): Point[] {
  const [wide, deep] = [xs.at(-1)! - xs[0]!, zs.at(-1)! - zs[0]!];
  return [0.24, 0.76].map((share) => {
    const [s, t] = wide >= deep ? [share, 0.5] : [0.5, share];
    const [column, row] = [Math.round(s * (xs.length - 1)), Math.round(t * (zs.length - 1))];
    return [xs[0]! + s * wide, 0.7 * heights[row * xs.length + column]!, zs[0]! + t * deep];
  });
}

export function scaffoldCloth(number: number): ObjectModel {
  const frame = frameOf(number);
  const lamps = lampsOf(frame);
  // Light comes through all of the cloth. These stand for that on the ground, in the air, and afar.
  const windows = wallsOf(frame).slice(0, 4).map((wall) => ({
    center: wall.at((wall.lines[0]! + wall.lines.at(-1)!) / 2, 1.2, 0),
    heading: (wall.side * Math.PI) / 2,
    ...{ width: 1.6, height: 1, room: 0 },
  }));
  return raisedModel(
    (raising, isFine) => new Weaver(frame, lamps, raising, isFine).build(),
    { lamps: lamps.map((at) => ({ at, room: 0 })), windows },
  );
}

/** The points of a surface in so many steps along both of its shares. */
const spread = (columns: number, rows: number, at: (s: number, t: number) => Point): Point[][] =>
  Array.from({ length: columns + 1 }, (_, i) =>
    Array.from({ length: rows + 1 }, (_, k) => at(i / columns, k / rows)),
  );

class Weaver {
  private readonly frame: Frame;
  private readonly lamps: readonly Point[];
  private readonly raising: Raising;
  private readonly isFine: boolean;
  private readonly random: RandomStream;
  private readonly cloth: Rgb;

  constructor(
    frame: Frame,
    lamps: readonly Point[],
    raising: Raising,
    isFine: boolean,
  ) {
    this.frame = frame;
    this.lamps = lamps;
    this.raising = raising;
    this.isFine = isFine;
    this.random = new RandomStream('site cloth', JSON.stringify(frame));
    this.cloth = this.random.pick(CLOTHS);
  }

  build(): void {
    for (const wall of wallsOf(this.frame))
      for (let field = 0; field < wall.fields; field += 1) this.hang(wall, field);
    this.cover();
  }

  /** Share of the light inside that comes through. It is bright close to a lamp, and in pale cloth. */
  private glow([x, y, z]: Point, [r, g, b]: Rgb): number {
    const near = this.lamps.map((at) => Math.hypot(at[0] - x, at[1] - y, at[2] - z));
    const light = 0.025 + 0.6 * Math.exp(-Math.min(...near) / 1.5);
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
    const columns = isFine ? 10 : 2;
    let begins = laterAt(this.frame, wall.at((from + to) / 2, 0, 0));
    const fold = random.between(1.2, 2.6);
    const phase = random.uniform() * 6;
    for (let strip = 0; strip < count; strip += 1) {
      const color = this.paint();
      const isLast = strip === count - 1;
      const rows = isFine ? (isLast ? 5 : 4) : isLast ? 2 : 1;
      const start = (share: number): number => (strip === 0 ? top(share) : bars[strip - 1]!);
      const foot = isLast ? lowest : bars[strip]! - LAPS;
      // An upper strip lies over the lower one.
      const out = 0.012 * (count - 1 - strip);
      const slack = random.between(0.03, 0.09);
      const surface = (s: number, t: number, more = 0): Point => {
        const wave = Math.sin(Math.PI * s);
        // It is tied to the poles, and between them the lower edge hangs in folds.
        const folds = 0.045 * (0.35 + 0.65 * t) * Math.sin(fold * 6.28 * s + phase + strip);
        const bulge = wave * (slack * Math.sin(Math.PI * t) + folds);
        const lift = isLast && !isGate ? 0 : 0.05 * t * wave * Math.sin(5 * s + phase);
        const y = start(s) + (foot - start(s)) * t + lift;
        return wall.at(from + (to - from) * s, y, out + Math.max(-0.05, bulge) + more);
      };
      // It unrolls from the edge of the roof, or from its bar.
      const origin = (at: Point): Point => {
        const share = ((wall.side % 2 === 0 ? at[0] : at[2]) - from) / (to - from);
        return [at[0], start(share), at[2]];
      };
      const isTurned = wall.side < 2 === (wall.side % 2 === 0);
      const grid = spread(columns, rows, surface);
      const turn = raising.part(begins, origin, (shape) =>
        // Cloth is darker at its foot, where it is wet and dirty.
        this.sheet(shape, grid, isTurned, ([, y]) =>
          toned(color, 0.68 + 0.32 * Math.min(1, Math.max(0, y) / 0.9)),
        ),
      );
      begins = reached(turn, isLast ? 1 : BELOW);
      const isMended = random.chance(0.2) && !isGate && to - from > 1.4;
      // From afar nobody sees a mended hole, and all else has to be the same there.
      if (!isFine || !isMended) continue;
      const own = new RandomStream('patch', wall.side, field, strip);
      const long = Math.max(0.8, start(0.5) - foot);
      const [wide, tall] = [own.between(0.45, 0.75) / (to - from), own.between(0.35, 0.65) / long];
      const [s, t] = [own.between(0.15, 0.85 - wide), own.between(0.12, 0.85 - tall)];
      const rag = toned(own.pick(RAGS), own.between(0.8, 1.15));
      const patch = spread(4, 3, (i, k) => surface(s + wide * i, t + tall * k, 0.012));
      raising.part(turn, origin, (shape) => this.sheet(shape, patch, isTurned, () => rag));
    }
    if (isGate) this.curtains(wall, field, begins);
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

  /** The roof, field by field. */
  private cover(): void {
    const { raising, frame, isFine } = this;
    const { xs, zs, heights } = frame;
    const isLong = xs.at(-1)! - xs[0]! >= zs.at(-1)! - zs[0]!;
    const steps = isFine ? 5 : 2;
    const node = (column: number, row: number): Point => [
      xs[column]!,
      heights[row * xs.length + column]!,
      zs[row]!,
    ];
    // One length of cloth reaches from wall to wall, so the fields of a row have one color.
    const [rows, columns] = [zs.length - 1, xs.length - 1];
    const colors = Array.from({ length: isLong ? columns : rows }, () => this.paint(0.1));
    for (let row = 0; row < rows; row += 1)
      for (let column = 0; column < columns; column += 1) {
        if (isLeftOut(frame, column, row)) continue;
        const [a, b, c, d] = [
          node(column, row),
          node(column + 1, row),
          node(column + 1, row + 1),
          node(column, row + 1),
        ];
        const grid = spread(steps, steps, (s, t) => {
          const [x, y, z] = between(between(a, d, t), between(b, c, t), s);
          return [x, y - SAG * 16 * s * (1 - s) * t * (1 - t), z];
        });
        const color = this.random.chance(0.06) ? this.paint(1) : colors[isLong ? column : row]!;
        const middle = between(a, c, 0.5);
        raising.part(
          ROOF + laterAt(frame, middle),
          outOfPlane(a, isLong ? [1, 0, 0] : [0, 0, 1]),
          (shape) => this.sheet(shape, grid, true, () => color),
        );
      }
  }

  /** A smooth sheet through a grid of points. */
  private sheet(
    shape: Shape,
    grid: readonly (readonly Point[])[],
    isTurned: boolean,
    colorAt: (at: Point) => Rgb,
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
        const color = colorAt(point);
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

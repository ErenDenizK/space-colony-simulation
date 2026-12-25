/**
 * The shell of ice over a deep sea, and the long lines in which it has broken.
 *
 * Tides knead such a shell, and a shell that cools and grows thicker is pulled apart from within. It
 * tears along lines that run on for a large part of the planet. The pull turns in the course of time,
 * so all lines of one direction are of one age, and the younger ones cut the older. Water comes up in
 * a crack, freezes, and is pushed out on both sides as a pair of ridges. Where the shell has parted,
 * new ice fills a wide band, and what crossed it before stands apart on both sides.
 *
 * As for craters, one definition serves the ground (`Terrain`) and the shader (`shaders/shell.ts`).
 * Nothing is stored but nine sets of lines, three sizes in three ages. So the same line is there from
 * orbit, from a hill, and on foot. A place is in meters from the middle of the planet.
 */

import { TAU, clamp, lerp, power, smoothstep } from '../core/math.ts';
import { RandomStream } from '../core/random.ts';
import type { PlanetFacts } from '../core/planet/physics.ts';
import { scramble } from './craters.ts';
import type { Look } from './look.ts';
import type { Vector } from './terrain.ts';

/** How the shell of a frozen sea is. */
export interface ShellLook {
  /** Thickness in kilometers, or 0 without a frozen sea. */
  kilometers: number;
  /** How much the lines have to say, from 0 on thin ice, which wind and waves break, to 1. */
  share: number;
  /** How hard the shell is worked: 0 is cold, old, and worn, and 1 is young all over. */
  worked: number;
}

/** Heat that ice at 1 K lets through 1 m for each kelvin, in W/m/K. It falls with 1/T (Klinger 1980). */
const ICE_CONDUCTION = 567;
const MELTING_KELVIN = 273;

/**
 * A shell grows until as much heat leaves through it as comes up from below. With what ice lets
 * through at each temperature, that gives its thickness.
 */
export function shellThickness(surfaceKelvin: number, heatFromBelow: number): number {
  if (surfaceKelvin >= MELTING_KELVIN) return 0;
  const watts = Math.max(heatFromBelow, 1e-4);
  return (ICE_CONDUCTION * Math.log(MELTING_KELVIN / surfaceKelvin)) / watts / 1000;
}

/**
 * A thin shell breaks more easily than a thick one, and tides break it again and again. The limits are
 * invented: Europa has a shell of about 20 km and about 0.05 W/m² from tides, and its lines are young.
 */
export function shellOf(facts: PlanetFacts, frozen: boolean): ShellLook {
  if (!frozen) return { kilometers: 0, share: 0, worked: 0 };
  const kilometers = shellThickness(facts.surfaceKelvin, facts.heatFromBelow);
  const tides = smoothstep(0.001, 0.05, facts.tidalHeat);
  const thin = smoothstep(24, 3, kilometers);
  return {
    kilometers,
    share: smoothstep(0.3, 1.5, kilometers),
    worked: clamp(0.06 + 0.6 * thin + 0.6 * tides, 0, 1),
  };
}

/** Three sizes of lines in three ages. */
export const CLEFTS = 9;
/** Numbers of one set in the shader. */
export const CLEFT_NUMBERS = 16;

/**
 * Sizes, all invented: distance between two lines in meters, half the width of one, from narrow to
 * broad, as a share of it, and the height of a ridge as a share of half the width. The planet of the
 * picture is about a hundred times smaller than a real one, and so are the widest of these lines.
 */
const SIZES = [
  { spacing: 15000, narrow: 0.009, broad: 0.024, steep: 0.13 },
  { spacing: 2600, narrow: 0.008, broad: 0.021, steep: 0.2 },
  { spacing: 520, narrow: 0.011, broad: 0.021, steep: 0.55 },
] as const;

/** Size and age of the sets, from young to old. */
const ORDER = [
  [0, 0],
  [2, 0],
  [1, 0],
  [0, 1],
  [1, 1],
  [2, 1],
  [2, 2],
  [1, 2],
  [0, 2],
] as const;

/** How the lines bend: share of the distance between two, and the way after which it repeats. */
export const BENDS = { far: 0.1, farWay: 5.3, near: 0.035, nearWay: 1.3 } as const;
/** Sizes of the shape of a line, in halves of its width. */
export const LINE = { crest: 0.95, soft: 0.42, worn: 0.24, trough: 0.38, band: 1.9 } as const;
/** Domes and jumbled fields: cells along the planet's radius, and the largest one as a share of a cell. */
export const PATCHES = { across: 5, small: 0.07, large: 0.18, off: 0.12, sunk: 0.38 } as const;
/** Nobody founds a town on a ridge. Lines end in this distance from the town, in meters. */
export const CLEAR_OF_LINES = [230, 620] as const;

/** Water so deep, in meters, lets the ice over it move freely. */
export const SWIMS_FROM = 25;

/** One set of lines: how they lie, how many there are, and what has become of them. */
interface Cleft {
  /** Direction across the lines, one along them, and the third. */
  across: Vector;
  along: Vector;
  third: Vector;
  spacing: number;
  offset: number;
  narrow: number;
  broad: number;
  steep: number;
  /** Share of the places for a line that hold one. */
  many: number;
  /** 0 is new, and 1 is old and worn. */
  worn: number;
  seed: number;
}

const dot = (a: Vector, b: Vector): number => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const cross = (a: Vector, b: Vector): Vector => [
  a[1] * b[2] - a[2] * b[1],
  a[2] * b[0] - a[0] * b[2],
  a[0] * b[1] - a[1] * b[0],
];
const unit = (a: Vector): Vector => {
  const length = Math.sqrt(dot(a, a));
  return [a[0] / length, a[1] / length, a[2] / length];
};
const bell = (x: number): number => Math.exp(-x * x);
/** From 0 to 1. */
const lot = (whole: number): number => (whole & 0xffff) / 0xffff;

/** Height of a line across its width, in heights of its ridge. `x` is in halves of its width. */
export function lineProfile(kind: number, x: number, worn: number): number {
  if (kind < 0.58) {
    const soft = LINE.soft + LINE.worn * worn;
    return bell((x - LINE.crest) / soft) - 0.4 * bell(x / LINE.trough);
  }
  if (kind < 0.8) return 0.22 * bell((x - 1.1) / 0.35) - 0.6 * bell(x / 0.5);
  const inside = 1 - smoothstep(LINE.band - 0.2, LINE.band + 0.15, x);
  return inside * (0.16 + 0.07 * Math.cos(9 * x));
}

/** How much of what is older a line hides. */
export function lineCovers(kind: number, x: number): number {
  if (kind < 0.58) return smoothstep(2.2, 1.3, x);
  if (kind < 0.8) return smoothstep(1.7, 1, x);
  return 1 - smoothstep(LINE.band - 0.2, LINE.band + 0.15, x);
}

/** The lines in the shell of one planet. */
export class Shell {
  /** How much the lines have to say, from 0 to 1. */
  readonly share: number;
  /** Share of the places for a dome or a jumbled field that hold one. */
  readonly risen: number;
  readonly seed: number;
  private readonly clefts: readonly Cleft[];
  private readonly radius: number;
  /** How high ice piles up here, where 1 is usual on Earth. */
  readonly tall: number;

  constructor({ key, radius, gravity, sea }: Pick<Look, 'key' | 'radius' | 'gravity' | 'sea'>) {
    const { share, worked, kilometers } = sea.shell;
    this.share = share;
    this.radius = radius;
    this.risen = 0.12 + 0.75 * worked * smoothstep(40, 4, kilometers);
    // Where a stone weighs less, more of them lie on each other.
    this.tall = clamp(Math.sqrt(9.8 / gravity), 0.7, 1.6);
    const random = new RandomStream(key, 'shell');
    this.seed = random.integer(0, 4000);
    // A thick shell bends less, so its lines lie farther apart (the power is invented).
    const apart = clamp(power(Math.max(kilometers, 0.1) / 10, 0.25), 0.7, 1.35);
    // Three directions far from each other, so that at least two of them are lines at any place.
    const first = unit([random.normal(), random.normal(), random.normal()]);
    const second = unit(cross(first, unit([random.normal(), random.normal(), random.normal()])));
    const thirdWay = cross(first, second);
    this.clefts = ORDER.map(([size, age], i) => {
      const { spacing, narrow, broad, steep } = SIZES[size]!;
      const wide = size === 2 ? spacing : spacing * apart;
      const base = [first, second, thirdWay][age]!;
      const stray = (): number => random.normal(0, 0.16);
      const across = unit([base[0] + stray(), base[1] + stray(), base[2] + stray()]);
      const helper: Vector = Math.abs(across[1]) < 0.8 ? [0, 1, 0] : [1, 0, 0];
      const along = unit(cross(across, helper));
      return {
        across,
        along,
        third: cross(across, along),
        spacing: wide,
        offset: random.uniform(),
        narrow: narrow * wide,
        broad: broad * wide,
        steep: steep * this.tall,
        // A dead shell keeps what broke it when it was young.
        many:
          Math.round(100 * clamp([worked * worked, worked, 0.35 + 0.6 * worked][age]!, 0, 0.95)) /
          100,
        worn: clamp(0.5 * age * (1.25 - 0.5 * worked) + 0.35 * (1 - worked), 0, 1),
        seed: this.seed + i,
      };
    });
  }

  /** The numbers of all sets for the shader. */
  get numbers(): Float32Array {
    return new Float32Array(
      this.clefts.flatMap((c) => [
        ...c.across,
        c.spacing,
        ...c.along,
        c.offset,
        ...c.third,
        c.seed,
        c.narrow,
        c.broad,
        c.steep * (1 - 0.6 * c.worn),
        // How many as a whole number, and how worn behind the point.
        Math.round(c.many * 100) + Math.min(c.worn, 0.99),
      ]),
    );
  }

  /** Height of the shell above the still sea, in meters. `spacing` is the distance between samples. */
  heightAt(d: Vector, spacing: number): number {
    const foot = spacing * 1.1;
    const p: [number, number, number] = [
      d[0] * this.radius,
      d[1] * this.radius,
      d[2] * this.radius,
    ];
    const patch = this.patchAt(p, foot);
    let { high, cover } = patch;
    for (const c of this.clefts) {
      if (c.broad < foot * 0.12) continue;
      const slant = 1 - dot(c.across, d) ** 2;
      const open = smoothstep(0.12, 0.35, slant);
      if (open <= 0) continue;
      const [b, t] = [dot(p, c.along), dot(p, c.third)];
      const k = TAU / c.spacing;
      const phase = c.offset * TAU;
      const bend =
        BENDS.far *
          Math.sin((k * b) / BENDS.farWay + 1.9 * Math.sin((k * t) / 4.1 + phase * 3) + phase * 5) +
        BENDS.near * Math.sin((k * (b + 0.8 * t)) / BENDS.nearWay + phase * 7);
      const s = dot(p, c.across) / c.spacing + bend + c.offset;
      const cell = Math.floor(s);
      const [h1, h2] = scramble(cell + 4096, c.seed, 77);
      const [place, there, size, kind] = [lot(h1), lot(h1 >>> 16), lot(h2), lot(h2 >>> 16)];
      if (there >= c.many) continue;
      const root = Math.sqrt(slant);
      const far = ((s - cell - 0.3 - 0.4 * place) * c.spacing) / root;
      const goes = Math.sin((k * b) / 6 + size * TAU) + Math.sin((k * t) / 4.7 + kind * TAU);
      const keep = smoothstep(-1, -0.2, goes) * open;
      if (keep <= 0) continue;
      const wide =
        lerp(c.narrow, c.broad, size * size) *
        (0.5 + 0.5 * keep) *
        (1 +
          0.13 * Math.sin(b / (1.9 * c.broad) + 2.3 * Math.sin(t / (4.3 * c.broad)) + phase) +
          0.1 * Math.sin((b - t) / (5.3 * c.broad) + 3 * Math.sin(b / (7.7 * c.broad))));
      const drawn = Math.max(wide, foot);
      const thin = wide / drawn;
      const x = Math.abs(far) / drawn;
      if (x < 3.6) {
        const rise = wide * c.steep * (1 - 0.6 * c.worn) * thin * keep;
        high += rise * lineProfile(kind, x, c.worn) * (1 - cover);
        cover = Math.max(cover, lineCovers(kind, x) * keep * 0.9);
      }
      // What is older stands apart on both sides.
      const moved = Math.sign(far) * Math.exp(-Math.abs(far) / (0.12 * c.spacing)) * keep * wide;
      const out: Vector = [
        (c.across[0] - d[0] * dot(c.across, d)) / root,
        (c.across[1] - d[1] * dot(c.across, d)) / root,
        (c.across[2] - d[2] * dot(c.across, d)) / root,
      ];
      const way = kind < 0.8 ? cross(d, out) : out;
      const by = moved * (kind < 0.8 ? 1.4 : -LINE.band);
      p[0] += way[0] * by;
      p[1] += way[1] * by;
      p[2] += way[2] * by;
    }
    return high;
  }

  /**
   * Warm ice rises through a shell. It lifts a dome, or it melts a field of it, whose pieces then lie
   * as they froze. In such a field, `p` moves to where its piece came from.
   */
  private patchAt(p: [number, number, number], foot: number): { high: number; cover: number } {
    const nothing = { high: 0, cover: 0 };
    const size = this.radius / PATCHES.across;
    const cell = [Math.floor(p[0] / size), Math.floor(p[1] / size), Math.floor(p[2] / size)];
    const [h1, h2, h3] = scramble(cell[0]! + 512, cell[1]! + 512, cell[2]! + 512 + this.seed);
    if (lot(h3) >= this.risen) return nothing;
    const at = [lot(h1), lot(h1 >>> 16), lot(h2)].map((l, i) => (cell[i]! + 0.3 + 0.4 * l) * size);
    const from = Math.sqrt(at[0]! ** 2 + at[1]! ** 2 + at[2]! ** 2);
    if (Math.abs(from - this.radius) > PATCHES.off * size) return nothing;
    const up: Vector = [at[0]! / from, at[1]! / from, at[2]! / from];
    const reach = size * lerp(PATCHES.small, PATCHES.large, lot(h2 >>> 16));
    const to: Vector = [
      p[0] - up[0] * this.radius,
      p[1] - up[1] * this.radius,
      p[2] - up[2] * this.radius,
    ];
    const uneven =
      1 +
      0.1 * Math.sin((to[0] * 5) / reach + 2 * Math.sin((to[1] * 4) / reach)) +
      0.08 * Math.sin((to[2] * 9) / reach + 1);
    const x = (Math.sqrt(dot(to, to)) / reach) * uneven;
    if (x >= 1) return nothing;
    if (lot(h3 >>> 16) < 0.5) {
      const dome = (1 - x * x) ** 2;
      return { high: 0.028 * reach * dome * this.tall, cover: 0 };
    }
    const inside = smoothstep(1, 0.93, x);
    const [e1, e2] = basisAt(up);
    const wide = clamp(reach * 0.21, 60, 300);
    const piece = pieceAt(dot(to, e1) / wide, dot(to, e2) / wide, h1 & 0xffff);
    // Many pieces have gone down.
    const stands = piece.lot < PATCHES.sunk ? 0 : inside;
    const whole = smoothstep(0.05, 0.05 + Math.max(0.05, foot / wide), piece.edge) * stands;
    for (let i = 0; i < 3; i += 1)
      p[i]! += (e1[i]! * piece.moved[0] + e2[i]! * piece.moved[1]) * wide * inside;
    return {
      high: (whole * (3 + 9 * piece.lot) - 5) * inside * this.tall,
      cover: inside * (1 - whole),
    };
  }
}

/** Two directions along the ground at a place. */
export function basisAt(up: Vector): [Vector, Vector] {
  const helper: Vector = Math.abs(up[1]) < 0.8 ? [0, 1, 0] : [1, 0, 0];
  const first = unit(cross(up, helper));
  return [first, cross(up, first)];
}

/** The piece of a jumbled field that a place lies on, all in widths of a piece. */
function pieceAt(
  x: number,
  y: number,
  seed: number,
): { edge: number; lot: number; moved: [number, number] } {
  const [cx, cy] = [Math.floor(x), Math.floor(y)];
  let [near, next] = [9, 9];
  let [ax, ay, bx, by] = [0, 0, 0, 0];
  let [own, turn] = [0, 0];
  for (let i = -1; i <= 1; i += 1)
    for (let j = -1; j <= 1; j += 1) {
      const [h1, h2] = scramble(cx + i + 512, cy + j + 512, seed);
      const tx = cx + i + 0.05 + 0.9 * lot(h1) - x;
      const ty = cy + j + 0.05 + 0.9 * lot(h1 >>> 16) - y;
      const d = tx * tx + ty * ty;
      if (d < near) {
        [next, bx, by] = [near, ax, ay];
        [near, ax, ay, own, turn] = [d, tx, ty, lot(h2), lot(h2 >>> 16)];
      } else if (d < next) [next, bx, by] = [d, tx, ty];
    }
  const [wx, wy] = [bx - ax, by - ay];
  const length = Math.max(Math.sqrt(wx * wx + wy * wy), 1e-5);
  const edge = (0.5 * ((ax + bx) * wx + (ay + by) * wy)) / length;
  // It has turned around its middle, which lies at (ax, ay) from here.
  const angle = (turn - 0.5) * 1.5;
  const [s, c] = [Math.sin(angle), Math.cos(angle)];
  return { edge, lot: own, moved: [ax - (c * ax - s * ay), ay - (s * ax + c * ay)] };
}

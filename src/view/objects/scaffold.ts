/**
 * The scaffold that people put around a building site.
 *
 * They dig in poles close around the place, tie others across from one to the next, and lay a roof of
 * bars over it. Where the ground is free, a second row of poles carries boards to walk on. What lies
 * around looks for a free place as well, or is left out. Cloth hangs on all of it, see
 * `site-cloth.ts`, and every part has its turn, see `raising.ts`.
 */

import { RandomStream } from '../../core/random.ts';
import type { Rgb } from '../look.ts';
import { Acts, frameAround, laterAt, BARS, isLeftOut, THICK, wallsOf, type Frame, type Lot, type Wall } from './frame.ts';
import type { ObjectMesh, ObjectModel } from './model.ts';
import {
  MOST_ACTS,
  outOfPlane,
  Raising,
  reached,
  type PieceModel,
  type RaisedModel,
  type Turn,
} from './raising.ts';
import type { Point, Shape } from './shape.ts';

/** Bars over the way through a gate are higher than this, in meters. */
const OVER_HEAD = 2.3;
/** Distance of the poles, of the bars on them, and of the outer poles from the cloth. */
const POLE_OUT = 0.07;
const BAR_OUT = 0.14;
const DECK_OUT = 1.05;
/** Height of the boards that people walk on. */
const DECK = 2.1;

const POLE: Rgb = [0.3, 0.225, 0.135];
/** How far a brace rises on each meter along the wall. */
const STEEPEST_BRACE = 1.6;
const LASHING: Rgb = [0.1, 0.095, 0.085];
const BOARD: Rgb = [0.29, 0.225, 0.145];

const toned = ([r, g, b]: Rgb, light: number): Rgb => [r * light, g * light, b * light];

/** All frames that a site has asked for so far. The number of one is its place in this list. */
const frames: Frame[] = [];
const numbers = new Map<string, number>();

/** The number of the scaffold around a lot. */
export function scaffoldAround(lot: Lot): number {
  const frame = frameAround(lot);
  const key = JSON.stringify(frame);
  const known = numbers.get(key);
  if (known !== undefined) return known;
  numbers.set(key, frames.length);
  return frames.push(frame) - 1;
}

/** How many scaffolds there are by now. There is always one. */
export function scaffoldCount(): number {
  if (frames.length === 0) {
    const bulk = { x: -3, z: -2, columns: 6, rows: 4, heights: Array<number>(24).fill(3) };
    scaffoldAround({ blocks: [{ bulk, scale: 1, half: [3, 2] }] });
  }
  return frames.length;
}

/** The frame that a scaffold and its cloth have in common. */
export const frameOf = (number: number): Frame => frames[number]!;

/** Lets `draw` make all parts of something, once with all that is fine, or as a plain one. */
const raisedBy = (draw: (raising: Raising, isFine: boolean) => void, isFine: boolean): Raising => {
  const raising = new Raising();
  draw(raising, isFine);
  raising.build();
  return raising;
};
type Lit = Partial<Pick<ObjectModel, 'lamps' | 'windows'>>;

/** A model of a fine mesh and a plain one, each of which is made when somebody asks for it. */
function modelBy(make: (isFine: boolean) => ObjectMesh, lit: Lit): PieceModel {
  const levels = [true, false].map((isFine) => ({
    error: isFine ? 0 : 0.1,
    mesh: null as ObjectMesh | null,
    request(): void {
      this.mesh ??= make(isFine);
    },
  }));
  // Whoever asks for the size of a thing may never see it, and a far eye needs only the plain one.
  const plain = levels[1]!;
  plain.request();
  const { boundingBox: box } = plain.mesh!.geometry.computeBoundingBox() ?? plain.mesh!.geometry;
  return {
    width: 2 * Math.max(-box!.min.x, box!.max.x),
    depth: 2 * Math.max(-box!.min.z, box!.max.z),
    height: box!.max.y,
    ...{ levels, lamps: [], windows: [], stands: [], outside: null, hosted: false },
    ...{ joints: null, door: null },
    ...lit,
    forget: () => {
      for (const level of levels) level.mesh = null;
    },
  };
}

/** What the scaffold and the cloth have in common. `drawn` gives its parts, fine or plain. */
export function raisedModel(drawn: (isFine: boolean) => Raising, lit: Lit = {}): RaisedModel {
  const known = new Map<boolean, Raising>();
  const of = (isFine: boolean): Raising => {
    const raising = known.get(isFine) ?? drawn(isFine);
    known.set(isFine, raising);
    return raising;
  };
  const model = modelBy((isFine) => of(isFine).build(), lit);
  return {
    ...model,
    acts: of(false).acts,
    stirs: (before, now) => of(false).stirs(before, now),
    forget: () => {
      known.clear();
      model.forget();
    },
  };
}

/** The same for what is made on its own and has no pieces. */
export const raisedAlone = (draw: (raising: Raising, isFine: boolean) => void): RaisedModel =>
  raisedModel((isFine) => raisedBy(draw, isFine));

/** People work at no more than so many sites at once, and at each of them with poles and cloth. */
const SITES_KEPT = 4;

/**
 * Keeps what was drawn for the last few sites where people build act by act. Every bar and every
 * strip that somebody has in their hands is cut out of that, whether the whole is seen or not.
 */
export class Drawings {
  private readonly kept = new Map<string, Raising>();
  private readonly draw: (frame: Frame, raising: Raising, isFine: boolean) => void;

  constructor(draw: (frame: Frame, raising: Raising, isFine: boolean) => void) {
    this.draw = draw;
  }

  of(number: number, isFine: boolean): Raising {
    const frame = frameOf(number);
    const key = `${number} ${isFine}`;
    const raising =
      this.kept.get(key) ?? raisedBy((one, fine) => this.draw(frame, one, fine), isFine);
    if (!frame.isInActs) return raising;
    // The last one that somebody has asked for comes last, and the first one goes.
    this.kept.delete(key);
    this.kept.set(key, raising);
    if (this.kept.size > 2 * SITES_KEPT) this.kept.delete(this.kept.keys().next().value!);
    return raising;
  }
}

const scaffolds = new Drawings((frame, raising, isFine) =>
  new Builder(frame, raising, isFine).build(),
);

/** The poles, what ties them together, and everything that lies around such a place. */
export const scaffoldFrame = (number: number): RaisedModel =>
  raisedModel((isFine) => scaffolds.of(number, isFine));

/**
 * One act of the work on a scaffold alone, which is drawn apart from all that stands already. The
 * number of a version holds that of the scaffold and that of the act.
 */
export const actVariant = (number: number, act: number): number => number * MOST_ACTS + act;
/** What goes up in one act alone, out of the drawing of the whole. */
export const actModel = (drawings: Drawings, variant: number, lit: Lit): PieceModel =>
  modelBy(
    (isFine) =>
      drawings.of(Math.floor(variant / MOST_ACTS), isFine).cutAct(variant % MOST_ACTS),
    lit,
  );

/** Most bars of one act, and the version of one of them, see `actVariant`. */
export const MOST_STICKS = 40;
/** The version of one bar, by its scaffold, its act, and its number there. */
export const stickVariant = (number: number, act: number, stick: number): number =>
  actVariant(number, act) * MOST_STICKS + stick;
/** One bar of a scaffold alone, as somebody carries it. */
export function scaffoldStick(variant: number): PieceModel {
  const act = Math.floor(variant / MOST_STICKS);
  return modelBy(
    (isFine) =>
      scaffolds
        .of(Math.floor(act / MOST_ACTS), isFine)
        .cutStick(act % MOST_ACTS, variant % MOST_STICKS),
    {},
  );
}

interface Pole extends Turn {
  top: number;
}

class Builder {
  private readonly frame: Frame;
  private readonly walls: readonly Wall[];
  private readonly random: RandomStream;
  private readonly raising: Raising;
  private readonly isFine: boolean;
  private readonly round: number;
  /** The top of each pole and when it goes up, by the number of its crossing. */
  private readonly poled = new Map<number, Pole>();
  private readonly acts: Acts | null;

  constructor(frame: Frame, raising: Raising, isFine: boolean) {
    this.frame = frame;
    this.walls = wallsOf(this.frame);
    this.random = new RandomStream('scaffold', JSON.stringify(frame));
    this.raising = raising;
    this.isFine = isFine;
    this.round = isFine ? 7 : 4;
    this.acts = frame.isInActs ? new Acts(frame) : null;
  }

  build(): void {
    this.poles();
    this.across();
    this.roof();
    // People walk around such a site with all that they need, and put things up from the ground.
    if (this.acts) return;
    const decks = this.decks();
    this.hoist(decks);
    this.supplies(decks);
  }

  /** Wood of a tone of its own. */
  private get wood(): { color: Rgb; gloss: number } {
    return { color: toned(POLE, this.random.between(0.7, 1.25)), gloss: 0.08 };
  }

  /** When a pole of a wall reaches a height, so that something can be tied to it there. */
  private reaches(wall: Wall, line: number, y: number): number {
    return this.passes(this.poled.get(wall.node(line))!, y);
  }

  /** When the top of a pole that comes out of the ground passes a height. */
  private passes(pole: Pole, y: number): number {
    const { buried } = this.frame;
    return reached(pole, (y + buried) / (pole.top + buried));
  }

  private pole(foot: Point, top: number, radius = 0.058): Pole {
    const [x, , z] = foot;
    // Poles are trees, or what stands in for them. No two are alike, and none is quite straight.
    const lean = [this.random.between(-0.04, 0.04), this.random.between(-0.04, 0.04)] as const;
    this.raising.shape.use(this.wood);
    const turn = this.raising.bar(
      laterAt(this.frame, foot),
      [x, -this.frame.buried, z],
      [x + lean[0], top, z + lean[1]],
      radius,
      this.round,
      radius * 0.72,
    );
    return { ...turn, top };
  }

  private poles(): void {
    const { random, poled } = this;
    for (const wall of this.walls)
      wall.lines.forEach((along, line) => {
        const node = wall.node(line);
        const isCorner = line === 0 || line === wall.fields;
        // Two walls share the pole at a corner.
        if (poled.has(node)) return;
        if (this.acts) this.raising.act = this.acts.pole(wall, line);
        const top = wall.high(line) + random.between(0.2, isCorner ? 1 : 0.55);
        const place = wall.at(along, 0, POLE_OUT);
        if (isCorner) {
          const [ox, oz] = [Math.sign(place[0]), Math.sign(place[2])];
          if (wall.side % 2 === 0) place[0] += ox * POLE_OUT;
          else place[2] += oz * POLE_OUT;
        }
        poled.set(node, this.pole(place, top));
      });
  }

  /** Bars from pole to pole, braces, and the rope that holds them. */
  private across(): void {
    const { raising, random, round, isFine } = this;
    for (const wall of this.walls) {
      const { lines, fields } = wall;
      /** In the inner corner of a notch, a bar ends before the cloth of the other wall. */
      const pastEnd = (line: number): number => (line === wall.inner ? -0.05 : 0.15);
      for (let field = 0; field < fields; field += 1) {
        const [from, to] = [lines[field]!, lines[field + 1]!];
        if (this.acts) raising.act = this.acts.bars(wall, field);
        const levels = Math.max(1, Math.floor((wall.low(field) - 0.25) / BARS));
        for (let level = 1; level <= levels; level += 1) {
          const y = level * BARS;
          if (wall.isGate(field) && y < OVER_HEAD) continue;
          raising.shape.use(this.wood);
          // Wood is as long as it is, so it goes on a little beyond the pole.
          const past = random.between(0.08, 0.26);
          const begins = Math.max(...[field, field + 1].map((line) => this.reaches(wall, line, y)));
          raising.bar(
            begins,
            wall.at(from - (field === 0 ? pastEnd(0) : past), y + random.between(-0.05, 0.05), BAR_OUT),
            wall.at(to + (field === fields - 1 ? pastEnd(fields) : past), y, BAR_OUT),
            0.036,
            round,
          );
          if (!isFine) continue;
          // They tie it as soon as it is there.
          const knot = POLE_OUT + 0.03;
          raising.shape.use({ color: LASHING, gloss: 0.05 });
          raising.bar(
            begins,
            wall.at(from, y - 0.06, knot),
            wall.at(from, y + 0.06, knot),
            0.095,
            6,
          );
        }
        // Braces keep the corners square.
        const isEnd = field === 0 || field === fields - 1;
        if (wall.isGate(field) || !(isEnd || random.chance(0.18))) continue;
        // A pole at a corner stands a little beyond the last line.
        const beyond = field === 0 ? pastEnd(0) : field === fields - 1 ? pastEnd(fields) : 0.1;
        const [foot, head] = field === 0 ? [to, from - beyond] : [from, to + beyond];
        raising.shape.use(this.wood);
        // A steeper one would hold nothing.
        const end = Math.min(wall.low(field) - 0.2, 0.1 + STEEPEST_BRACE * (to - from));
        raising.bar(
          this.reaches(wall, field === 0 ? field : field + 1, end),
          wall.at(foot, 0.1, BAR_OUT + 0.03),
          wall.at(head, end, BAR_OUT + 0.03),
          0.032,
          round,
        );
      }
      // One long bar carries the edge of the roof.
      for (let field = 0; field < fields; field += 1) {
        if (this.acts) raising.act = this.acts.bars(wall, field);
        raising.shape.use(this.wood);
        raising.bar(
          Math.max(
            this.reaches(wall, field, wall.high(field)),
            this.reaches(wall, field + 1, wall.high(field + 1)),
          ),
          wall.at(lines[field]!, wall.high(field) - 0.08, 0.05),
          wall.at(lines[field + 1]!, wall.high(field + 1) - 0.08, 0.05),
          0.04,
          round,
        );
      }
    }
  }

  /** Bars over the building, from wall to wall, for the cloth to lie on. */
  private roof(): void {
    const { raising, frame } = this;
    const { xs, zs, heights } = frame;
    // They run the short way.
    const isAlongX = xs.at(-1)! - xs[0]! < zs.at(-1)! - zs[0]!;
    const [lines, steps] = isAlongX ? [zs, xs] : [xs, zs];
    const at = (line: number, step: number): Point => {
      const [column, row] = isAlongX ? [step, line] : [line, step];
      return [xs[column]!, heights[row * xs.length + column]! - 0.07, zs[row]!];
    };
    /** Whether the cloth has a field at either side of a line and after a step. */
    const isCovered = (line: number, step: number): boolean =>
      step >= 0 &&
      step + 1 < steps.length &&
      [line - 1, line].some((other) =>
        isAlongX ? !isLeftOut(frame, step, other) : !isLeftOut(frame, other, step),
      );
    for (let line = 1; line + 1 < lines.length; line += 1) {
      if (this.acts) raising.act = this.acts.roof(line, lines[line]!, isAlongX);
      const over = steps.flatMap((_, step) =>
        isCovered(line, step - 1) || isCovered(line, step) ? [step] : [],
      );
      const nodes = over.map((step) => (isAlongX ? line * xs.length + step : step * xs.length + line));
      const all = over.map((step) => at(line, step));
      // They come from both walls and meet in the middle.
      const middle = Math.floor(all.length / 2);
      const halves = [all.slice(0, middle + 1), all.slice(middle).toReversed()] as const;
      halves.forEach((half, i) => {
        const pole = this.poled.get((i === 0 ? nodes[0] : nodes.at(-1))!)!;
        let begins = this.passes(pole, half[0]![1]);
        half.slice(1).forEach((to, step) => {
          raising.shape.use(this.wood);
          const turn = raising.bar(begins, half[step]!, to, 0.038, this.isFine ? 5 : 3);
          // The next one is tied to its end.
          begins = reached(turn, 1);
        });
      });
    }
  }

  /** Boards on a second row of poles, wherever people find room for them, and a ladder up there. */
  private decks(): ReadonlySet<Wall> {
    const { raising, random, round } = this;
    const reach = DECK_OUT + THICK;
    const all = this.walls
      .flatMap((wall) =>
        wall
          .runs(
            (field) =>
              !wall.isGate(field) &&
              wall.low(field) > DECK + 0.3 &&
              wall.room[field]! >= reach,
          )
          .slice(0, 1)
          .map(([first, last]) => ({ wall, first, last, long: wall.lines[last + 1]! - wall.lines[first]! })),
      )
      .filter(({ long }) => long > 3)
      .sort((a, b) => b.long - a.long);
    for (const { wall, first, last } of all.slice(0, 2)) {
      const { lines } = wall;
      const [from, to] = [lines[first]!, lines[last + 1]!];
      const isOpen = (field: number): boolean => field >= first && field <= last;
      const outer = lines
        .slice(first, last + 2)
        .map((along) =>
          this.pole(wall.at(along, 0, DECK_OUT), DECK + random.between(1.05, 1.35), 0.05),
        );
      /** When the first board can lie on something. */
      let ready = 0;
      for (let line = first; line <= last + 1; line += 1) {
        const along = lines[line]!;
        const pole = outer[line - first]!;
        // Short bars carry the boards.
        raising.shape.use(this.wood);
        const short = raising.bar(
          Math.max(this.reaches(wall, line, DECK), this.passes(pole, DECK)),
          wall.at(along, DECK - 0.08, POLE_OUT),
          wall.at(along, DECK - 0.08, DECK_OUT + 0.14),
          0.036,
          round,
        );
        ready = Math.max(ready, reached(short, 1));
        if (!isOpen(line)) continue;
        for (const y of [DECK - 0.14, DECK + 0.95]) {
          raising.shape.use(this.wood);
          raising.bar(
            Math.max(this.passes(pole, y), this.passes(outer[line + 1 - first]!, y)),
            wall.at(along - 0.1, y, DECK_OUT + 0.08),
            wall.at(lines[line + 1]! + 0.1, y + random.between(-0.04, 0.04), DECK_OUT + 0.08),
            0.034,
            round,
          );
        }
      }
      for (let lane = 0; lane < 3; lane += 1)
        for (let along = from - 0.15; along < to; ) {
          const end = Math.min(to + 0.15, along + random.between(2.2, 3.6));
          const [start, long] = [along, end - along - 0.02];
          const lift = random.between(0, 0.025);
          raising.shape.use({ color: toned(BOARD, random.between(0.75, 1.35)), gloss: 0.06 });
          raising.part(
            ready + laterAt(this.frame, wall.at(start, 0, 0)),
            outOfPlane(wall.at(start, 0, 0), wall.sized(1, 0, 0)),
            (shape) =>
              shape.box(
                wall.at(start + long / 2, DECK - 0.04 + lift, 0.33 + lane * 0.27),
                wall.sized(long, 0.045, 0.25),
                0,
              ),
          );
          along = end;
        }
      // Boards on edge keep tools from falling down.
      for (let field = first; field <= last; field += 1) {
        const [start, end] = [lines[field]!, lines[field + 1]!];
        raising.shape.use({ color: toned(BOARD, random.between(0.8, 0.95)), gloss: 0.06 });
        raising.part(ready, outOfPlane(wall.at(start, 0, 0), wall.sized(1, 0, 0)), (shape) =>
          shape.box(
            wall.at((start + end) / 2, DECK, DECK_OUT - 0.05),
            wall.sized(end - start, 0.18, 0.03),
            0,
          ),
        );
      }
      this.ladder(wall, first, last, ready);
    }
    return new Set(all.slice(0, 2).map(({ wall }) => wall));
  }

  /** It leans on the boards from outside, or stands steep where there is less room. */
  private ladder(wall: Wall, first: number, last: number, begins: number): void {
    const { raising, round } = this;
    const { room } = wall;
    let field = last;
    while (field > first && room[field]! < DECK_OUT + 0.9) field -= 1;
    const free = room[field]!;
    const away = DECK_OUT + Math.min(0.75, free - DECK_OUT - 0.1);
    const middle = (wall.lines[field]! + wall.lines[field + 1]!) / 2;
    const top = DECK + 0.9;
    const at = (aside: number, y: number): Point =>
      wall.at(middle + aside, y, away + ((DECK_OUT + 0.14 - away) * y) / top);
    for (const aside of [-0.21, 0.21]) {
      raising.shape.use(this.wood);
      raising.bar(begins, at(aside, -0.1), at(aside, top), 0.03, round);
    }
    raising.part(begins, outOfPlane([0, -0.1, 0], [0, 1, 0]), (shape) => {
      for (let y = 0.3; y < top - 0.1; y += 0.31) shape.bar(at(-0.22, y), at(0.22, y), 0.018, 4);
    });
  }

  /** A pole with an arm, and a load of boards that hangs from it. */
  private hoist(decks: ReadonlySet<Wall>): void {
    const { raising, random, round } = this;
    const spot = this.walls
      .filter((wall) => !decks.has(wall))
      .flatMap((wall) =>
        wall.lines.slice(1, -1).map((along, i) => ({ wall, along, line: i + 1, high: wall.high(i + 1) })),
      )
      .filter(
        ({ wall, line }) =>
          !wall.isGate(line - 1) &&
          !wall.isGate(line) &&
          Math.min(...[line - 1, line].map((f) => wall.room[f]!)) >= 1.75,
      )
      .reduce<{ wall: Wall; along: number; line: number; high: number } | null>(
        (best, one) => (best && best.high >= one.high ? best : one),
        null,
      );
    if (!spot) return;
    const { wall, along, line, high } = spot;
    const top = high + 1.5;
    const load = Math.max(0.5, high * random.between(0.4, 0.7));
    // It is tied to its pole on the ground and goes up with it, only a little farther.
    const { begins } = this.poled.get(wall.node(line))!;
    raising.shape.use(this.wood);
    raising.part(begins, outOfPlane([0, -this.frame.buried, 0], [0, 1, 0]), (shape) => {
      shape.bar(wall.at(along, high - 1.2, 0.2), wall.at(along, top, 0.2), 0.05, round, 0.05);
      shape.bar(wall.at(along, top - 0.3, 0.1), wall.at(along, top + 0.02, 1.3), 0.042, round, 0.042);
      shape.bar(wall.at(along, top - 0.95, 0.2), wall.at(along, top - 0.12, 0.85), 0.03, round, 0.03);
      shape.use({ color: LASHING, gloss: 0.03 });
      shape.bar(wall.at(along, top, 1.25), wall.at(along, load + 0.35, 1.25), 0.013, 4, 0.013);
      for (let i = 0; i < 4; i += 1)
        shape
          .use({ color: toned(BOARD, random.between(0.8, 1.25)), gloss: 0.06 })
          .box(
            wall.at(along + random.between(-0.06, 0.06), load + i * 0.08, 1.25),
            wall.sized(1.7, 0.07, 0.28),
            0,
          );
    });
  }

  /** What waits beside the site: boards on two beams, crates, a barrel, and a roll of cloth. */
  private supplies(decks: ReadonlySet<Wall>): void {
    const { random } = this;
    const spots = this.walls.flatMap((wall) => {
      const near = decks.has(wall) ? DECK_OUT + 0.95 : 0.65;
      return wall
        .runs(
          (field) =>
            !wall.isGate(field) && wall.room[field]! >= Math.min(near + 1.4, 3.25),
        )
        .slice(0, 1)
        .map(([first, last]) => ({
          ...{ wall, near },
          from: wall.lines[first]! + 0.2,
          to: wall.lines[last + 1]! - 0.2,
        }));
    });
    const wide = spots
      .filter(({ from, to }) => to - from > 3.4)
      .sort((a, b) => b.to - b.from - (a.to - a.from));
    const [first, second = first] = wide;
    if (!first || !second) return;
    this.boards(first.wall, first.near, first.from + 1.6);
    const isSame = second === first;
    if (isSame && first.to - first.from < 6.4) return;
    this.crates(second.wall, second.near, isSame ? second.to - 1.4 : random.between(second.from + 1.4, second.to - 1.4));
  }

  private boards(wall: Wall, near: number, middle: number): void {
    const { random } = this;
    this.piece((shape) => {
      for (const beam of [-0.9, 0.9])
        shape
          .use({ color: toned(BOARD, 0.65), gloss: 0.05 })
          .box(wall.at(middle + beam, -0.2, near + 0.5), wall.sized(0.12, 0.32, 1), 0);
      for (let i = 0; i < 12; i += 1)
        shape
          .use({ color: toned(BOARD, random.between(0.75, 1.3)), gloss: 0.06 })
          .box(
            wall.at(
              middle + random.between(-0.12, 0.12),
              0.12 + Math.floor(i / 3) * 0.085,
              near + 0.2 + (i % 3) * 0.31,
            ),
            wall.sized(random.between(2.3, 2.9), 0.075, 0.27),
            0.01,
          );
    });
  }

  private crates(wall: Wall, near: number, middle: number): void {
    this.piece((shape) => {
      shape
        .use({ color: [0.085, 0.14, 0.13], gloss: 0.2 })
        .box(wall.at(middle - 0.55, -0.2, near + 0.45), wall.sized(0.95, 0.95, 0.7), 0.04);
      shape
        .use({ color: [0.27, 0.2, 0.11], gloss: 0.15 })
        .box(wall.at(middle + 0.4, -0.2, near + 0.4), wall.sized(0.65, 0.75, 0.65), 0.04);
      shape
        .use({ color: [0.33, 0.29, 0.22], gloss: 0.03 })
        .bar(wall.at(middle + 1.15, 0.15, near), wall.at(middle + 1.05, 0.15, near + 1.3), 0.17, 10);
    });
  }

  /** What people bring first of all. */
  private piece(make: (shape: Shape) => void): void {
    this.raising.part(0, outOfPlane([0, -0.2, 0], [0, 1, 0]), make);
  }
}

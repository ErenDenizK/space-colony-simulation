/**
 * The ground that belongs to a building, with room for the scaffold that ever stands around it.
 *
 * Every way leads around it, on any day. So nobody has to know where people build just now, and
 * nobody ever walks through a scaffold. Only the strip in front of a door leads onto this ground,
 * and there a scaffold has a gate, or nobody uses the door. See `sites.ts`.
 */

import { passageOf, straightBehind } from './doors.ts';
import { GATE_HALF } from './objects/frame.ts';
import { objectModel } from './objects/catalog.ts';
import type { WornPath } from './paths.ts';
import type { Placement } from './settlement.ts';
import { atOnce } from './work.ts';
import { isCovered } from './unfolding.ts';

type Spot = readonly [x: number, z: number];

/** Room beside the walls of a building: usually, and between two that stand close, in meters. */
const BESIDE = [1.5, 1.25, 1, 0.8, 0.5] as const;
/** Rovers drive beside the middle of their track, so it stays farther away. */
const BESIDE_TRACK = [3.4, 3, 2.6, ...BESIDE] as const;
/** Whether rovers drive on a path. Those are wider than any others. */
export const isTrack = ({ width }: Pick<WornPath, 'width'>): boolean => width > 2;
/** So far from the straight way between two places, a way around is looked for, in meters. */
const LOOKS = [8, 20, 45] as const;
/** Some yards are this long, in meters, and whoever goes around one may meet the next. */
const LONGEST = 30;
/** Two ways that are nowhere farther apart than this are one, in meters. */
const SAME_WAY = 0.3;
/** From the walls of a building to whoever has hardly any room in front of them, in meters. */
const SQUEEZE = 0.5;
/** Numbers this close to each other are the same. */
const SLACK = 1e-3;

interface Door {
  x: number;
  z: number;
  /** The direction out of it. */
  out: Spot;
  /** The building that it belongs to. */
  box: Box;
}

/** A rectangle on the ground. */
interface Box {
  x: number;
  z: number;
  sin: number;
  cos: number;
  /** Its corners to the right and ahead. */
  low: [number, number];
  high: [number, number];
}

interface Yard extends Box {
  /** Every building on it. Several greenhouses share one yard. */
  boxes: Box[];
  /** Nothing farther away than this from its origin is on it, without the room beside it. */
  reach: number;
  doors: Door[];
}

const within = ({ x, z, sin, cos }: Box, [atX, atZ]: Spot): [right: number, ahead: number] => {
  const [dx, dz] = [atX - x, atZ - z];
  return [cos * dx - sin * dz, sin * dx + cos * dz];
};
const outside = ({ x, z, sin, cos }: Box, [right, ahead]: Spot): [number, number] => [
  x + cos * right + sin * ahead,
  z - sin * right + cos * ahead,
];

/** Whether a place is on some ground or in the room beside it. */
const isOn = (box: Box, place: Spot, room: number): boolean => {
  const at = within(box, place);
  return ([0, 1] as const).every(
    (axis) => at[axis] > box.low[axis] - room + SLACK && at[axis] < box.high[axis] + room - SLACK,
  );
};

const isSame = (p: Spot, q: Spot): boolean => Math.hypot(p[0] - q[0], p[1] - q[1]) < 0.02;

/** The part of a line from a to b, as shares of it, that lies on some ground or beside it. */
function crossing(yard: Box, a: Spot, b: Spot, room: number): [from: number, to: number] | null {
  const [from, to] = [within(yard, a), within(yard, b)];
  let [enters, leaves] = [0, 1];
  for (const axis of [0, 1] as const) {
    const [low, high] = [yard.low[axis] - room, yard.high[axis] + room];
    const step = to[axis] - from[axis];
    if (Math.abs(step) < 1e-9) {
      if (from[axis] <= low || from[axis] >= high) return null;
      continue;
    }
    const [s, t] = [(low - from[axis]) / step, (high - from[axis]) / step];
    enters = Math.max(enters, Math.min(s, t));
    leaves = Math.min(leaves, Math.max(s, t));
  }
  return leaves - enters > 1e-6 ? [enters, leaves] : null;
}

/** A small number for a cell of some lattice. Cells far outside of any town may share one. */
export const pairOf = (i: number, k: number): number => ((i + 0x2000) << 14) + k + 0x2000;

/** Width of the squares in which yards are looked up, in meters. */
const SQUARE = 16;

/** The squares that a circle may touch. Whoever is in two of them is found twice. */
function* squaresAround(x: number, z: number, radius: number): Generator<number> {
  const at = (place: number): number => Math.floor(place / SQUARE);
  for (let i = at(x - radius); i <= at(x + radius); i += 1)
    for (let k = at(z - radius); k <= at(z + radius); k += 1) yield pairOf(i, k);
}

export class Yards {
  private readonly yards: Yard[] = [];
  /** Rows of the yards that reach into each square of the ground, so that few have to be asked. */
  private readonly squares = new Map<number, number[]>();
  /** Ways around that were worked out before, by both ends. */
  private readonly known = new Map<string, readonly Spot[]>();

  constructor(placements: readonly Placement[]) {
    const byOwner = new Map<string, Yard>();
    placements.forEach((p, row) => {
      if (!isCovered(p.kind)) return;
      const { structure, plot } = p.on === undefined ? p : placements[p.on]!;
      const owner =
        plot !== undefined
          ? `plot ${plot}`
          : structure === null
            ? `row ${p.on ?? row}`
            : `structure ${structure}`;
      let yard = byOwner.get(owner);
      if (!yard) {
        yard = {
          ...{ x: p.x, z: p.z, sin: Math.sin(p.heading), cos: Math.cos(p.heading) },
          ...{
            low: [Infinity, Infinity],
            high: [-Infinity, -Infinity],
            reach: 0,
            doors: [],
            boxes: [],
          },
        };
        byOwner.set(owner, yard);
        this.yards.push(yard);
      }
      const { width, depth } = objectModel(p.kind, p.variant);
      const [w, d] = [(width / 2) * p.scale, (depth / 2) * p.scale];
      const [s, c] = [Math.sin(p.heading), Math.cos(p.heading)];
      const box: Box = { x: p.x, z: p.z, sin: s, cos: c, low: [-w, -d], high: [w, d] };
      yard.boxes.push(box);
      for (const [right, ahead] of [
        [w, d],
        [w, -d],
        [-w, d],
        [-w, -d],
      ] as const) {
        const at = within(yard, [p.x + c * right + s * ahead, p.z - s * right + c * ahead]);
        for (const axis of [0, 1] as const) {
          yard.low[axis] = Math.min(yard.low[axis], at[axis]);
          yard.high[axis] = Math.max(yard.high[axis], at[axis]);
        }
      }
      yard.reach = Math.hypot(
        ...([0, 1] as const).map((axis) => Math.max(-yard.low[axis], yard.high[axis])),
      );
      const passage = passageOf(p, row, () => 0);
      if (!passage) return;
      const [x, z] = straightBehind(passage);
      yard.doors.push({ x, z, out: [Math.sin(passage.heading), Math.cos(passage.heading)], box });
    });
    this.yards.forEach(({ x, z, reach }, row) => {
      for (const square of squaresAround(x, z, reach)) {
        const there = this.squares.get(square);
        if (there) there.push(row);
        else this.squares.set(square, [row]);
      }
    });
  }

  /** Those around a line, in the order of the plan. Whoever comes first may decide a way. */
  private near(a: Spot, b: Spot, away: number): Yard[] {
    const [x, z] = [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2];
    const half = Math.hypot(a[0] - b[0], a[1] - b[1]) / 2 + away;
    const rows = new Set<number>();
    for (const square of squaresAround(x, z, half))
      for (const row of this.squares.get(square) ?? []) rows.add(row);
    return [...rows]
      .sort((one, other) => one - other)
      .map((row) => this.yards[row]!)
      .filter((yard) => Math.hypot(yard.x - x, yard.z - z) < yard.reach + half);
  }

  private holding(
    place: Spot,
    room: number,
    among: readonly Yard[] = this.near(place, place, room + 1),
  ): Yard[] {
    return among.filter((yard) => isOn(yard, place, room));
  }

  /** Whether a place is on the ground of a building or in the room beside it. */
  holds(place: Spot, room: number = BESIDE[0]): boolean {
    return this.holding(place, room).length > 0;
  }

  /** The nearest place that belongs to no building. */
  beside(place: Spot, rooms: readonly number[] = BESIDE): [number, number] {
    return [...this.shortestOff(place, rooms).at(-1)!];
  }

  /** The shortest way to a place that belongs to no building, without the place that it begins at. */
  private shortestOff(place: Spot, rooms: readonly number[]): Spot[] {
    const found = this.search(place, rooms, true);
    if (found) return found;
    // Buildings on all sides. Then they go through one of them.
    const straight = this.search(place, rooms, false);
    return [straight?.at(-1) ?? place];
  }

  private search(place: Spot, rooms: readonly number[], isOpen: boolean): Spot[] | null {
    const near = this.near(place, place, LONGEST);
    const boxes = near.flatMap((yard) => yard.boxes);
    for (const room of rooms) {
      if (this.holding(place, room, near).length === 0) return [place];
      let ring: { line: Spot[]; long: number }[] = [{ line: [], long: 0 }];
      // Where two yards meet, the edge of one may lie on the other. Then the way out leads on.
      for (let round = 0; round < 3; round += 1) {
        const edges = ring.flatMap(({ line, long }) => {
          const at = line.at(-1) ?? place;
          const walls = isOpen ? boxes.filter((box) => !isOn(box, at, 0)) : [];
          return this.holding(at, room, near)
            .flatMap((yard) => {
              const [right, ahead] = within(yard, at);
              return [
                outside(yard, [yard.low[0] - room, ahead]),
                outside(yard, [yard.high[0] + room, ahead]),
                outside(yard, [right, yard.low[1] - room]),
                outside(yard, [right, yard.high[1] + room]),
              ];
            })
            .filter((to) => !walls.some((box) => crossing(box, at, to, 0)))
            .map((to) => ({
              line: [...line, to],
              long: long + Math.hypot(to[0] - at[0], to[1] - at[1]),
            }));
        });
        edges.sort((one, other) => one.long - other.long);
        const free = edges.find(({ line }) => this.holding(line.at(-1)!, room, near).length === 0);
        if (free) return free.line;
        ring = edges.slice(0, 16);
      }
    }
    return null;
  }

  /**
   * How somebody comes off the ground of a building: straight out of the door in front of which they
   * are, or else the shortest way. The last place belongs to no building. Before it, there may be
   * others where they turn, because something else stands in front of the door.
   */
  wayOff(place: Spot, rooms: readonly number[] = BESIDE): Spot[] {
    const [room] = rooms as [number];
    for (const yard of this.holding(place, room))
      for (const { x, z, out, box: own } of yard.doors) {
        const [dx, dz] = [place[0] - x, place[1] - z];
        const isBefore = dx * out[0] + dz * out[1] > 0;
        if (!isBefore || Math.abs(dx * out[1] - dz * out[0]) > GATE_HALF) continue;
        const far = [place[0] + 40 * out[0], place[1] + 40 * out[1]] as const;
        const part = crossing(yard, place, far, room);
        if (!part) continue;
        // Where the next building stands right in front, they turn halfway to it. If both stand in
        // each other, they stay close to their own walls.
        const left = crossing(own, place, far, 0)?.[1] ?? 0;
        const walls = this.near(place, far, 0)
          .flatMap(({ boxes }) => boxes)
          .filter((box) => box !== own && !isOn(box, place, 0))
          .flatMap((box) => crossing(box, place, far, 0)?.slice(0, 1) ?? []);
        const turns = walls.map((wall) => (wall > left ? (left + wall) / 2 : left + SQUEEZE / 40));
        const go = 40 * Math.min(part[1], ...turns);
        const turn: [number, number] = [place[0] + go * out[0], place[1] + go * out[1]];
        return [turn, ...this.shortestOff(turn, rooms).filter((spot) => !isSame(turn, spot))];
      }
    return this.shortestOff(place, rooms);
  }

  /**
   * The corners of the shortest way between two free places that crosses no yard, without both
   * ends. It is the same in both directions.
   */
  corners(from: Spot, to: Spot, rooms: readonly number[] = BESIDE): readonly Spot[] {
    const near = this.near(from, to, rooms[0]! + 1);
    if (!near.some((yard) => crossing(yard, from, to, rooms[0]! - SLACK))) return [];
    const isTurned = from[0] === to[0] ? from[1] > to[1] : from[0] > to[0];
    const [a, b] = isTurned ? [to, from] : [from, to];
    const key = [...a, ...b, rooms[0]].join();
    let corners = this.known.get(key);
    if (!corners) this.known.set(key, (corners = this.around(a, b, rooms)));
    return isTurned ? corners.toReversed() : corners;
  }

  private around(a: Spot, b: Spot, rooms: readonly number[]): readonly Spot[] {
    for (const room of rooms) {
      // Whoever already stands closer to a wall than that cannot keep away from it.
      if (this.holding(a, room).length + this.holding(b, room).length > 0) continue;
      for (const away of LOOKS) {
        const found = this.shortest(a, b, room, away);
        if (found) return found;
      }
    }
    return [];
  }

  /** The corners of the shortest way that goes only around yards near the straight one, if any. */
  private shortest(a: Spot, b: Spot, room: number, away: number): Spot[] | null {
    const near = this.near(a, b, away + LONGEST);
    const isFree = (p: Spot, q: Spot): boolean =>
      !near.some((yard) => crossing(yard, p, q, room - 2 * SLACK));
    const spots: Spot[] = [
      a,
      b,
      ...this.near(a, b, away)
        .flatMap((yard) =>
          [yard.low[0] - room, yard.high[0] + room].flatMap((right) =>
            [yard.low[1] - room, yard.high[1] + room].map((ahead) => outside(yard, [right, ahead])),
          ),
        )
        .filter((spot) => this.holding(spot, room, near).length === 0),
    ];
    /** The least that is left from each of them. */
    const left = spots.map(([x, z]) => Math.hypot(b[0] - x, b[1] - z));
    const total = spots.map((_, i) => (i === 0 ? 0 : Infinity));
    const before = spots.map(() => -1);
    const open = new Set(spots.keys());
    for (;;) {
      let at = -1;
      for (const i of open) if (at < 0 || total[i]! + left[i]! < total[at]! + left[at]!) at = i;
      if (at < 0 || total[at] === Infinity) return null;
      if (at === 1) {
        const way: Spot[] = [];
        for (let one = before[1]!; one > 0; one = before[one]!) way.push(spots[one]!);
        return way.reverse();
      }
      open.delete(at);
      const [x, z] = spots[at]!;
      for (const i of open) {
        const sum = total[at]! + Math.hypot(spots[i]![0] - x, spots[i]![1] - z);
        if (sum >= total[i]! || !isFree(spots[at]!, spots[i]!)) continue;
        total[i] = sum;
        before[i] = at;
      }
    }
  }

  /** The very same way as long as it crosses no yard, or else one that leads around them. */
  leadIfNeeded(way: readonly Spot[], rooms: readonly number[] = BESIDE): readonly Spot[] {
    const led = this.lead(way, rooms);
    return isOneWay(way, led) ? way : led;
  }

  /** The same way, but around every yard. Its ends stay where they are. */
  lead(way: readonly Spot[], rooms: readonly number[] = BESIDE): Spot[] {
    const [first, last] = [way[0]!, way.at(-1)!];
    const [out, back] = [this.wayOff(first, rooms), this.wayOff(last, rooms).toReversed()];
    const [off, on] = [out.at(-1)!, back[0]!];
    const middle: Spot[] = [off];
    // What lies on the ground that they are just leaving is on the way out already.
    const isOnGround = (end: Spot): ((place: Spot) => boolean) => {
      const own = this.holding(end, rooms[0]!);
      return (place) => own.some((yard) => isOn(yard, place, rooms[0]!));
    };
    const begins = way.findIndex((place, i) => i > 0 && !isOnGround(first)(place));
    const ends = way.findLastIndex((place, i) => i < way.length - 1 && !isOnGround(last)(place));
    for (const place of begins < 0 ? [] : way.slice(begins, Math.max(begins, ends + 1))) {
      const at = this.holds(place, rooms[0]) ? this.beside(place, rooms) : place;
      if (!isSame(at, middle.at(-1)!)) middle.push(at);
    }
    if (!isSame(on, middle.at(-1)!)) middle.push(on);
    const line: Spot[] = isSame(first, off) ? [] : [first, ...out.slice(0, -1)];
    middle.forEach((place, i) => {
      line.push(place);
      const next = middle[i + 1];
      if (next) line.push(...this.corners(place, next, rooms));
    });
    if (!isSame(last, on)) line.push(...back.slice(1), last);
    // A way of one place still has two ends.
    return line.length > 1 ? line : [first, last];
  }
}

/** How far a place is from the nearest one on a way, in meters. */
function awayFrom(way: readonly Spot[], [x, z]: Spot): number {
  return way.reduce((least, [ax, az], i) => {
    const [toX, toZ] = way[i + 1] ?? [ax, az];
    const [bx, bz] = [toX - ax, toZ - az];
    const share = ((x - ax) * bx + (z - az) * bz) / Math.max(1e-9, bx * bx + bz * bz);
    const t = Math.min(1, Math.max(0, share));
    return Math.min(least, Math.hypot(ax + bx * t - x, az + bz * t - z));
  }, Infinity);
}

const isOneWay = (one: readonly Spot[], other: readonly Spot[]): boolean =>
  one.every((spot) => awayFrom(other, spot) < SAME_WAY) &&
  other.every((spot) => awayFrom(one, spot) < SAME_WAY);

/** The numbers of a line as places, and back. */
export const spotsOf = (line: ArrayLike<number>): Spot[] =>
  Array.from({ length: line.length / 2 }, (_, i) => [line[2 * i]!, line[2 * i + 1]!] as const);

/** Leads a path around the yards that lie on it, or returns the same corners where none does. */
export function pathAround(yards: Yards, path: WornPath): Float32Array {
  const spots = spotsOf(path.points);
  const led = yards.leadIfNeeded(spots, isTrack(path) ? BESIDE_TRACK : BESIDE);
  return led === spots ? path.points : Float32Array.from(led.flat());
}

/** Leads the paths of a town around its yards. */
export const pathsAround = (yards: Yards, paths: readonly WornPath[]): WornPath[] =>
  atOnce(pathsInSteps(yards, paths));

/** The same, with room for a picture after every path. */
export function* pathsInSteps(
  yards: Yards,
  paths: readonly WornPath[],
): Generator<void, WornPath[]> {
  const led: WornPath[] = [];
  for (const path of paths) {
    const line = yards.lead(spotsOf(path.points), isTrack(path) ? BESIDE_TRACK : BESIDE);
    led.push({ ...path, points: Float32Array.from(line.flat()) });
    yield;
  }
  return led;
}

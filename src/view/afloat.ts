/**
 * How a town lies on a sea without a shore.
 *
 * Its rafts lie side by side like the cells of a honeycomb. Which raft lies where, what stands on
 * it, and when it went down is said by the state. The picture only finds a place on the deck. So the
 * shape of the town is its state: each row of rafts holds the waves back from the next one, and each
 * raft that is lost brings the open water one row closer to the homes in the middle.
 *
 * The visitor stands outside the rim, on the sea anchor that holds the town into the wind. On one
 * side, the swell comes in from the open sea. On the other side, the rim leads away into the
 * distance, and the town lies behind it. No raft ever closes that view.
 */

import { cellAt, neighbors, placeOf, slotsOf } from '../core/colony/honeycomb.ts';
import type { Structure } from '../core/colony/types.ts';
import { smoothstep } from '../core/math.ts';
import { findSpot, findSpotBeside, remembering, type Size, type Spot } from './deck-layout.ts';
import { findTower } from './deck-tower.ts';
import { PITCH, placeOfCell, RAFT_HALF, type Steps, wayHome } from './honeycomb.ts';
import { PLATE_VARIANTS } from './objects/name-plates.ts';
import { DECK_HEIGHT, RAFT_VARIANTS } from './objects/rafts.ts';
import { coveredBy } from './unfolding.ts';
import {
  alongStand,
  GANGWAY_OUT,
  SPAR,
  STAND_DEPTH,
  STAND_FLOOR,
  STAND_POST,
  STAND_SIDE,
} from './objects/watch-spar.ts';
import type { Placement } from './settlement.ts';

/** Days that a raft takes to go down. */
export const SINKING_DAYS = 60;
/** How deep it goes in that time, in meters, and how far it leans, in radians. */
const SINKS_METERS = 15;
const SINKS_LEAN = 0.42;
/** Days that a new raft takes to appear at its place. */
const CAST_DAYS = 40;

/** The side of the outermost raft at which the sea anchor lies. */
const ANCHOR_SIDE = 2;
/**
 * Direction in which the visitor looks, against that of the first neighbor. The outer rafts lie in
 * that direction one behind the other, with the open sea on one side and the town on the other.
 */
const VIEW_TURN = SPAR.front + (ANCHOR_SIDE * Math.PI) / 3;

/** A place on a deck: meters to the side and ahead, and the way that a home there looks. */
interface Place {
  right: number;
  ahead: number;
  turn: number;
}

/** Two rows of homes that look over the nearer edge. Places 0 and 1 belong together, and 2 and 3. */
const PLACES: readonly Place[] = [
  { right: 10.8, ahead: 9.8, turn: 0 },
  { right: -10.8, ahead: 9.8, turn: 0 },
  { right: 10.8, ahead: -9.8, turn: Math.PI },
  { right: -10.8, ahead: -9.8, turn: Math.PI },
];

/** Where things go that find no other place, because the town is short of rafts. */
const CROWDED: readonly Place[] = [
  { right: 0, ahead: 0, turn: 0 },
  { right: 0, ahead: 20, turn: 0 },
  { right: 0, ahead: -20, turn: Math.PI },
];

/**
 * The home of whoever keeps the watch, on the outermost raft beside the gangway. Its window looks at
 * the sea anchor, so whoever stands there sees a light in the evening.
 */
const KEEPER = { right: 13.5, ahead: 4.5, slot: 0 };
/** On the raft behind it, a home looks back along the rim. This is one of `PLACES`. */
const NEXT_HOME = 2;
/** The bench on the outermost raft, from which people see the evening over the open sea, in meters. */
const BENCH = { right: 23.4, ahead: 0.4, turn: 0.62, wide: 2.6, long: 1.7 };

/** How far the evening glow stands beside the middle of that view, over the open sea, in radians. */
const GLOW_ASIDE = 0.2;
/** From where the wind comes, against that view: over the open sea, almost straight at the rim. */
const WIND_TURN = 1.56;

/**
 * Direction of the first neighbor of the first raft, as an angle around y. A town at sea can turn as
 * it likes, so it turns the view of its watch toward the evening.
 */
export const frontAtSea = (glow: number | null): number =>
  glow === null ? 0.6 : glow - GLOW_ASIDE - VIEW_TURN;

/** Direction toward which the wind blows over a town with this front, as an angle around y. */
export const windAtSea = (front: number): number => front + VIEW_TURN + WIND_TURN + Math.PI;

/** One raft over the years. */
export interface RaftLife {
  id: number;
  cell: number;
  /** Middle of the raft, in meters. */
  x: number;
  z: number;
  from: number;
  /** Day on which it goes down, or infinity. */
  until: number;
  /** The times when one of its joints is broken, and nobody has mended it yet. */
  broken?: readonly Span[];
}

/** From one day to another. */
interface Span {
  from: number;
  until: number;
}

/** When a structure stood there broken. */
function brokenSpans(timeline: Structure['timeline']): Span[] {
  return timeline.flatMap(({ day, status }, i) =>
    status === 'broken' ? [{ from: day, until: timeline[i + 1]?.day ?? Infinity }] : [],
  );
}

/** The ground that each structure covers on its raft, by the number of the raft, and until when. */
export type Stands = ReadonlyMap<number, readonly { spot: Spot; until: number }[]>;

/** Ground on a raft that waits for a home. Until one comes, only what finds no other place goes there. */
interface Kept {
  slot: number;
  /** The exact spot for a home of a size, or null if it looks for one around the place of the slot. */
  spot: ((size: { width: number; depth: number }) => Spot) | null;
}

/** Everything that the picture keeps in mind about a floating town besides what stands there. */
export interface Fleet {
  front: number;
  /** The cell of the outermost raft to windward, at which the sea anchor lies. */
  corner: Steps;
  rafts: readonly RaftLife[];
  benches: readonly Bench[];
  /** The buoys over rafts that went down. */
  marks: readonly Mark[];
}

/** A buoy where a raft was, as long as nothing else lies there. */
export interface Mark extends RaftLife {
  /** The raft from which somebody tends its light. */
  tended: number;
  /** The day on which nothing but open water is left there. */
  since: number;
}

/** A bench on a deck, and the days on which it is there. */
export interface Bench {
  x: number;
  y: number;
  z: number;
  heading: number;
  from: number;
  until: number;
}

/** Somewhere to stand, what one looks at from there, and the middle of the deck. As in `aloft.ts`. */
export interface Overlook {
  deck: { x: number; y: number; z: number; heading: number };
  eye: [number, number, number];
  target: [number, number, number];
}

/** A tower would cut the view of the visitor in two, so it stands at the side. */
const isTall = ({ kind }: Structure): boolean => kind === 'wind-turbine';

/** The longest home, for which the ground beside the watch is kept. */
const HOME: Size = { width: 16.8, depth: 7.7 };
/** The largest hall and a greenhouse, which may still come to a raft with free places, in meters. */
const HALL: Size = { width: 27.4, depth: 13.6 };
const BEDS: Size = { width: 32.8, depth: 17.8 };
/** Where a raft holds more halls than it has room for, the last ones are so small. */
const SMALL_HALL: Size = { width: 0.72 * HALL.width, depth: 0.72 * HALL.depth };
/** Between two halls, a greenhouse has to be this much smaller. */
const FEW_BEDS: Size = { width: 0.85 * BEDS.width, depth: 0.85 * BEDS.depth };
/**
 * By the number of free places, what a new building leaves room for, best first. Each entry names
 * things that come alone or in pairs, and has to suit all of them.
 */
const LEAVING: readonly (readonly (readonly (readonly Size[])[])[])[] = [
  [[]],
  [[[HALL]], [[SMALL_HALL]], []],
  [[[BEDS]], [[FEW_BEDS]], [[HALL]], [[SMALL_HALL]], []],
  [[[BEDS], [FEW_BEDS, HALL]], [[BEDS]], [[HALL]], []],
];
/** Where a raft is full, people build smaller. */
const SHRINKS = [1, 0.95, 0.9, 0.85, 0.8, 0.75, 0.7, 0.64, 0.6, 0.55, 0.5];

/**
 * A place for a building on its deck, and the scale at which it fits there. The rules count places
 * and know no lengths, so a raft may get more than it holds.
 */
const roomFor = remembering(function (
  { width, depth }: Size,
  wish: Pick<Spot, 'right' | 'ahead' | 'turn'>,
  others: readonly Spot[],
  left: number,
): readonly [Spot, number] {
  // Room for what comes later is a wish. Room for the building itself is not.
  for (const kept of LEAVING[left]!)
    for (const shrunk of kept.length > 0 ? [1] : SHRINKS) {
      const size = { width: width * shrunk, depth: depth * shrunk };
      const spot = findSpotBeside(size, wish, others, kept);
      if (spot) return [spot, shrunk];
    }
  const least = SHRINKS.at(-1)!;
  return [findSpot({ width: width * least, depth: depth * least }, wish, others), least];
});

/** A place for a turbine. The answers are kept too. */
const towerFor = remembering(findTower);

/** The ground that waits for a home on a raft, or null. */
function keptOn(cell: number, corner: Steps): Kept | null {
  if (cell === cellAt(corner[0] + 1, corner[1])) return { slot: NEXT_HOME, spot: null };
  if (cell !== cellAt(...corner)) return null;
  const { right, ahead, slot } = KEEPER;
  const angle = (ANCHOR_SIDE * Math.PI) / 3;
  const [s, c] = [Math.sin(angle), Math.cos(angle)];
  const out = RAFT_HALF + SPAR.out;
  const [anchorRight, anchorAhead] = [out * s + SPAR.aside * c, out * c - SPAR.aside * s];
  const turn = Math.atan2(anchorRight - right, anchorAhead - ahead);
  return {
    slot,
    spot: ({ width, depth }) => ({ right, ahead, turn, wide: width, long: depth, tilt: turn }),
  };
}

/** The ground between the home beside the watch and the edge, over which one sees its window. */
function laneBefore({ spot }: Kept): Spot {
  const home = spot!(HOME);
  const long = 12;
  const away = HOME.depth / 2 + long / 2;
  return {
    ...home,
    right: home.right + away * Math.sin(home.turn),
    ahead: home.ahead + away * Math.cos(home.turn),
    wide: 10,
    long,
  };
}

/** Meters to the side and ahead, turned with the town. */
function turned(front: number, right: number, ahead: number): { x: number; z: number } {
  const [s, c] = [Math.sin(front), Math.cos(front)];
  return { x: right * c + ahead * s, z: ahead * c - right * s };
}

/** Whether a raft lies there on a day. */
export const isAfloat = ({ from, until }: RaftLife, day: number): boolean =>
  from <= day && day < until;

/**
 * Lays out a floating town. `unitsOf` stands one structure at a place, and `level` is the height of
 * the still water, which bends away with the planet.
 */
export function planAtSea(
  structures: readonly Structure[],
  front: number,
  unitsOf: (
    structure: Structure,
    at: { x: number; z: number; heading: number },
    y: number,
    /** Below 1 where it has to be built a little smaller. */
    shrunk: number,
  ) => Placement[],
  level: (x: number, z: number) => number,
  /** Width and depth of a structure on its deck, in meters. */
  roomOf: (structure: Structure) => { width: number; depth: number },
): { placements: Placement[]; fleet: Fleet; stands: Stands } {
  const placements: Placement[] = [];
  const rafts = new Map<number, RaftLife>();
  for (const { id, kind, cell, builtDay, sunkDay, timeline } of structures) {
    if (kind !== 'raft' || cell === null) continue;
    const at = placeOfCell(placeOf(cell), front);
    // Where another one went down, the new raft waits in the picture until that one is out of sight.
    const before = [...rafts.values()].findLast((raft) => raft.cell === cell);
    const from = Math.max(builtDay, before ? before.until + SINKING_DAYS + CAST_DAYS : 0);
    rafts.set(id, {
      id,
      cell,
      ...at,
      from,
      until: sunkDay ?? Infinity,
      broken: brokenSpans(timeline),
    });
    placements.push({
      kind: 'raft',
      variant: (cell * 7 + id) % RAFT_VARIANTS,
      structure: id,
      ...at,
      y: level(at.x, at.z),
      // All six sides are alike, so each raft can lie another way around, with its planks.
      heading: front + (((cell * 5 + id) % 6) * Math.PI) / 3,
      scale: 1,
    });
  }
  const stays = structures.flatMap(({ raft, builtDay, clearedDay, sunkDay }) => {
    const carrier = raft === null ? undefined : rafts.get(raft);
    if (!carrier) return [];
    const until = Math.min(clearedDay ?? Infinity, sunkDay ?? Infinity);
    return [{ cell: carrier.cell, from: builtDay, until }];
  });
  placements.push(...linksOf([...rafts.values()], front, level, stays));
  const corner = cornerOf([...rafts.values()].map(({ cell }) => cell));
  placements.push(...anchorOf([...rafts.values()], front, corner, level));

  /** Who has each place on a raft, and until when. */
  const taken = new Map<number, number[]>();
  /** How many things found no place on their raft. */
  let crowded = 0;
  /** What stands on each raft, and until when. */
  const stands = new Map<number, { spot: Spot; until: number }[]>();
  // Tall and large things of a day choose first, because fewer places suit them.
  const areaOf = (one: Structure): number => {
    const { width, depth } = roomOf(one);
    return width * depth;
  };
  const inOrder = structures
    .filter(({ raft }) => raft !== null)
    .sort(
      (a, b) =>
        a.builtDay - b.builtDay ||
        Number(isTall(b)) - Number(isTall(a)) ||
        areaOf(b) - areaOf(a) ||
        a.id - b.id,
    );
  const { eye, target } = overlook(front, corner, level);
  const view = Math.atan2(target[0] - eye[0], target[2] - eye[2]);
  /** How far a place on a raft lies beside the middle of the view of the visitor, in radians. */
  const beside = (raft: RaftLife, i: number): number => {
    const { right, ahead } = PLACES[i]!;
    const at = turned(front, right, ahead);
    const way = Math.atan2(raft.x + at.x - eye[0], raft.z + at.z - eye[2]) - view;
    return Math.abs(Math.atan2(Math.sin(way), Math.cos(way)));
  };
  // The bench stands there from the first day on.
  for (const { id, cell } of rafts.values())
    if (cell === cellAt(...corner)) stands.set(id, [{ spot: { ...BENCH }, until: Infinity }]);
  /** Rafts on which more than homes stand. */
  const works = new Set<number>();
  for (const structure of inOrder) {
    const raft = rafts.get(structure.raft!);
    if (!raft) continue;
    const until = taken.get(raft.id) ?? PLACES.map(() => -Infinity);
    taken.set(raft.id, until);
    const size = slotsOf(structure.kind);
    const kept = keptOn(raft.cell, corner);
    const isHome = structure.kind === 'house';
    const isEmpty = (i: number): boolean => until[i]! <= structure.builtDay;
    const isFree = (i: number): boolean => isEmpty(i) && i !== kept?.slot;
    const slotsWith = (isOpen: (i: number) => boolean): number[] =>
      PLACES.map((_, i) => i).filter(
        (i) => i % size === 0 && until.slice(i, i + size).every((_, k) => isOpen(i + k)),
      );
    const free = slotsWith(isFree);
    const isShared = (i: number): boolean => size === 1 && !isFree(i ^ 1);
    const isAside = (i: number): boolean => PLACES[i]!.right < 0;
    // Small things share a side, so that a large one finds the other side free.
    const chosen = isTall(structure)
      ? free.sort(
          (a, b) =>
            Number(isAside(b)) - Number(isAside(a)) ||
            Number(isShared(b)) - Number(isShared(a)) ||
            beside(raft, b) - beside(raft, a),
        )[0]
      : (free.find(isShared) ?? free[0]);
    const takesKept = isHome && kept !== null && isEmpty(kept.slot);
    const slot = takesKept ? kept.slot : (chosen ?? slotsWith(isEmpty)[0]);
    if (slot === undefined) crowded += 1;
    else until.fill(structure.clearedDay ?? Infinity, slot, slot + size);
    const own =
      slot === undefined ? [CROWDED[crowded % CROWDED.length]!] : PLACES.slice(slot, slot + size);
    const middle = (value: (place: Place) => number): number =>
      own.reduce((sum, place) => sum + value(place), 0) / own.length;
    const wish = {
      right: middle((p) => p.right),
      ahead: middle((p) => p.ahead),
      turn: own[0]!.turn,
    };
    const there = stands.get(raft.id) ?? [];
    stands.set(raft.id, there);
    const others = there.filter((one) => one.until > structure.builtDay).map((one) => one.spot);
    // Nothing else comes too close to the ground that waits for a home.
    if (kept?.spot && !takesKept && isEmpty(kept.slot)) others.push(kept.spot(HOME));
    // A house for a machine must not stand before the window that looks at the visitor.
    if (isTall(structure) && raft.cell === cellAt(...corner)) others.push(laneBefore(kept!));
    const exact = takesKept ? kept.spot?.(roomOf(structure)) : undefined;
    const left = until.filter((day) => day <= structure.builtDay).length;
    const tower = isTall(structure)
      ? towerFor(wish, others, left > 0 ? [HALL, SMALL_HALL, null] : [null])
      : null;
    const [found, shrunk] = exact
      ? [exact, 1]
      : tower
        ? [tower.parts[0]!, tower.scale]
        : roomFor(roomOf(structure), wish, others, isHome && !works.has(raft.id) ? 0 : left);
    if (!isHome) works.add(raft.id);
    for (const part of tower?.parts ?? [found])
      there.push({ spot: part, until: structure.clearedDay ?? Infinity });
    const at = turned(front, found.right, found.ahead);
    placements.push(
      ...unitsOf(
        structure,
        { x: raft.x + at.x, z: raft.z + at.z, heading: front + found.turn },
        level(raft.x, raft.z) + DECK_HEIGHT,
        shrunk,
      ),
    );
  }
  const all = [...rafts.values()];
  const benches = benchesOf(all, front, corner, level);
  const marks = marksOf(all);
  for (const { x, z, from, until, tended } of marks)
    placements.push({
      ...{ kind: 'wreck-buoy', variant: 0, structure: tended, x, y: level(x, z), z },
      ...{ heading: 0, scale: 1, from, until },
    });
  return { placements, fleet: { front, corner, rafts: all, benches, marks }, stands };
}

/** The variant of `raft-link` with one joint torn. */
const TORN_LINK = 3;
/** The one whose joint has been wound with rope. A joint that broke once never looks new again. */
const MENDED_LINK = 2;

/** Nobody counts the days after this one. */
const FAR_DAYS = 200 * 365;

/**
 * The side through which people leave each cell for the first raft, for somebody who lives there from
 * one day to another. Their way hardly ever meets a gap.
 */
export function homewardOver(
  rafts: readonly RaftLife[],
): (from: number, until: number) => Map<number, number> {
  const cells = new Set(rafts.map(({ cell }) => cell));
  const homes = new Map<string, Map<number, number>>();
  return (from, until) => {
    const end = Math.min(until, FAR_DAYS);
    const missing = (cell: number): number => {
      let days = end - from;
      for (const raft of rafts)
        if (raft.cell === cell)
          days -= Math.max(0, Math.min(end, raft.until) - Math.max(from, raft.from));
      return Math.max(days, 0);
    };
    const key = [...cells].map((cell) => Math.ceil(missing(cell))).join();
    const known = homes.get(key) ?? wayHome(cells, missing);
    homes.set(key, known);
    return known;
  };
}

/** Somebody or something whose way home begins in a cell, from one day to another. */
interface Stay extends Span {
  cell: number;
}

const overlaps = (a: Span, b: Span): boolean => a.from < b.until && b.from < a.until;

/** Two cells side by side, whichever is named first. */
const pairOf = (a: number, b: number): string => (a < b ? `${a} ${b}` : `${b} ${a}`);

/**
 * A bridge with its joints for every two rafts that ever lay side by side. A joint that breaks is
 * one that nobody of those who stay there needs on the way home.
 */
export function linksOf(
  rafts: readonly RaftLife[],
  front: number,
  level: (x: number, z: number) => number,
  stays: readonly Stay[] = rafts,
): Placement[] {
  const links: Placement[] = [];
  const byCell = new Map<number, RaftLife[]>();
  for (const raft of rafts) byCell.set(raft.cell, [...(byCell.get(raft.cell) ?? []), raft]);

  const homeward = homewardOver(rafts);
  const needed = stays.map(({ cell: first, from, until }) => {
    const outBy = homeward(from, until);
    const over = new Set<string>();
    for (let cell = first; cell !== 0 && outBy.has(cell);) {
      const next = neighbors(cell)[outBy.get(cell)!]!;
      over.add(pairOf(cell, next));
      cell = next;
    }
    return { from, until, over };
  });
  /** The two cells between which each joint breaks, and when. */
  const torn = new Map<string, Span[]>();
  for (const { cell, until, broken } of rafts)
    for (const span of broken ?? []) {
      const ways = needed.filter((way) => overlaps(way, span));
      const other = neighbors(cell).find(
        (one) =>
          byCell.get(one)?.some((raft) => raft.from <= span.from && span.from < raft.until) &&
          !ways.some(({ over }) => over.has(pairOf(cell, one))),
      );
      if (other === undefined) continue;
      const pair = pairOf(cell, other);
      // A raft that goes down with a broken joint takes the torn bridge along.
      const end = span.until >= until ? Infinity : span.until;
      torn.set(pair, [...(torn.get(pair) ?? []), { from: span.from, until: end }]);
    }

  for (const raft of rafts)
    for (let side = 0; side < 3; side += 1) {
      const cell = neighbors(raft.cell)[side]!;
      const spans = (torn.get(pairOf(raft.cell, cell)) ?? []).sort((a, b) => a.from - b.from);
      for (const other of byCell.get(cell) ?? []) {
        const from = Math.max(raft.from, other.from);
        if (from >= Math.min(raft.until, other.until)) continue;
        const until = Math.min(raft.until, other.until) + TORN_DAYS;
        const [x, z] = [(raft.x + other.x) / 2, (raft.z + other.z) / 2];
        const add = (variant: number, since: number, to: number): void => {
          if (since >= to) return;
          links.push({
            kind: 'raft-link',
            variant,
            structure: null,
            x,
            y: level(x, z),
            z,
            heading: front + (side * Math.PI) / 3,
            scale: 1,
            from: since,
            until: to,
            replaces: since > from,
            isReplaced: to < until,
          });
        };
        let whole = (raft.cell * 3 + side) % 3;
        let day = from;
        for (const span of spans) {
          const [since, to] = [Math.max(day, span.from), Math.min(until, span.until)];
          if (since >= to) continue;
          add(whole, day, since);
          add(TORN_LINK, since, to);
          day = to;
          whole = MENDED_LINK;
        }
        add(whole, day, until);
      }
    }
  return links;
}

/** Share of a raft, a bridge, or a home that has appeared on a day. Nothing shrinks at sea: it sinks. */
export function risenAt(from: number, day: number, days = CAST_DAYS): number {
  return from <= 0 ? 1 : smoothstep(from - Math.max(days, CAST_DAYS), from, day);
}

/** The same for what people build behind cloth. That goes on evenly, see `unfolding.ts`. */
export function castUnderCover(from: number, day: number, days = CAST_DAYS): number {
  return from <= 0 ? 1 : coveredBy(from, day, Math.max(days, CAST_DAYS));
}

/** How far a raft has gone down on a day: meters, and how far it leans, in radians. */
export function sunkAt(until: number, day: number): { depth: number; lean: number } {
  const share = (day - until) / SINKING_DAYS;
  if (share <= 0) return { depth: 0, lean: 0 };
  // It fills on one side, leans, hangs there for a while, and then goes down all at once.
  return {
    depth: SINKS_METERS * Math.min(1.4, 0.07 * smoothstep(0, 0.4, share) + 0.95 * share ** 4),
    lean: SINKS_LEAN * (0.4 * smoothstep(0, 0.35, share) + 0.6 * smoothstep(0.45, 0.8, share)),
  };
}

/** How much air rises from a raft that goes down, from 0 to 1. Some of it comes later than the raft goes. */
export function airFrom(until: number, day: number): number {
  const share = (day - until) / SINKING_DAYS;
  return smoothstep(0.1, 0.55, share) * smoothstep(1.7, 0.95, share);
}

/**
 * The outermost raft on the side from which the wind comes. The town fills its cells from the
 * middle, so this one lies there before the row of which it is the corner is full. The choice holds
 * for the whole time of a town. While no raft lies there, the sea anchor lies by itself.
 */
export function cornerOf(cells: Iterable<number>): Steps {
  const all = new Set(cells);
  let ring = 1;
  while (all.has(cellAt(-ring - 1, ring + 1))) ring += 1;
  return [-ring, ring];
}

/** The tube of the sea anchor: its place in meters. */
export function anchorAt(front: number, corner: Steps): { x: number; z: number } {
  const raft = placeOfCell(corner, front);
  const at = turned(front + (ANCHOR_SIDE * Math.PI) / 3, SPAR.aside, RAFT_HALF + SPAR.out);
  return { x: raft.x + at.x, z: raft.z + at.z };
}

/** The eye behind the foremost post of the watch, and a step beside it, so that nothing cuts the view. */
const STAND = { back: 2.9, aside: -1, eye: 1.65 };
/** The eye looks this far below the horizontal, as a share of the way. */
const LOOKS_DOWN = 0.05;

export function overlook(
  front: number,
  corner: Steps,
  level: (x: number, z: number) => number,
): Overlook {
  const heading = front + VIEW_TURN;
  const { x, z } = anchorAt(front, corner);
  const to = turned(heading, STAND.aside, STAND_POST - STAND.back);
  const floor = level(x, z) + STAND_FLOOR;
  const eye: [number, number, number] = [x + to.x, floor + STAND.eye, z + to.z];
  const far = 2.2 * PITCH;
  return {
    deck: { x, y: floor, z, heading },
    eye,
    target: [
      eye[0] + Math.sin(heading) * far,
      eye[1] - LOOKS_DOWN * far,
      eye[2] + Math.cos(heading) * far,
    ],
  };
}

/** Days for which the bridges to a raft that sinks still hold, so that its people get off. */
export const TORN_DAYS = 22;

/** Days after which people have anchored a buoy where a raft has gone down. */
const MARKED_DAYS = SINKING_DAYS + 30;
/** From the middle of the gap toward the open sea, from where the boats come, in meters. */
const MARK_OUT = 17;

/** A buoy with a light over every gap. A new raft takes its place, if there ever is one. */
export function marksOf(rafts: readonly RaftLife[]): Mark[] {
  return rafts.flatMap((raft): Mark[] => {
    if (raft.until === Infinity) return [];
    const from = raft.until + MARKED_DAYS;
    const beside = new Set(neighbors(raft.cell));
    // Whoever lives longest beside the gap looks after the light.
    const [host] = rafts
      .filter((other) => beside.has(other.cell) && other.from <= from && other.until > from)
      .sort((a, b) => b.until - a.until);
    const next = Math.min(
      ...rafts
        .filter((other) => other.cell === raft.cell && other.from > raft.until)
        .map((r) => r.from),
      Infinity,
    );
    const until = Math.min(next - CAST_DAYS, host?.until ?? -Infinity);
    if (!host || until <= from) return [];
    const far = Math.hypot(raft.x, raft.z) || 1;
    return [
      {
        ...raft,
        ...{ x: raft.x * (1 + MARK_OUT / far), z: raft.z * (1 + MARK_OUT / far) },
        ...{ from, until, tended: host.id, since: raft.until + SINKING_DAYS },
      },
    ];
  });
}

/** The bench on every raft that ever lies at the watch. It stands where the deck ends in the open sea. */
function benchesOf(
  rafts: readonly RaftLife[],
  front: number,
  corner: Steps,
  level: (x: number, z: number) => number,
): Bench[] {
  const at = turned(front, BENCH.right, BENCH.ahead);
  return rafts
    .filter(({ cell }) => cell === cellAt(...corner))
    .map(({ x, z, from, until }) => ({
      ...{ x: x + at.x, y: level(x, z) + DECK_HEIGHT, z: z + at.z },
      ...{ heading: front + BENCH.turn, from, until },
    }));
}

/** The sea anchor with the watch on it, and its gangway to each raft that ever lay beside it. */
function anchorOf(
  rafts: readonly RaftLife[],
  front: number,
  corner: Steps,
  level: (x: number, z: number) => number,
): Placement[] {
  const at = anchorAt(front, corner);
  const watch: Placement = {
    kind: 'watch-spar',
    variant: 0,
    structure: null,
    ...at,
    y: level(at.x, at.z),
    heading: front + VIEW_TURN,
    scale: 1,
  };
  const heading = front + (ANCHOR_SIDE * Math.PI) / 3;
  const ways = rafts
    .filter(({ cell }) => cell === cellAt(...corner))
    .map(({ x, z, from, until }): Placement => {
      const gate = turned(heading, 0, GANGWAY_OUT);
      const [atX, atZ] = [x + gate.x, z + gate.z];
      return {
        ...{ kind: 'spar-walk', variant: 0, structure: null, x: atX, y: level(atX, atZ), z: atZ },
        ...{ heading, scale: 1, from, until: until + TORN_DAYS },
      };
    });
  return [watch, ...ways];
}

/** Names on the rail: how far apart they hang, from a post on, and how high the rows are, in meters. */
const NAMES = {
  first: 0.2,
  step: 0.285,
  rows: [1.055, 0.965, 0.875, 0.785, 0.695, 0.605, 0.515, 0.425, 0.335],
};
/** Rows of names that fill the whole rail before the next ones begin. */
const ROWS_AT_ONCE = 3;

/**
 * Where the names of the dead hang: at the rail of the watch, one for each day in `days`. The first
 * ones hang before the visitor. From there, the rows go back along both sides.
 */
export function namesOnRail(
  days: readonly number[],
  front: number,
  corner: Steps,
  level: (x: number, z: number) => number,
): Placement[] {
  const { x, z } = anchorAt(front, corner);
  const y = level(x, z) + STAND_FLOOR;
  const heading = front + VIEW_TURN;
  // Both parts of the rail on one side begin and end with a post.
  const inRow = (length: number): number =>
    Math.floor((length - 2 * NAMES.first) / NAMES.step + 1e-6) + 1;
  const [before, beside] = [inRow(STAND_SIDE), inRow(STAND_DEPTH - STAND_SIDE / 2)];
  const columns = before + beside;
  return days.flatMap((from, i): Placement[] => {
    // The rail to the right of the post is the one that the visitor sees, so it comes first.
    const side = i % 2 === 1 ? 1 : -1;
    const place = Math.floor(i / 2);
    const column = Math.floor(place / ROWS_AT_ONCE);
    const row = Math.floor(column / columns) * ROWS_AT_ONCE + (place % ROWS_AT_ONCE);
    const high = NAMES.rows[row];
    if (high === undefined) return [];
    const isBefore = column % columns < before;
    const nth = isBefore ? column % columns : (column % columns) - before;
    const along = (isBefore ? 0 : STAND_SIDE) + NAMES.first + nth * NAMES.step;
    const [right, ahead] = alongStand(side, along, 0.03);
    const at = turned(heading, right, STAND_POST + ahead);
    return [
      {
        kind: 'name-plate',
        variant: (i * 5 + 1) % PLATE_VARIANTS,
        structure: null,
        x: x + at.x,
        y: y + high,
        z: z + at.z,
        heading: heading + Math.PI + (side * Math.PI) / (isBefore ? 6 : 2),
        scale: 1,
        from,
      },
    ];
  });
}

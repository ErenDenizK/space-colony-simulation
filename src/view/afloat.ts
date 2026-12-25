/**
 * How a town lies on a sea without a shore.
 *
 * Its rafts lie side by side like the cells of a honeycomb. Which raft lies where, what stands on
 * it, and when it went down is said by the state. The picture only finds a place on the deck. So the
 * shape of the town is its state: each row of rafts holds the waves back from the next one, and each
 * raft that is lost brings the open water one row closer to the first, where the visitor stands.
 */

import { neighbors, placeOf, slotsOf } from '../core/colony/honeycomb.ts';
import type { Structure } from '../core/colony/types.ts';
import { smoothstep } from '../core/math.ts';
import { PITCH, placeOfCell, RAFT_HALF } from './honeycomb.ts';
import { PLATE_VARIANTS } from './objects/name-plates.ts';
import { alongStand, STAND_FLOOR, STAND_SIDE } from './objects/raft-stand.ts';
import { besideRail, DECK_HEIGHT, RAFT_VARIANTS, RAIL_INSET, railPosts } from './objects/rafts.ts';
import type { Placement } from './settlement.ts';

/** Days that a raft takes to go down. */
export const SINKING_DAYS = 60;
/** How deep it goes in that time, in meters, and how far it leans, in radians. */
const SINKS_METERS = 15;
const SINKS_LEAN = 0.42;
/** Days that a new raft takes to appear at its place. */
const CAST_DAYS = 40;

/** Direction in which the visitor on the first raft looks, against that of the first neighbor. */
export const VIEW_TURN = Math.PI / 6;

/** A place on a deck: meters to the side and ahead, and the way that a home there looks. */
interface Place {
  right: number;
  ahead: number;
  turn: number;
}

/** Two rows of homes that look over the nearer edge. Places 0 and 1 belong together, and 2 and 3. */
const PLACES: readonly Place[] = [
  { right: 11, ahead: 10, turn: 0 },
  { right: -11, ahead: 10, turn: 0 },
  { right: 11, ahead: -10, turn: Math.PI },
  { right: -11, ahead: -10, turn: Math.PI },
];

/**
 * Places on the rafts that lie straight ahead of the visitor. They leave the middle free, so that
 * the view goes on over the deck, along the water behind it, and out to the sea.
 */
const AVENUE: readonly Place[] = [1, -1].flatMap((side) =>
  [9.5, -9.5].map((along): Place => {
    const { x, z } = turned(VIEW_TURN, side * 13.5, along);
    return { right: x, ahead: z, turn: VIEW_TURN + (side * Math.PI) / 2 };
  }),
);

/** Whether a raft lies straight ahead of the visitor. */
export function isOnAvenue(cell: number): boolean {
  const [q, r] = placeOf(cell);
  return q === r && q > 0;
}

/** Where things go that find no other place, because the town is short of rafts. */
const CROWDED: readonly Place[] = [
  { right: 0, ahead: 0, turn: 0 },
  { right: 0, ahead: 20, turn: 0 },
  { right: 0, ahead: -20, turn: Math.PI },
];

/** The places on the raft in a cell. */
const placesOn = (cell: number): readonly Place[] => (isOnAvenue(cell) ? AVENUE : PLACES);

/** How far the evening glow stands beside the middle of that view, in radians. */
const GLOW_ASIDE = 0.04;
/** From where the wind comes, against that view: from the side, and a little from ahead. */
const WIND_TURN = 1.3;

/**
 * Direction of the first neighbor of the first raft, as an angle around y. A town at sea can turn as
 * it likes, so it turns the view from the first raft toward the evening.
 */
export const frontAtSea = (glow: number | null): number =>
  glow === null ? 0.6 : glow + GLOW_ASIDE - VIEW_TURN;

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
}

/** Everything that the picture keeps in mind about a floating town besides what stands there. */
export interface Fleet {
  front: number;
  rafts: readonly RaftLife[];
}

/** Somewhere to stand, what one looks at from there, and the middle of the deck. As in `aloft.ts`. */
export interface Overlook {
  deck: { x: number; y: number; z: number; heading: number };
  eye: [number, number, number];
  target: [number, number, number];
}

/** A tower would cut the view from the first raft in two, so it stands at the side. */
const isTall = ({ kind }: Structure): boolean => kind === 'wind-turbine';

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
  ) => Placement[],
  level: (x: number, z: number) => number,
): { placements: Placement[]; fleet: Fleet } {
  const placements: Placement[] = [];
  const rafts = new Map<number, RaftLife>();
  for (const { id, kind, cell, builtDay, sunkDay } of structures) {
    if (kind !== 'raft' || cell === null) continue;
    const at = placeOfCell(placeOf(cell), front);
    // Where another one went down, the new raft waits in the picture until that one is out of sight.
    const before = [...rafts.values()].findLast((raft) => raft.cell === cell);
    const from = Math.max(builtDay, before ? before.until + SINKING_DAYS + CAST_DAYS : 0);
    rafts.set(id, { id, cell, ...at, from, until: sunkDay ?? Infinity });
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
  placements.push(...linksOf([...rafts.values()], front, level));
  const first = [...rafts.values()].find(({ cell }) => cell === 0);
  if (first) placements.push(standOf(first, front, level(0, 0)));

  /** Who has each place on a raft, and until when. */
  const taken = new Map<number, number[]>();
  /** How many things found no place on a raft. */
  const crowds = new Map<number, number>();
  // Tall and large things of a day choose first, because fewer places suit them.
  const inOrder = structures
    .filter(({ raft }) => raft !== null)
    .sort(
      (a, b) =>
        a.builtDay - b.builtDay ||
        Number(isTall(b)) - Number(isTall(a)) ||
        slotsOf(b.kind) - slotsOf(a.kind) ||
        a.id - b.id,
    );
  const { eye, target } = overlook(front);
  const view = Math.atan2(target[0] - eye[0], target[2] - eye[2]);
  /** How far a place on a raft lies beside the middle of the view from the first raft, in radians. */
  const beside = (raft: RaftLife, i: number): number => {
    const { right, ahead } = placesOn(raft.cell)[i]!;
    const at = turned(front, right, ahead);
    const way = Math.atan2(raft.x + at.x - eye[0], raft.z + at.z - eye[2]) - view;
    return Math.abs(Math.atan2(Math.sin(way), Math.cos(way)));
  };
  for (const structure of inOrder) {
    const raft = rafts.get(structure.raft!);
    if (!raft) continue;
    const until = taken.get(raft.id) ?? PLACES.map(() => -Infinity);
    taken.set(raft.id, until);
    const size = slotsOf(structure.kind);
    const isFree = (i: number): boolean => until[i]! <= structure.builtDay;
    const free = PLACES.map((_, i) => i).filter(
      (i) => i % size === 0 && until.slice(i, i + size).every((_, k) => isFree(i + k)),
    );
    // Small things share a side, so that a large one finds the other side free.
    const slot = isTall(structure)
      ? free.sort((a, b) => beside(raft, b) - beside(raft, a))[0]
      : (free.find((i) => size === 1 && !isFree(i ^ 1)) ?? free[0]);
    let own = placesOn(raft.cell);
    if (slot === undefined) {
      const lots = crowds.get(raft.id) ?? 0;
      crowds.set(raft.id, lots + 1);
      own = [CROWDED[lots % CROWDED.length]!];
    } else {
      until.fill(structure.clearedDay ?? Infinity, slot, slot + size);
      own = own.slice(slot, slot + size);
    }
    const middle = (value: (place: Place) => number): number =>
      own.reduce((sum, place) => sum + value(place), 0) / own.length;
    const [right, ahead] = [middle((place) => place.right), middle((place) => place.ahead)];
    const at = turned(front, right, ahead);
    const [x, z] = [raft.x + at.x, raft.z + at.z];
    placements.push(
      ...unitsOf(
        structure,
        { x, z, heading: front + own[0]!.turn },
        level(raft.x, raft.z) + DECK_HEIGHT,
      ),
    );
  }
  return { placements, fleet: { front, rafts: [...rafts.values()] } };
}

/** A bridge with its joints for every two rafts that ever lay side by side. */
function linksOf(
  rafts: readonly RaftLife[],
  front: number,
  level: (x: number, z: number) => number,
): Placement[] {
  const links: Placement[] = [];
  const byCell = new Map<number, RaftLife[]>();
  for (const raft of rafts) byCell.set(raft.cell, [...(byCell.get(raft.cell) ?? []), raft]);
  for (const raft of rafts)
    for (let side = 0; side < 3; side += 1) {
      for (const other of byCell.get(neighbors(raft.cell)[side]!) ?? []) {
        const from = Math.max(raft.from, other.from);
        const until = Math.min(raft.until, other.until);
        if (from >= until) continue;
        const [x, z] = [(raft.x + other.x) / 2, (raft.z + other.z) / 2];
        links.push({
          kind: 'raft-link',
          variant: (raft.cell * 3 + side) % 3,
          structure: null,
          x,
          y: level(x, z),
          z,
          heading: front + (side * Math.PI) / 3,
          scale: 1,
          from,
          until,
        });
      }
    }
  return links;
}

/** Share of a raft, a bridge, or a home that has appeared on a day. Nothing shrinks at sea: it sinks. */
export function risenAt(from: number, day: number): number {
  return from <= 0 ? 1 : smoothstep(from - CAST_DAYS, from, day);
}

/** How far a raft has gone down on a day: meters, and how far it leans, in radians. */
export function sunkAt(until: number, day: number): { depth: number; lean: number } {
  const share = (day - until) / SINKING_DAYS;
  if (share <= 0) return { depth: 0, lean: 0 };
  // It fills on one side, leans, hangs there for a while, and then goes down all at once.
  return {
    depth: SINKS_METERS * Math.min(1.4, 0.12 * smoothstep(0, 0.4, share) + 0.9 * share ** 4),
    lean: SINKS_LEAN * smoothstep(0, 0.62, share),
  };
}

/**
 * The visitor stands at the corner of the first raft that looks along the water between two others,
 * a step beside the post, so that nothing cuts the view. `back` and `aside` are meters from the post.
 */
const STAND = { back: 2.9, aside: 1, eye: 1.65 };
/** The eye looks this far below the horizontal, as a share of the way. */
const LOOKS_DOWN = 0.05;
/** From the middle of a raft to the post of its rail in each corner, in meters. */
const POST_OUT = ((RAFT_HALF - RAIL_INSET) * 2) / Math.sqrt(3);

export function overlook(front: number): Overlook {
  const heading = front + VIEW_TURN;
  const [s, c] = [Math.sin(heading), Math.cos(heading)];
  const out = POST_OUT - STAND.back;
  const eye: [number, number, number] = [
    s * out - c * STAND.aside,
    DECK_HEIGHT + STAND_FLOOR + STAND.eye,
    c * out + s * STAND.aside,
  ];
  const far = 2.2 * PITCH;
  return {
    deck: { x: 0, y: DECK_HEIGHT, z: 0, heading: front },
    eye,
    target: [eye[0] + s * far, eye[1] - LOOKS_DOWN * far, eye[2] + c * far],
  };
}

/** The landing on which the visitor stands, over that corner. It goes wherever the first raft goes. */
export function standOf(raft: RaftLife, front: number, level: number): Placement {
  const at = turned(front + VIEW_TURN, 0, POST_OUT);
  return {
    kind: 'raft-stand',
    variant: 0,
    structure: raft.id,
    x: raft.x + at.x,
    y: level + DECK_HEIGHT,
    z: raft.z + at.z,
    heading: front + VIEW_TURN,
    scale: 1,
  };
}

/** Names on the rail: how far apart they hang, from the post on, and how high the rows are, in meters. */
const NAMES = { first: 0.2, step: 0.285, rows: [1.055, 0.965, 0.875], beside: 0.17 };

/**
 * Where the names of the dead hang. The first ones are at the landing where the visitor stands. Once
 * its two rails are full, the rows go on along the rail of the deck, one name for each day in `days`.
 */
export function namesOnRail(
  days: readonly number[],
  front: number,
  level: (x: number, z: number) => number,
): Placement[] {
  const deck = level(0, 0) + DECK_HEIGHT;
  const plate = (
    i: number,
    at: { x: number; z: number },
    y: number,
    heading: number,
  ): Placement => ({
    kind: 'name-plate',
    variant: (i * 5 + 1) % PLATE_VARIANTS,
    structure: null,
    ...at,
    y,
    heading,
    scale: 1,
    from: days[i]!,
  });
  const rows = NAMES.rows.length;
  const onStand = Math.floor((STAND_SIDE - 2 * NAMES.first) / NAMES.step) + 1;
  const posts = railPosts();
  const end = posts.at(-1)!;
  // Places along half of one side, counted from its corner. None is at a post or in the gate.
  const free: number[] = [];
  for (let along = 0.42; along < end - 1.2; along += NAMES.step)
    if (posts.every((post) => Math.abs(end - along - post) > NAMES.beside)) free.push(along);
  return days.flatMap((_, i): Placement[] => {
    // The rail to the right of the post is the one that the visitor sees, so it comes first.
    const isLeft = i % 2 === 1;
    const y = NAMES.rows[Math.floor(i / 2) % rows]!;
    const column = Math.floor(i / (2 * rows));
    if (column < onStand) {
      const side = isLeft ? 1 : -1;
      const [right, ahead] = alongStand(side, NAMES.first + column * NAMES.step, 0.03);
      const heading = front + VIEW_TURN + Math.PI + (side * Math.PI) / 6;
      const at = turned(front + VIEW_TURN, right, POST_OUT + ahead);
      return [plate(i, at, deck + STAND_FLOOR + y, heading)];
    }
    const along = free[(column - onStand) % free.length]!;
    const corner = Math.floor((column - onStand) / free.length);
    if (corner > 5) return [];
    const side = (isLeft ? corner + 1 : 6 - corner) % 6;
    const [right, ahead] = besideRail(side, isLeft ? along - end : end - along, 0.035);
    return [
      plate(i, turned(front, right, ahead), deck + y, front + (side * Math.PI) / 3 + Math.PI),
    ];
  });
}

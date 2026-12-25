/**
 * How a town lies on a sea without a shore.
 *
 * Its rafts lie side by side like the cells of a honeycomb. Which raft lies where, what stands on
 * it, and when it went down is said by the state. The picture only finds a place on the deck. So the
 * shape of the town is its state: each row of rafts holds the waves back from the next one, and each
 * raft that is lost brings the open water one row closer to the first, where the visitor stands.
 */

import { smoothstep } from '../core/math.ts';
import { cellOf, GAP, PITCH, placeOfCell, RAFT_HALF, SIDES, stepsOf } from './honeycomb.ts';
import { DECK_HEIGHT, RAFT_VARIANTS, RAIL_INSET } from './objects/rafts.ts';
import type { AtSea } from './sea-draft.ts';
import { slotsOf } from './sea-draft.ts';
import type { Placement } from './settlement.ts';

/** Days that a raft takes to go down. */
export const SINKING_DAYS = 60;
/** How deep it goes in that time, in meters, and how far it leans, in radians. */
const SINKS_METERS = 15;
const SINKS_LEAN = 0.42;
/** Days that a new raft takes to appear at its place. */
const CAST_DAYS = 40;

/** The four places on a deck, in meters to the side and ahead. Homes look over the nearer edge. */
const PLACES = [
  { right: 11, ahead: 10 },
  { right: -11, ahead: 10 },
  { right: 11, ahead: -10 },
  { right: -11, ahead: -10 },
] as const;

/** Direction in which the visitor on the first raft looks, against that of the first neighbor. */
const VIEW_TURN = Math.PI / 6;
/** How far the evening glow stands beside the middle of that view, in radians. */
const GLOW_ASIDE = 0.1;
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

/** Meters to the side and ahead, turned with the town. */
function turned(front: number, right: number, ahead: number): { x: number; z: number } {
  const [s, c] = [Math.sin(front), Math.cos(front)];
  return { x: right * c + ahead * s, z: ahead * c - right * s };
}

/** Whether a raft lies there on a day, from 0 while it is on its way to 1. */
export const isAfloat = ({ from, until }: RaftLife, day: number): boolean =>
  from <= day && day < until;

/**
 * Lays out a floating town. `unitsOf` stands one structure at a place, and `level` is the height of
 * the still water, which bends away with the planet.
 */
export function planAtSea(
  structures: readonly AtSea[],
  front: number,
  unitsOf: (
    structure: AtSea,
    at: { x: number; z: number; heading: number },
    y: number,
  ) => Placement[],
  level: (x: number, z: number) => number,
): { placements: Placement[]; fleet: Fleet } {
  const placements: Placement[] = [];
  const rafts = new Map<number, RaftLife>();
  for (const { id, kind, cell, builtDay, sunkDay } of structures) {
    if (kind !== 'raft' || cell === null) continue;
    const at = placeOfCell(stepsOf(cell), front);
    const until = sunkDay ?? Infinity;
    rafts.set(id, { id, cell, ...at, from: builtDay, until });
    placements.push({
      kind: 'raft',
      variant: (cell * 7 + id) % RAFT_VARIANTS,
      structure: id,
      ...at,
      y: level(at.x, at.z),
      heading: front,
      scale: 1,
    });
  }
  placements.push(...linksOf([...rafts.values()], front, level));

  /** Who has each place on a raft, and until when. */
  const taken = new Map<number, number[]>();
  const inOrder = structures
    .filter(({ raft }) => raft !== null)
    .sort((a, b) => a.builtDay - b.builtDay || a.id - b.id);
  for (const structure of inOrder) {
    const raft = rafts.get(structure.raft!);
    if (!raft) continue;
    const until = taken.get(raft.id) ?? PLACES.map(() => -Infinity);
    taken.set(raft.id, until);
    const size = slotsOf(structure.kind);
    const first = [0, 1, 2, 3].find(
      (i) =>
        i % size === 0 &&
        until.slice(i, i + size).every((day) => day <= structure.builtDay) &&
        i + size <= 4,
    );
    if (first === undefined) continue;
    until.fill(structure.clearedDay ?? Infinity, first, first + size);
    const own = PLACES.slice(first, first + size);
    const middle = (value: (place: (typeof PLACES)[number]) => number): number =>
      own.reduce((sum, place) => sum + value(place), 0) / size;
    const [right, ahead] = [middle((place) => place.right), middle((place) => place.ahead)];
    const at = turned(front, right, ahead);
    const [x, z] = [raft.x + at.x, raft.z + at.z];
    placements.push(
      ...unitsOf(
        structure,
        { x, z, heading: ahead < 0 ? front + Math.PI : front },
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
      const [q, r] = stepsOf(raft.cell);
      const [dq, dr] = SIDES[side]!;
      for (const other of byCell.get(cellOf([q + dq, r + dr])) ?? []) {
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
const STAND = { back: 2.1, aside: 1.35, eye: 1.65 };
/** The eye looks this far below the horizontal, as a share of the way. */
const LOOKS_DOWN = 0.022;

export function overlook(front: number): Overlook {
  const heading = front + VIEW_TURN;
  const [s, c] = [Math.sin(heading), Math.cos(heading)];
  const out = ((RAFT_HALF - RAIL_INSET) * 2) / Math.sqrt(3) - STAND.back;
  const eye: [number, number, number] = [
    s * out - c * STAND.aside,
    DECK_HEIGHT + STAND.eye,
    c * out + s * STAND.aside,
  ];
  const far = 2.2 * PITCH;
  return {
    deck: { x: 0, y: DECK_HEIGHT, z: 0, heading: front },
    eye,
    target: [eye[0] + s * far, eye[1] - LOOKS_DOWN * far, eye[2] + c * far],
  };
}

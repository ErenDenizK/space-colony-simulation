/**
 * Where people walk in a town at sea: from each door to the middle of its raft, and over the
 * bridges to the first raft.
 *
 * On each deck, all ways meet in one place near its middle. They lead around what stands there, and
 * everybody who passes a gate takes the same way, so ways that meet are one.
 */

import { cellAt, neighbors, placeOf } from '../core/colony/honeycomb.ts';
import type { Structure } from '../core/colony/types.ts';
import { homewardOver, type RaftLife, type Stands } from './afloat.ts';
import { DeckMap, type Flat, type Spot } from './deck-layout.ts';
import { doorstepOf } from './doors.ts';
import { GAP, PITCH, placeOfCell, RAFT_HALF, type Steps } from './honeycomb.ts';
import { DECK_HEIGHT } from './objects/rafts.ts';
import type { WornPath } from './paths.ts';
import { nearestCell } from './riding.ts';
import type { Placement } from './settlement.ts';
import { keepWays } from './ways.ts';

/** From the middle of a side to where people turn along the rail, in meters. */
const INSIDE = 2.4;

/** The ways of one raft: from each gate, and from any door, to where they all meet. */
class RaftWays {
  private readonly map: DeckMap;
  private readonly legs = new Map<number, Flat[]>();

  constructor(spots: readonly Spot[]) {
    this.map = new DeckMap(spots);
  }

  /** From the middle of the bridge at a side to the middle of the raft. */
  fromGate(side: number): Flat[] {
    const known = this.legs.get(side);
    if (known) return known;
    const angle = (side * Math.PI) / 3;
    const at = (out: number): Flat => [Math.sin(angle) * out, Math.cos(angle) * out];
    const gate = at(RAFT_HALF - INSIDE);
    const leg = [at(PITCH / 2), at(RAFT_HALF - 0.4), gate, ...this.map.toHub(...gate).slice(1)];
    this.legs.set(side, leg);
    return leg;
  }

  fromDoor(right: number, ahead: number): Flat[] {
    return this.map.toHub(right, ahead);
  }

  /** From one gate to another. Whoever would only turn around in the middle leaves that part out. */
  across(from: number, to: number): Flat[] {
    const [come, go] = [this.fromGate(from), this.fromGate(to)];
    let shared = 0;
    const isSame = (i: number): boolean => {
      const [a, b] = [come.at(-1 - i), go.at(-1 - i)];
      return a !== undefined && b !== undefined && a[0] === b[0] && a[1] === b[1];
    };
    while (isSame(shared + 1)) shared += 1;
    return [...come.slice(0, come.length - shared), ...go.slice(0, -1 - shared).toReversed()];
  }
}

/** A place at the outer rail, where people stand and look at the sea. */
export interface AtRail {
  x: number;
  z: number;
  /** Direction in which they look, as an angle around y. */
  heading: number;
  /** Direction straight out over the rail, as an angle around y. */
  across: number;
  /** Meters that are free along the rail to the left and to the right of here. */
  room: readonly [left: number, right: number];
  /** x and z of every corner of the way from here to the first raft. */
  path: Float32Array;
  /** The same from another place along the rail, around whatever stands on the deck. */
  pathFrom: (x: number, z: number) => Float32Array;
  /** Rows of all rafts that ever lie there. */
  rafts: readonly number[];
}

/**
 * Places at the rail of the outermost raft: the side, and meters from its middle toward the corner
 * that lies farthest out. The way to the watch begins at the gate of side 2.
 */
const AT_RAIL: readonly (readonly [side: number, along: number])[] = [
  ...[1.5, 3.1, 4.7, 6.3, 7.9].map((along) => [1, along] as const),
  ...[-5.4, -7, -8.6].map((along) => [2, along] as const),
];
/**
 * Along each side, people stand between these places. Beyond the first ones are the way through the
 * gate and the bench, and beyond the others the corner.
 */
const RAIL_ENDS: Record<number, readonly [least: number, most: number]> = {
  1: [1.1, 11],
  2: [-11, -4.8],
};
/** From the middle of the raft to people at the rail, in meters. */
const RAIL_OUT = RAFT_HALF - 1.15;
/** They look a little more to where the wind comes from than straight out. */
const RAIL_TURN = 0.35;

/** Ways from every door of a town at sea, as `planPaths` draws them on land, and from the rail. */
export function planDeckWays(
  placements: readonly Placement[],
  structures: readonly Structure[],
  rafts: readonly RaftLife[],
  stands: Stands,
  front: number,
  corner: Steps,
): { paths: WornPath[]; rail: AtRail[]; crossed: Map<number, readonly number[]> } {
  const [s, c] = [Math.sin(front), Math.cos(front)];
  const raftOf = new Map(rafts.map((raft) => [raft.id, raft]));
  const homeward = homewardOver(rafts);

  // One deck for each cell, with everything that ever stands there.
  const ways = new Map<number, RaftWays>();
  const waysOf = (cell: number): RaftWays => {
    const known = ways.get(cell);
    if (known) return known;
    const spots = rafts
      .filter((raft) => raft.cell === cell)
      .flatMap(({ id }) => stands.get(id) ?? [])
      .map(({ spot }) => spot);
    const made = new RaftWays(spots);
    ways.set(cell, made);
    return made;
  };

  /** The way from a place on a raft to the middle of the first one. */
  const wayFrom = (
    raft: RaftLife,
    outBy: ReadonlyMap<number, number>,
    fromX: number,
    fromZ: number,
  ): Float32Array => {
    const points: number[] = [fromX, fromZ];
    const add = (cell: number, line: readonly Flat[]): void => {
      const { x, z } = placeOfCell(placeOf(cell), front);
      for (const [right, ahead] of line)
        points.push(x + right * c + ahead * s, z + ahead * c - right * s);
    };
    const [dx, dz] = [fromX - raft.x, fromZ - raft.z];
    let { cell } = raft;
    add(cell, waysOf(cell).fromDoor(dx * c - dz * s, dx * s + dz * c));
    // Then from raft to raft. Every line ends with the middle of a bridge, or of the first raft.
    let line = cell === 0 ? [] : waysOf(cell).fromGate(outBy.get(cell)!).toReversed().slice(1);
    while (cell !== 0) {
      add(cell, line);
      const side = outBy.get(cell)!;
      cell = neighbors(cell)[side]!;
      const entered = (side + 3) % 6;
      line =
        cell === 0
          ? waysOf(cell).fromGate(entered).slice(1)
          : waysOf(cell).across(entered, outBy.get(cell)!).slice(1);
      if (cell === 0) add(cell, line);
    }
    return Float32Array.from(points);
  };

  const paths: WornPath[] = [];
  const crossed = new Map<number, readonly number[]>();
  /** Rows of the rafts at the watch. */
  const outermost: number[] = [];
  placements.forEach((p, row) => {
    if (p.structure === null) return;
    if (p.kind === 'raft') {
      if (raftOf.get(p.structure)!.cell === cellAt(...corner)) outermost.push(row);
      return;
    }
    if (placements[row - 1]?.structure === p.structure) return;
    const raft = raftOf.get(structures[p.structure]!.raft ?? -1);
    if (!raft) return;
    const door = doorstepOf(p);
    const [doorX, doorZ] = door ? [door.x, door.z] : [p.x + 6 * s, p.z + 6 * c];
    const { builtDay, clearedDay, sunkDay } = structures[p.structure]!;
    const outBy = homeward(builtDay, Math.min(clearedDay ?? Infinity, sunkDay ?? Infinity));
    const points = wayFrom(raft, outBy, doorX, doorZ);
    paths.push({ placement: row, points, width: 1.2 });
    const over: number[] = [];
    for (let { cell } = raft; cell !== 0; cell = neighbors(cell)[outBy.get(cell)!]!)
      over.push(cell);
    crossed.set(row, over);
  });
  keepWays(
    paths,
    paths.map(({ placement, points }) => ({
      ends: [placement],
      points: Array.from({ length: points.length / 2 }, (_, i) => [
        points[2 * i]!,
        points[2 * i + 1]!,
      ]),
      used: 1,
      half: 0.3,
      loads: 0,
      gate: null,
    })),
  );
  const [first] = outermost;
  const raft = first === undefined ? undefined : raftOf.get(placements[first]!.structure!);
  const outBy = homeward(0, Infinity);
  const rail = AT_RAIL.flatMap(([side, along]): AtRail[] => {
    if (!raft) return [];
    const angle = front + (side * Math.PI) / 3;
    const [sin, cos] = [Math.sin(angle), Math.cos(angle)];
    const x = raft.x + RAIL_OUT * sin + along * cos;
    const z = raft.z + RAIL_OUT * cos - along * sin;
    const heading = angle + (side === 1 ? RAIL_TURN : -RAIL_TURN);
    const [least, most] = RAIL_ENDS[side]!;
    const room = [most - along, along - least] as const;
    const pathFrom = (fromX: number, fromZ: number): Float32Array =>
      wayFrom(raft, outBy, fromX, fromZ);
    return [
      { x, z, heading, across: angle, room, path: pathFrom(x, z), pathFrom, rafts: outermost },
    ];
  });
  return { paths, rail, crossed };
}

/** Height of a deck or a bridge below a place at rest. `level` is the still water. */
export function deckAt(
  x: number,
  z: number,
  front: number,
  level: (x: number, z: number) => number,
): number {
  const middle = placeOfCell(nearestCell(x, z, front), front);
  const [dx, dz] = [x - middle.x, z - middle.z];
  let [out, wayX, wayZ] = [-Infinity, 0, 0];
  for (let side = 0; side < 6; side += 1) {
    const angle = front + (side * Math.PI) / 3;
    const along = dx * Math.sin(angle) + dz * Math.cos(angle);
    if (along > out) [out, wayX, wayZ] = [along, Math.sin(angle), Math.cos(angle)];
  }
  const here = level(middle.x, middle.z);
  if (out <= RAFT_HALF - 0.75) return here + DECK_HEIGHT;
  const there = level(middle.x + wayX * PITCH, middle.z + wayZ * PITCH);
  const share = Math.max(0, (out - RAFT_HALF) / GAP);
  return here + (there - here) * share + DECK_HEIGHT + 0.12;
}

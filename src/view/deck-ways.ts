/**
 * Where people walk in a town at sea: from each door to the middle of its raft, and over the
 * bridges to the first raft.
 *
 * On each deck, all ways meet in one place near its middle. They lead around what stands there, and
 * everybody who passes a gate takes the same way, so ways that meet are one.
 */

import { neighbors, placeOf } from '../core/colony/honeycomb.ts';
import type { Structure } from '../core/colony/types.ts';
import type { RaftLife, Stands } from './afloat.ts';
import { DeckMap, type Flat, type Spot } from './deck-layout.ts';
import { doorstepOf } from './doors.ts';
import { GAP, PITCH, placeOfCell, RAFT_HALF } from './honeycomb.ts';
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

/** For each cell, the side through which people leave it for the first raft, by the shortest way. */
export function wayHome(all: Iterable<number>): Map<number, number> {
  const outBy = new Map<number, number>([[0, 0]]);
  const cells = new Set(all);
  for (let edge = [0]; edge.length > 0;) {
    const next: number[] = [];
    for (const cell of edge)
      neighbors(cell).forEach((other, side) => {
        if (!cells.has(other) || outBy.has(other)) return;
        outBy.set(other, (side + 3) % 6);
        next.push(other);
      });
    edge = next;
  }
  return outBy;
}

/** Ways from every door of a town at sea, as `planPaths` draws them on land. */
export function planDeckWays(
  placements: readonly Placement[],
  structures: readonly Structure[],
  rafts: readonly RaftLife[],
  stands: Stands,
  front: number,
): WornPath[] {
  const [s, c] = [Math.sin(front), Math.cos(front)];
  const raftOf = new Map(rafts.map((raft) => [raft.id, raft]));
  const outBy = wayHome(rafts.map(({ cell }) => cell));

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

  const paths: WornPath[] = [];
  placements.forEach((p, row) => {
    if (p.structure === null || p.kind === 'raft') return;
    if (placements[row - 1]?.structure === p.structure) return;
    const raft = raftOf.get(structures[p.structure]!.raft ?? -1);
    if (!raft) return;
    const door = doorstepOf(p);
    const [doorX, doorZ] = door ? [door.x, door.z] : [p.x + 6 * s, p.z + 6 * c];
    const points: number[] = [doorX, doorZ];
    const add = (cell: number, line: readonly Flat[]): void => {
      const { x, z } = placeOfCell(placeOf(cell), front);
      for (const [right, ahead] of line)
        points.push(x + right * c + ahead * s, z + ahead * c - right * s);
    };
    const [dx, dz] = [doorX - raft.x, doorZ - raft.z];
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
    paths.push({ placement: row, points: Float32Array.from(points), width: 1.2 });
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
  return paths;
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

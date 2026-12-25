/**
 * Where people walk in a town at sea: from each door to the middle of its raft, and over the
 * bridges to the first raft.
 *
 * Buildings leave a cross free in the middle of a deck and a way along its rail. Every corner below
 * is shared by all who pass it, so ways that meet are one.
 */

import { neighbors, placeOf } from '../core/colony/honeycomb.ts';
import type { Structure } from '../core/colony/types.ts';
import { isOnAvenue, VIEW_TURN, type RaftLife } from './afloat.ts';
import { doorstepOf } from './doors.ts';
import { GAP, PITCH, placeOfCell, RAFT_HALF } from './honeycomb.ts';
import { DECK_HEIGHT } from './objects/rafts.ts';
import type { WornPath } from './paths.ts';
import { nearestCell } from './riding.ts';
import type { Placement } from './settlement.ts';
import { keepWays } from './ways.ts';

type Flat = readonly [right: number, ahead: number];

const MIDDLE: Flat = [0, 0];
/** From the middle of a side to where people turn along the rail, in meters. */
const INSIDE = 2.4;
/** The four ends of the cross, in meters from the middle. */
const ENDS = { ahead: [0, 18.6], behind: [0, -18.6], right: [18.8, 0], left: [-18.8, 0] } as const;

/** Turns a place on a raft of the avenue, whose homes stand along the view of the visitor. */
const onAvenue = (right: number, ahead: number): Flat => {
  const [s, c] = [Math.sin(VIEW_TURN), Math.cos(VIEW_TURN)];
  return [right * c + ahead * s, ahead * c - right * s];
};
const [FAR, NEAR, BESIDE] = [onAvenue(0, 17.4), onAvenue(0, -17.4), 5] as const;

/** How to get from the gate in the middle of a side to the middle of the raft. */
function fromGate(side: number, cell: number): Flat[] {
  const angle = (side * Math.PI) / 3;
  const at = (out: number): Flat => [Math.sin(angle) * out, Math.cos(angle) * out];
  const ends = isOnAvenue(cell)
    ? [FAR, FAR, at(BESIDE), NEAR, NEAR, at(BESIDE)]
    : [ENDS.ahead, ENDS.right, ENDS.right, ENDS.behind, ENDS.left, ENDS.left];
  return [at(PITCH / 2), at(RAFT_HALF - INSIDE), ends[side]!];
}

/** The way over a raft from one gate to another. */
function across(from: number, to: number, cell: number): Flat[] {
  const [come, go] = [fromGate(from, cell), fromGate(to, cell).toReversed()];
  const [end, begins] = [come.at(-1)!, go[0]!];
  // Two gates on the same side of the deck need no way through its middle.
  return end === begins ? [...come, ...go.slice(1)] : [...come, MIDDLE, ...go];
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
  front: number,
): WornPath[] {
  const [s, c] = [Math.sin(front), Math.cos(front)];
  const raftOf = new Map(rafts.map((raft) => [raft.id, raft]));
  const outBy = wayHome(rafts.map(({ cell }) => cell));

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
    // From the step in front of the door to the nearest arm of the cross.
    const [dx, dz] = [doorX - raft.x, doorZ - raft.z];
    const [right, ahead] = [dx * c - dz * s, dx * s + dz * c];
    let { cell } = raft;
    if (isOnAvenue(cell)) {
      const side = Math.sign(right * Math.cos(VIEW_TURN) - ahead * Math.sin(VIEW_TURN));
      add(cell, [onAvenue(side * 20.6, 0), onAvenue(side * BESIDE, 0)]);
    } else if (Math.abs(ahead) > 9.5) {
      const end = ahead > 0 ? ENDS.ahead : ENDS.behind;
      add(cell, [[right, Math.sign(ahead) * Math.max(Math.abs(ahead) + 0.8, 17.4)], end]);
    } else add(cell, [[right, 0]]);
    add(cell, [MIDDLE]);
    // Then from raft to raft. Whoever passes a middle twice would only turn around there.
    while (cell !== 0) {
      const side = outBy.get(cell)!;
      add(cell, fromGate(side, cell).toReversed());
      cell = neighbors(cell)[side]!;
      const entered = (side + 3) % 6;
      if (cell === 0) add(cell, [...fromGate(entered, 0).slice(1), MIDDLE]);
      else {
        const line = across(entered, outBy.get(cell)!, cell);
        add(cell, line.slice(1, -fromGate(0, cell).length));
      }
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

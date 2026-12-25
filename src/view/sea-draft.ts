/**
 * What the rules of towns at sea will say about a colony, until they do.
 *
 * The names are those that the builder of the rules settled. Delete this file once
 * `core/colony/honeycomb.ts` and the new fields of `Structure` are there.
 */

import { DAYS_PER_YEAR, type ColonyState, type Structure } from '../core/colony/types.ts';
import { neighborsOf } from './honeycomb.ts';

/** What a structure at sea knows besides. */
export interface Moored {
  /** The raft that it stands on. Null for a raft, and on land. */
  raft: number | null;
  /** Rafts only: the cell of the honeycomb, 0 in the middle, counted in a spiral. */
  cell: number | null;
  /** Day on which it went down with its raft, or as one. */
  sunkDay: number | null;
  /** Day on which nothing was left of its wreck. */
  clearedDay: number | null;
}
export type AtSea = Omit<Structure, 'kind'> & Moored & { kind: string };

/** How much of a deck something takes, where 4 is all of it. */
export function slotsOf(kind: string): number {
  return kind === 'solar-field' ? 4 : kind === 'greenhouse' || kind === 'electronics-works' ? 2 : 1;
}

/** The part of a sample that tells how long the ship still is. */
export type SeaSample = ColonyState['history'][number] & { metalShare?: number | null };

/** A raft that goes down in the draft: its cell, and the year. */
export type Loss = readonly [cell: number, year: number];

const YEAR = DAYS_PER_YEAR;
/** Years between the day on which a building falls and the one on which nothing is left of it. */
const EATEN_YEARS = 5;

/** Puts a colony that knows nothing of the sea onto rafts. */
export function setAfloat(state: ColonyState, losses: readonly Loss[], leastShare: number): void {
  const things = [...(state.structures as unknown as AtSea[])].sort(
    (a, b) => a.builtDay - b.builtDay || a.id - b.id,
  );
  const lostOn = new Map(losses.map(([cell, year]) => [cell, year * YEAR]));
  interface Raft {
    structure: AtSea;
    /** Who takes how many places, and from when they are free again. */
    taken: { slots: number; until: number }[];
  }
  const rafts: Raft[] = [];
  const sinks = (raft: Raft): number => raft.structure.sunkDay ?? Infinity;
  const freeCell = (day: number): number => {
    const standing = new Set(
      rafts.filter((raft) => sinks(raft) > day).map((raft) => raft.structure.cell!),
    );
    for (let cell = 0; ; cell += 1) {
      const fell = rafts.some((raft) => raft.structure.cell === cell && sinks(raft) <= day);
      if (!standing.has(cell) && !fell) return cell;
    }
  };
  let id = state.structures.length;
  const cast = (day: number): Raft => {
    const cell = freeCell(day);
    const lost = lostOn.get(cell);
    const structure = {
      ...structuredClone(things[0]!),
      id: (id += 1) - 1,
      kind: 'raft',
      number: rafts.length + 1,
      builtDay: day,
      status: 'working',
      raft: null,
      cell,
      sunkDay: lost !== undefined && lost > day ? lost : null,
      clearedDay: null,
      timeline: [],
    } as AtSea;
    const raft = { structure, taken: [] };
    rafts.push(raft);
    return raft;
  };
  // The first ones wait for the ship.
  for (let i = 0; i < 7; i += 1) cast(0);
  for (const thing of things) {
    const ruin = thing.timeline.find(({ status }) => status === 'ruined');
    thing.cell = null;
    thing.clearedDay = ruin ? ruin.day + EATEN_YEARS * YEAR : null;
    const slots = slotsOf(thing.kind);
    const day = thing.builtDay;
    const hasRoom = (raft: Raft): boolean =>
      sinks(raft) > day &&
      raft.taken.reduce((sum, one) => sum + (one.until > day ? one.slots : 0), 0) + slots <= 4;
    const raft = rafts.find(hasRoom) ?? cast(Math.max(0, day - 60));
    raft.taken.push({ slots, until: thing.clearedDay ?? Infinity });
    thing.raft = raft.structure.id;
    thing.sunkDay = ruin && ruin.day < sinks(raft) ? null : raft.structure.sunkDay;
  }
  for (const thing of [...things, ...rafts.map(({ structure }) => structure)]) {
    if (thing.sunkDay === null) continue;
    thing.status = 'ruined';
    thing.timeline = [
      ...thing.timeline.filter(({ day }) => day < thing.sunkDay!),
      { day: thing.sunkDay, status: 'ruined', ending: 'sunk' as 'fallen' },
    ];
  }
  state.structures.push(...(rafts.map(({ structure }) => structure) as unknown as Structure[]));
  const end = 100 * YEAR;
  for (const line of state.history as SeaSample[])
    line.metalShare = 1 - (1 - leastShare) * Math.min(1, line.day / end) ** 0.8;
}

/** Rows of rafts between each of these cells and the open water. 0 has water on one side. */
export function rowsOf(cells: readonly number[]): Map<number, number> {
  const rows = new Map<number, number>();
  const all = new Set(cells);
  let edge = cells.filter((cell) => neighborsOf(cell).some((other) => !all.has(other)));
  for (let row = 0; edge.length > 0; row += 1) {
    for (const cell of edge) rows.set(cell, row);
    edge = [...new Set(edge.flatMap(neighborsOf))].filter(
      (cell) => all.has(cell) && !rows.has(cell),
    );
  }
  return rows;
}

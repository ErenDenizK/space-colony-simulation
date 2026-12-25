/**
 * Puts a colony on rafts whose rules know nothing of them yet, so that the picture can be built.
 *
 * Delete this file once `runColony` puts people on rafts. Only `src/app/lab.ts` reads it.
 */

import { slotsOf } from '../core/colony/honeycomb.ts';
import { DAYS_PER_YEAR, type ColonyState, type Structure } from '../core/colony/types.ts';

/** A raft that goes down: its cell, the year, and how many years later there is another one. */
export type Loss = readonly [cell: number, year: number, years?: number];

/** Years between the day on which a building falls and the one on which nothing is left of it. */
const EATEN_YEARS = 5;

export function setAfloat(state: ColonyState, losses: readonly Loss[], leastShare: number): void {
  const things = [...state.structures].sort((a, b) => a.builtDay - b.builtDay || a.id - b.id);
  interface Raft {
    structure: Structure;
    /** Who takes how many places, and from when they are free again. */
    taken: { slots: number; until: number }[];
  }
  const rafts: Raft[] = [];
  const sinks = (raft: Raft): number => raft.structure.sunkDay ?? Infinity;
  const freeCell = (day: number): number => {
    for (let cell = 0; ; cell += 1) {
      const stands = rafts.some((raft) => raft.structure.cell === cell && sinks(raft) > day);
      const waits = losses.some(
        ([lost, year, years = Infinity]) =>
          lost === cell && year * DAYS_PER_YEAR <= day && day < (year + years) * DAYS_PER_YEAR,
      );
      if (!stands && !waits) return cell;
    }
  };
  const cast = (day: number): Raft => {
    const cell = freeCell(day);
    const loss = losses.find(([lost, year]) => lost === cell && year * DAYS_PER_YEAR > day);
    const structure: Structure = {
      ...structuredClone(things[0]!),
      id: state.structures.length + rafts.length,
      kind: 'raft',
      number: rafts.length + 1,
      builtDay: day,
      status: 'working',
      raft: null,
      cell,
      sunkDay: loss ? loss[1] * DAYS_PER_YEAR : null,
      clearedDay: null,
      timeline: [],
    };
    const raft = { structure, taken: [] };
    rafts.push(raft);
    return raft;
  };
  for (let i = 0; i < 7; i += 1) cast(0);
  for (const thing of things) {
    const ruin = thing.timeline.find(({ status }) => status === 'ruined');
    thing.cell = null;
    thing.clearedDay = ruin ? ruin.day + EATEN_YEARS * DAYS_PER_YEAR : null;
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
    const day = thing.sunkDay;
    if (day === null) continue;
    thing.status = 'ruined';
    thing.timeline = [
      ...thing.timeline.filter((change) => change.day < day),
      { day, status: 'ruined', ending: 'sunk' },
    ];
  }
  state.structures.push(...rafts.map(({ structure }) => structure));
  const end = 100 * DAYS_PER_YEAR;
  for (const line of state.history)
    line.metalShare = 1 - (1 - leastShare) * Math.min(1, line.day / end) ** 0.8;
}

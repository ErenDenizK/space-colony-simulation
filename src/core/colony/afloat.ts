/**
 * What the rules know about a town on rafts: where things stand, how hard the waves work the
 * joints between the rafts, and what goes down when one is lost.
 *
 * The hull of a raft is magnesium, which the sea gives. Its joints are steel, which it does not.
 */

import { clamp, power } from '../math.ts';
import type { PlanetFacts } from '../planet/physics.ts';
import { windSea } from '../planet/waves.ts';
import { loseAir } from './air.ts';
import {
  currentHome,
  endStructure,
  eventsOf,
  listOf,
  living,
  luck,
  record,
  recordDeaths,
  standing,
  structureName,
} from './colony.ts';
import { SLOTS, freeCell, rowsOf, slotsOf } from './honeycomb.ts';
import type { ColonyContext, ColonyState, EventCause, Structure, StructureKind } from './types.ts';

/** Whether people live on rafts here. */
export function isAfloat({ facts }: ColonyContext): boolean {
  return facts.site.kind === 'sea';
}

/** From side to side, in meters (invented). Shorter waves hardly tilt one raft against the next. */
const RAFT_METERS = 48;
/** No storm at sea blows harder than this in the mean, in meters per second (invented). */
const HARDEST_WIND = 35;

/**
 * Wind in a storm of some strength, in meters per second. An ordinary one has 1 and blows almost
 * twice as hard as the mean wind.
 */
export function stormWind(mean: number, strength: number): number {
  return Math.max(mean, Math.min(HARDEST_WIND, mean * (1 + 0.8 * Math.min(1.25, strength))));
}

/** The wind now, in meters per second. */
export function windNow({ facts, state }: ColonyContext): number {
  const { windMetersPerSecond: mean } = facts.site;
  // Ice swallows the waves within a few kilometers.
  if (state.sea?.shut) return 0;
  const { storm } = state.environment;
  return storm ? stormWind(mean, storm.opticalDepth / facts.stormOpticalDepth) : mean;
}

const wavesAt = ({ gravity, site }: PlanetFacts, wind: number): ReturnType<typeof windSea> =>
  windSea({ windMetersPerSecond: wind, gravity, airDensity: site.airDensity });

/** Height of the waves in open water at some wind, in meters: the mean of the highest third. */
export function waveMeters(facts: PlanetFacts, wind: number): number {
  return wavesAt(facts, wind).significantHeightMeters;
}

/**
 * How fast the waves wear out the joints of a raft, by how many rafts lie between it and the open
 * water. About 1 in the outer row, on Earth, in a steady wind of 11 m/s.
 *
 * What works a joint is the angle between two rafts, not the height of the waves: very long waves
 * lift both alike. The angle was fitted to a sum over the spectrum of the waves, and the share
 * that passes under a raft to the next row as well (both derived for this model). Steel tires
 * with the third power of the load, and the load grows with the weight of the rafts.
 */
export function jointWork(facts: PlanetFacts, wind: number, row: number): number {
  const { significantHeightMeters: height, peakWavelengthMeters: length } = wavesAt(facts, wind);
  if (height <= 0) return 0;
  const long = length / RAFT_METERS;
  const degrees = (250 * (height / length) * long * long) / (long * long + 6);
  const passes = (0.67 * long) / (long + 1);
  return power(facts.gravity / 9.81, 3.5) * power((degrees * power(passes, row)) / 3, 3);
}

/** Row of every raft that still floats, by its id. 0 has open water on one side. */
export function raftRows(state: ColonyState): Map<number, number> {
  const rafts = standing(state, 'raft');
  const rows = rowsOf(rafts.map(({ cell }) => cell!));
  return new Map(rafts.map(({ id, cell }) => [id, rows.get(cell!)!]));
}

/** Whatever stands takes up room on its raft, and so does a wreck until nothing is left of it. */
function takesRoom({ status, clearedDay, sunkDay }: Structure): boolean {
  return status !== 'ruined' || (clearedDay === null && sunkDay === null);
}

/** Free places on every raft that floats, by its id. */
function freeSlots(state: ColonyState): Map<number, number> {
  const free = new Map(standing(state, 'raft').map(({ id }) => [id, SLOTS]));
  for (const structure of state.structures) {
    if (structure.raft === null || !takesRoom(structure)) continue;
    const left = free.get(structure.raft);
    if (left !== undefined) free.set(structure.raft, left - slotsOf(structure.kind));
  }
  return free;
}

/** Things that stand on the outer rafts: they need the wind or the sun, and nobody lives there. */
const OUTSIDE: readonly StructureKind[] = ['solar-field', 'wind-turbine', 'high-kite'];

/**
 * Halls that a town has few of and cannot do without for long. Each stands on a raft of its own
 * while there are rafts enough, so that no single raft takes several down with it.
 */
const HALLS: readonly StructureKind[] = ['workshop', 'foundry', 'clinic', 'school'];

/** Halls that take up room on every raft, by its id. */
function hallsOnRafts(state: ColonyState): Map<number, number> {
  const halls = new Map<number, number>();
  for (const structure of state.structures) {
    if (structure.raft === null || !HALLS.includes(structure.kind) || !takesRoom(structure))
      continue;
    halls.set(structure.raft, (halls.get(structure.raft) ?? 0) + 1);
  }
  return halls;
}

/** Homes go to the middle first, then the beds, then the works, and what needs wind last. */
function orderOf(kind: StructureKind): number {
  if (kind === 'house') return 0;
  if (kind === 'greenhouse') return 1;
  return OUTSIDE.includes(kind) ? 3 : 2;
}

/**
 * Finds a place on a raft for everything that has none yet. If nothing is free, it goes where
 * most room is left: a town that has just lost a raft does not leave a finished house in the
 * water.
 */
export function moor(state: ColonyState): void {
  const homeless = state.structures.filter(
    ({ kind, raft, status }) => raft === null && kind !== 'raft' && status !== 'ruined',
  );
  const rafts = [...standing(state, 'raft')];
  for (const raft of rafts) raft.cell ??= nextCell(rafts);
  if (homeless.length === 0 || rafts.length === 0) return;
  const free = freeSlots(state);
  const halls = hallsOnRafts(state);
  const rows = raftRows(state);
  homeless.sort((a, b) => orderOf(a.kind) - orderOf(b.kind) || a.id - b.id);
  for (const structure of homeless) {
    const outward = orderOf(structure.kind) === 3 ? 1 : -1;
    const slots = slotsOf(structure.kind);
    const lacking = ({ id }: Structure): number => Math.max(0, slots - free.get(id)!);
    const isHall = HALLS.includes(structure.kind);
    const crowded = ({ id }: Structure): number => (isHall ? (halls.get(id) ?? 0) : 0);
    const [best] = [...rafts].sort(
      (a, b) =>
        lacking(a) - lacking(b) ||
        crowded(a) - crowded(b) ||
        outward * (rows.get(a.id)! - rows.get(b.id)!) ||
        outward * (b.cell! - a.cell!),
    );
    structure.raft = best!.id;
    free.set(best!.id, free.get(best!.id)! - slots);
    if (isHall) halls.set(best!.id, (halls.get(best!.id) ?? 0) + 1);
  }
}

const nextCell = (rafts: readonly Structure[]): number =>
  freeCell(rafts.flatMap(({ cell }) => (cell === null ? [] : [cell])));

/** How many more of a kind find a place on the rafts, after everything that is being built. */
export function berthsFor(context: ColonyContext, kind: StructureKind): number {
  if (!isAfloat(context) || kind === 'raft') return Infinity;
  const { state } = context;
  const free = [...freeSlots(state).values()];
  const fill = (slots: number): boolean => {
    const at = free.findIndex((left) => left >= slots);
    if (at < 0) return false;
    free[at]! -= slots;
    return true;
  };
  for (const project of state.projects) if (project.kind !== 'raft') fill(slotsOf(project.kind));
  let count = 0;
  while (fill(slotsOf(kind))) count += 1;
  return count;
}

/** Rafts for everything that stands or is being built, and one more for what comes next. */
export function raftsWanted(state: ColonyState): number {
  let slots = 0;
  for (const structure of state.structures)
    if (takesRoom(structure)) slots += slotsOf(structure.kind);
  for (const { kind } of state.projects) slots += slotsOf(kind);
  return Math.ceil(slots / SLOTS) + 1;
}

/** Share of the people on a raft who drown when it goes down (invented). */
const DROWN_IN_STORM = 0.12;
const DROWN_IN_CALM = 0.02;

/** What the log says when the first gap opens. */
const GAP = 'There is a gap in the outer row. The rafts behind it now take the waves.';

/** A raft is lost with everything on it. Nothing of it ever comes up again. */
export function sinkRaft(
  context: ColonyContext,
  raft: Structure,
  causes: EventCause[],
  inStorm: boolean,
): void {
  const { state } = context;
  const rows = raftRows(state);
  const cargo = state.structures.filter(
    (structure) => structure.raft === raft.id && takesRoom(structure),
  );
  const upright = cargo.filter(({ status }) => status !== 'ruined');
  const names = upright.map(structureName);
  const what =
    names.length === 0
      ? ''
      : ` ${listOf(names)} ${names.length === 1 ? 'goes' : 'go'} down with it.`;
  const event = record(state, {
    kind: 'abandoned',
    weight: upright.length > 0 ? 2 : 1,
    text: `${structureName(raft)} ${inStorm ? 'tears loose and sinks' : 'takes on water and sinks'}.${what}`,
    causes,
    structures: [raft.id, ...cargo.map(({ id }) => id)],
  });
  const homes = new Set(upright.filter(({ kind }) => kind === 'house').map(({ id }) => id));
  const drowned = living(state).filter((person) => {
    const home = currentHome(person);
    if (home === null || !homes.has(home)) return false;
    const share = inStorm ? DROWN_IN_STORM : DROWN_IN_CALM;
    return luck(context, 'drown', person.id).chance(share);
  });
  for (const structure of [raft, ...cargo]) {
    if (structure.status !== 'ruined') {
      loseAir(context, structure, 1);
      endStructure(state, structure, 'sunk', event);
    }
    structure.sunkDay = state.clock.day;
  }
  const after = raftRows(state);
  const bared = [...after].some(([id, row]) => row === 0 && (rows.get(id) ?? 0) > 0);
  if (bared && !eventsOf(state, 'milestone').some(({ text }) => text === GAP)) {
    record(state, { kind: 'milestone', weight: 1, text: GAP, causes: [{ event }] });
  }
  if (drowned.length > 0) {
    recordDeaths(
      context,
      drowned,
      'drowning',
      [{ event }],
      `when ${structureName(raft)} goes down`,
    );
  }
}

/** Chance that a joint of a working raft breaks when a storm comes up. */
export function jointBreaks(work: number, condition: number): number {
  const worn = 1 - condition;
  return clamp(0.012 * work * (0.3 + 3 * worn * worn), 0, 0.6);
}

/** Chance that a raft with a broken joint is lost in a storm. */
export function tearsLoose(work: number): number {
  return clamp(0.3 * Math.sqrt(work), 0, 0.8);
}

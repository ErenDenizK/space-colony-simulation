/** Damage to structures, and shortages with a beginning, a cause, and an end. */

import { ROOM_BAR, loseAir } from './air.ts';
import type { PlanetFacts } from '../planet/physics.ts';
import {
  countOf,
  currentHome,
  endStructure,
  eventsOf,
  living,
  luck,
  record,
  recordDeaths,
  setStatus,
  standing,
  structureName,
} from './colony.ts';
import { blameLapse, praiseRule, ruleOf } from './rules.ts';
import type {
  ColonyContext,
  ColonyState,
  DeathCause,
  Ending,
  EventCause,
  Shortage,
  ShortageKind,
  Structure,
  StructureKind,
} from './types.ts';

function stopStructure(
  { state }: ColonyContext,
  structure: Structure,
  causes: EventCause[],
  text: string,
  weight: 0 | 1 | 2,
): number {
  const { id } = structure;
  const event = record(state, { kind: 'failure', weight, text, causes, structures: [id] });
  setStatus(state, structure, 'broken');
  structure.brokenBy = event;
  structure.repair = 0;
  return event;
}

/** How the log begins when a wall tears open. The picture shows a crack in that wall. */
export const WALL_TEARS = 'A wall tears open.';

/** Lets all the air of a structure escape at once through its wall. */
export function tearWall(
  context: ColonyContext,
  structure: Structure,
  causes: EventCause[],
): number {
  const text = `${WALL_TEARS} All the air of ${structureName(structure)} is lost.`;
  const event = stopStructure(context, structure, causes, text, 2);
  loseAir(context, structure, 1);
  if (structure.kind === 'house') breachHouse(context, structure, event);
  return event;
}

/** Stops a structure until someone repairs it. */
export function breakStructure(
  context: ColonyContext,
  structure: Structure,
  causes: EventCause[],
  text: string,
  weight: 0 | 1 | 2 = 1,
): number {
  const event = stopStructure(context, structure, causes, text, weight);
  // Most breakdowns are a pump or a door. One in four is a hole in the wall.
  if (luck(context, 'hole', structure.id).chance(0.25)) {
    // Where every door is watched, the next one is shut in time.
    loseAir(context, structure, context.state.air.strict === null ? 0.5 : 0.2);
    if (structure.kind === 'house') breachHouse(context, structure, event);
  }
  return event;
}

/** Ends the life of a structure. It stays in the landscape as a ruin. */
export function ruinStructure(
  context: ColonyContext,
  structure: Structure,
  ending: Ending,
  causes: EventCause[],
  text: string,
  kind: 'worn-out' | 'abandoned' | 'impact' = 'worn-out',
  weight: 0 | 1 | 2 = 1,
): number {
  const event = record(context.state, {
    kind,
    weight,
    text,
    causes,
    structures: [structure.id],
  });
  // What wears out can be emptied in time. What a rock or a fire hits cannot.
  loseAir(context, structure, kind === 'impact' ? 1 : 0.1);
  endStructure(context.state, structure, ending, event);
  return event;
}

/** Rules written after accidents, better doors, and drills: danger relative to a new colony. */
export function safetyFromKnowledge(state: ColonyState): number {
  return 1.2 - 0.8 * state.society.technology;
}

const FLOODED =
  'The air outside presses harder than the air in the rooms, and nobody can breathe it.';

/** What kills where heavy air pushes in through a wall: its heat, its cold, or what it is made of (limits invented). */
function floodKills({ site }: PlanetFacts): DeathCause {
  if (site.temperatureKelvin > 340) return 'heat';
  return site.temperatureKelvin < 230 ? 'cold' : 'suffocation';
}

/** Where the air outside is thin, or presses in, a cracked wall can kill the people behind it. */
function breachHouse(context: ColonyContext, house: Structure, event: number): void {
  const { state, facts } = context;
  if (facts.breathable) return;
  const danger = facts.site.pressureBar < 0.25 ? 0.1 : facts.site.pressureBar > 2 ? 0.05 : 0;
  if (danger === 0) return;
  const learned = safetyFromKnowledge(state);
  // Whoever gets through the door in time is safe behind it, if it closes.
  if (luck(context, 'door', house.id).chance(DOOR_FAILS)) {
    if (!ruleOf(state, 'second-door')) {
      loseRow(context, house, event, (learned * danger) / 0.1);
      return;
    }
    const text = `The first door of ${structureName(house)} jams, and the second one holds.`;
    praiseRule(state, 'second-door', text, { event });
  }
  const risk = danger * learned;
  const flooded = facts.site.pressureBar > ROOM_BAR;
  const caught = living(state).filter(
    (person) => currentHome(person) === house.id && luck(context, 'breach', person.id).chance(risk),
  );
  if (caught.length > 0) {
    recordDeaths(
      context,
      caught,
      flooded ? floodKills(facts) : 'decompression',
      [{ event }, ...(flooded ? [{ fact: FLOODED }] : [])],
      flooded
        ? `when the air outside pushes into ${structureName(house)}`
        : `when ${structureName(house)} loses its air`,
    );
  }
}

/** Share of broken walls where the door to the next house jams or stands open (invented). */
const DOOR_FAILS = 0.06;
/** Share of a row that dies when there is no next room to run to, in a new colony (invented). */
const ROW_DANGER = 0.5;

/**
 * The houses of a street share their air. A town of a hundred houses is about ten streets of ten,
 * so the row that one hole can empty grows with the square root of the town.
 */
function loseRow(context: ColonyContext, house: Structure, event: number, learned: number): void {
  const { state, facts } = context;
  const flooded = facts.site.pressureBar > ROOM_BAR;
  const houses = standing(state, 'house');
  const length = Math.max(2, Math.round(Math.sqrt(houses.length)));
  const start = Math.floor(houses.indexOf(house) / length) * length;
  const row = new Set(houses.slice(start, start + length).map(({ id }) => id));
  const sleepers = living(state).filter((person) => row.has(currentHome(person) ?? -1));
  if (sleepers.length === 0) return;
  const lapse = blameLapse(state, 'second-door', [{ event }]);
  const emptied = record(state, {
    kind: 'failure',
    weight: 2,
    text: `The door of ${structureName(house)} does not close. ${flooded ? 'The air outside floods the whole row' : 'The whole row loses its air'}, ${countOf(row.size, 'house')} with ${countOf(sleepers.length, 'person', 'people')} inside.`,
    causes: [...lapse, { event }, { fact: 'There is only one door between a house and its row.' }],
    structures: [house.id],
  });
  const caught = sleepers.filter((person) =>
    luck(context, 'breach', person.id).chance(ROW_DANGER * learned),
  );
  if (caught.length === 0) return;
  recordDeaths(
    context,
    caught,
    flooded ? floodKills(facts) : 'decompression',
    [{ event: emptied }],
    flooded ? 'when the air outside floods the row' : 'when the row loses its air',
  );
}

/** Points to the breakdowns that took structures of these kinds out of service. */
export function outageCauses(
  state: ColonyState,
  kinds: readonly StructureKind[],
  limit = 3,
): EventCause[] {
  const causes: EventCause[] = [];
  for (let i = state.structures.length - 1; i >= 0 && causes.length < limit; i -= 1) {
    const structure = state.structures[i];
    if (!structure || structure.status === 'working' || !kinds.includes(structure.kind)) continue;
    const recent = state.clock.day - lastChange(structure) < 1100;
    if (structure.brokenBy !== null && (structure.status === 'broken' || recent)) {
      causes.push({ event: structure.brokenBy });
    }
  }
  return causes;
}

/** Days in which a pump that stood still has emptied the tanks, even if it runs again by now (invented). */
const OUTAGE_DAYS = 1_100;
/** Days out of these from which on it counts. A pump that is mended at once empties nothing (invented). */
const LONG_OUTAGE = 60;

/** The longest outage of the last years among some kinds, whether it is over or not. */
export function longestOutage(state: ColonyState, kinds: readonly StructureKind[]): EventCause[] {
  const { day } = state.clock;
  let worst: { id: number; from: number } | null = null;
  let longest = LONG_OUTAGE;
  for (const { id, kind, timeline } of state.structures) {
    if (!kinds.includes(kind)) continue;
    for (let i = 0; i < timeline.length; i += 1) {
      if (timeline[i]!.status === 'working') continue;
      const from = timeline[i]!.day;
      const until = timeline[i + 1]?.day ?? day;
      const days = until - Math.max(from, day - OUTAGE_DAYS);
      if (days <= longest) continue;
      longest = days;
      worst = { id, from };
    }
  }
  if (!worst) return [];
  const { id, from } = worst;
  const event = state.log.findLast((one) => one.day === from && one.structures.includes(id));
  return event ? [{ event: event.id }] : [];
}

const lastChange = ({ timeline }: Structure): number => timeline.at(-1)?.day ?? 0;

/**
 * The last of some kinds that was lost, unless another one has been built since. Tanks and stores
 * can last for years after the loss that empties them. Without metal, nobody makes up for it, so
 * at sea it still counts where nothing else is wrong.
 */
export function lastLoss(state: ColonyState, kinds: readonly StructureKind[]): EventCause[] {
  if (!state.afloat) return [];
  const all = state.structures.filter(({ kind }) => kinds.includes(kind));
  const lost = all.filter(({ status, brokenBy }) => status === 'ruined' && brokenBy !== null);
  if (lost.length === 0) return [];
  const last = lost.reduce((a, b) => (lastChange(b) >= lastChange(a) ? b : a));
  const replaced = all.some(({ builtDay }) => builtDay > lastChange(last));
  return replaced ? [] : [{ event: last.brokenBy! }];
}

export interface ShortageReport {
  kind: ShortageKind;
  /** Share of the need that is not met. */
  depth: number;
  /** Depth at which the log speaks of a shortage. */
  threshold: number;
  begins: string;
  ends: string;
  causes: () => EventCause[];
  /** Used when nothing in particular can be blamed. */
  otherwise: string;
  /** What the log says when it gets much worse for a new reason. Without it, nothing is said. */
  worse?: string;
}

const CALM_STEPS_TO_END = 4;
/** A shortage that takes this much more of the need than on the day it was told is told again. */
const MUCH_WORSE = 0.2;

/**
 * A shortage can last for years, and what turns it deadly is often a later blow. Then the log
 * says so, and whatever follows points to that blow and not to the day on which it all began.
 */
function tellWorse(state: ColonyState, current: Shortage, report: ShortageReport): void {
  // The later blow is over, and the old trouble is left. It keeps the depth it was told at, so
  // that the same line is not written twice in one shortage.
  if (current.event !== current.opened && report.depth < current.first + 0.05) {
    current.event = current.opened;
  }
  if (!report.worse || report.depth < current.told + MUCH_WORSE) return;
  const causes = report.causes();
  const [reason] = causes;
  const since = state.log[current.event]!.day;
  if (!reason || !('event' in reason) || state.log[reason.event]!.day <= since) return;
  current.told = report.depth;
  current.event = record(state, {
    kind: 'shortage',
    weight: 2,
    text: report.worse,
    causes: [...causes, { event: current.event }],
    shortage: report.kind,
  });
}

/** Opens, deepens, or closes a shortage, and writes the log entry that belongs to it. */
export function updateShortage(context: ColonyContext, report: ShortageReport): void {
  const { state } = context;
  const current = state.shortages[report.kind];
  const active = report.depth > report.threshold;
  if (!current) {
    if (!active) return;
    const causes = report.causes();
    // Trouble that comes and goes is news only the first time.
    const again = eventsOf(state, 'shortage-ended').some(
      (event) => event.text === report.ends && state.clock.day - event.day < 700,
    );
    const event = record(state, {
      kind: 'shortage',
      weight: report.depth > 0.35 ? 2 : again ? 0 : 1,
      text: report.begins,
      causes: causes.length > 0 ? causes : [{ fact: report.otherwise }],
      shortage: report.kind,
    });
    state.shortages[report.kind] = {
      startedDay: state.clock.day,
      event,
      opened: event,
      depth: report.depth,
      told: report.depth,
      first: report.depth,
      calmSteps: 0,
    };
    return;
  }
  current.depth = report.depth;
  current.calmSteps = active ? 0 : current.calmSteps + 1;
  if (current.calmSteps < CALM_STEPS_TO_END) {
    tellWorse(state, current, report);
    return;
  }
  record(state, {
    kind: 'shortage-ended',
    weight: (state.log[current.opened]?.weight ?? 0) > 0 ? 1 : 0,
    text: report.ends,
    causes: [{ event: current.opened }],
    shortage: report.kind,
  });
  delete state.shortages[report.kind];
}

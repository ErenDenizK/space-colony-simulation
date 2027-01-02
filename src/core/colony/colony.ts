/** Small helpers that every system shares: stocks, events, people, structures. */

import { clamp, exp, smoothstep } from '../math.ts';
import { RandomStream, openKey, type KeyPart } from '../random.ts';
import { stakeOut } from './sites.ts';
import { FLOATING_MATERIAL_SHARE, STRUCTURE_TYPES, type StructureType } from './content.ts';
import {
  DAYS_PER_YEAR,
  RESOURCES,
  type Occupation,
  STEP_DAYS,
  type ColonyContext,
  type ColonyEvent,
  type ColonyState,
  type DeathCause,
  type Ending,
  type EventCause,
  type EventKind,
  type Experiment,
  type Person,
  type ShortageKind,
  type Site,
  type Stocks,
  type Structure,
  type StructureKind,
  type StructureStatus,
  type Intervention,
  type Undoable,
} from './types.ts';

export function emptyStocks(): Stocks {
  return {
    water: 0,
    oxygen: 0,
    food: 0,
    material: 0,
    parts: 0,
    electronics: 0,
    nitrogen: 0,
    scrap: 0,
  };
}

/**
 * Random numbers for something that holds for the whole run, such as a character.
 *
 * The planet belongs to the key. Otherwise one seed would give every planet the
 * same people and the same war at home in the same year.
 */
export function fate(
  experiment: Pick<Experiment, 'seed' | 'planet'>,
  purpose: string,
  ...rest: KeyPart[]
): RandomStream {
  return new RandomStream(experiment.seed, experiment.planet.id, purpose, ...rest);
}

/** The seed that chance follows now. It changes where a visitor asked for other luck. */
function seedNow({ experiment, state }: ColonyContext): KeyPart {
  const other = experiment.interventions.findLast(
    (item) => item.kind === 'other-luck' && item.day < state.clock.day,
  );
  return other?.kind === 'other-luck' ? `${experiment.seed}/${other.seed}` : experiment.seed;
}

/** Random numbers for one purpose, one entity, and the current step. */
export function luck(context: ColonyContext, purpose: string, ...rest: KeyPart[]): RandomStream {
  const { experiment, state } = context;
  return new RandomStream(
    seedNow(context),
    experiment.planet.id,
    purpose,
    state.clock.step,
    ...rest,
  );
}

/** Random numbers for many entities in the current step: the same as `luck` for each of them. */
export function luckOfEach(context: ColonyContext, purpose: string): (id: number) => RandomStream {
  const { planet } = context.experiment;
  const beginning = openKey(seedNow(context), planet.id, purpose, context.state.clock.step);
  return (id) => RandomStream.after(beginning, id);
}

/** Whether an intervention falls into this step. Those of the landing day belong to the first. */
export function isDue(context: ColonyContext, day: number): boolean {
  const now = context.state.clock.day;
  const due = Math.max(day, 1);
  return due > now - STEP_DAYS && due <= now;
}

/** What a visitor wants of one kind in this step, or undefined. */
export function ordered<K extends Intervention['kind']>(
  context: ColonyContext,
  kind: K,
): (Intervention & { kind: K }) | undefined {
  return context.experiment.interventions.find(
    (item): item is Intervention & { kind: K } => item.kind === kind && isDue(context, item.day),
  );
}

/** Whether somebody takes this thing out of the past in this step, for this person or structure. */
export function isUndone(context: ColonyContext, what: Undoable, id?: number): boolean {
  const { day } = context.state.clock;
  for (const item of context.experiment.interventions) {
    if (item.kind !== 'undo' || item.what !== what) continue;
    if (day < item.day || day > item.day + (item.days ?? 0)) continue;
    const spared = item.people ?? item.structures;
    if (id === undefined || !spared || spared.includes(id)) return true;
  }
  return false;
}

/** Whether chance has to bring nothing in this step, or not this one thing. */
export function isSpared(context: ColonyContext, what: Undoable): boolean {
  return ordered(context, 'spare') !== undefined || isUndone(context, what);
}

/**
 * Changes stocks for a stated reason. This is the only way to do it.
 *
 * Every kilogram is booked under its reason, so a test can compare the stocks
 * with the sum of all movements.
 */
export function move(state: ColonyState, reason: string, change: Partial<Stocks>): void {
  const flow = (state.flows[reason] ??= emptyStocks());
  for (const resource of RESOURCES) {
    const amount = change[resource];
    if (amount === undefined || amount === 0) continue;
    const next = state.stocks[resource] + amount;
    if (next < -1e-6 || Number.isNaN(next)) {
      throw new Error(
        `Not enough ${resource} for "${reason}": ${state.stocks[resource]} + ${amount}`,
      );
    }
    const booked = next < 0 ? -state.stocks[resource] : amount;
    state.stocks[resource] = Math.max(0, next);
    flow[resource] += booked;
  }
}

export interface EventDraft {
  kind: EventKind;
  weight: ColonyEvent['weight'];
  text: string;
  causes: EventCause[];
  people?: number[];
  structures?: number[];
  shortage?: ShortageKind;
  trueDay?: number;
}

/** Adds an event to the log and returns its number, for later events to point to. */
export function record(state: ColonyState, draft: EventDraft): number {
  if (draft.causes.length === 0) throw new Error(`Event without a cause: ${draft.text}`);
  const id = state.log.length;
  const causes: EventCause[] = [];
  const seen = new Set<string>();
  for (const cause of draft.causes) {
    const key = 'event' in cause ? `e${cause.event}` : cause.fact;
    if (!seen.has(key)) causes.push(cause);
    seen.add(key);
  }
  state.log.push({
    id,
    day: state.clock.day,
    kind: draft.kind,
    weight: draft.weight,
    text: draft.text,
    causes,
    people: draft.people ?? [],
    structures: draft.structures ?? [],
    ...(draft.shortage ? { shortage: draft.shortage } : {}),
    ...(draft.trueDay === undefined ? {} : { trueDay: draft.trueDay }),
  });
  return id;
}

const byKind = new WeakMap<
  readonly ColonyEvent[],
  { read: number; kinds: Map<EventKind, ColonyEvent[]> }
>();

/**
 * Events of one kind, oldest first. The log only ever grows at its end, so each entry is
 * sorted in once. A search through the whole log would take longer with every year.
 */
export function eventsOf(state: ColonyState, kind: EventKind): readonly ColonyEvent[] {
  let known = byKind.get(state.log);
  if (!known || known.read > state.log.length) {
    known = { read: 0, kinds: new Map() };
    byKind.set(state.log, known);
  }
  for (; known.read < state.log.length; known.read += 1) {
    const event = state.log[known.read]!;
    const list = known.kinds.get(event.kind);
    if (list) list.push(event);
    else known.kinds.set(event.kind, [event]);
  }
  return known.kinds.get(kind) ?? [];
}

interface Alive {
  /** How many entries of `state.people` the list covers. */
  people: number;
  list: readonly Person[];
  /** Whether someone on the list has died or left. */
  stale: boolean;
}
const aliveNow = new WeakMap<ColonyState, Alive>();

/** Everyone who lives in the colony now. The list is kept until someone comes or goes. */
export function living(state: ColonyState): readonly Person[] {
  const known = aliveNow.get(state);
  if (known && !known.stale && known.people === state.people.length) return known.list;
  // Nobody comes back, so only the last list and those who are new can still be here.
  const list = (known?.list ?? []).filter((person) => person.end === null);
  for (let i = known?.people ?? 0; i < state.people.length; i += 1) {
    const person = state.people[i]!;
    if (person.end === null) list.push(person);
  }
  aliveNow.set(state, { people: state.people.length, list, stale: false });
  return list;
}

export function ageYears(state: ColonyState, person: Person): number {
  return (state.clock.day - person.bornDay) / DAYS_PER_YEAR;
}

export function typeOf(structure: Structure): StructureType {
  return STRUCTURE_TYPES[structure.kind];
}

export function structureName({ kind, number }: Pick<Site, 'kind' | 'number'>): string {
  return `${STRUCTURE_TYPES[kind].label} ${number}`;
}

/**
 * Structures sorted by kind, while a step runs. Whoever changes a status goes through
 * `setStatus`, which drops it. Outside a step, nothing is remembered.
 */
interface StructureIndex {
  working: Map<StructureKind, readonly Structure[]>;
  standing: Map<StructureKind, readonly Structure[]>;
  upkeep: { technology: number; factor: number; parts: number; electronics: number } | null;
}
let stepping: ColonyState | null = null;
let index: StructureIndex | null = null;

/** Runs one step of a colony, in which structures change only through `setStatus`. */
export function whileStepping(state: ColonyState, step: () => void): void {
  stepping = state;
  index = null;
  try {
    step();
  } finally {
    stepping = null;
    index = null;
  }
}

/** Whether a step of this colony is under way, so that its state is neither before nor after it. */
export function isStepping(state: ColonyState): boolean {
  return state === stepping;
}

/** What is known about the structures of this step, or null outside a step. */
export function structureIndex(state: ColonyState): StructureIndex | null {
  if (state !== stepping) return null;
  if (index) return index;
  const working = new Map<StructureKind, Structure[]>();
  const upright = new Map<StructureKind, Structure[]>();
  const add = (map: Map<StructureKind, Structure[]>, structure: Structure): void => {
    const list = map.get(structure.kind);
    if (list) list.push(structure);
    else map.set(structure.kind, [structure]);
  };
  for (const structure of state.structures) {
    if (structure.status === 'ruined') continue;
    add(upright, structure);
    if (structure.status === 'working') add(working, structure);
  }
  index = { working, standing: upright, upkeep: null };
  return index;
}

const NONE: readonly Structure[] = [];

export function structuresOf(
  state: ColonyState,
  kind: StructureKind,
  status: StructureStatus = 'working',
): readonly Structure[] {
  const known = status === 'working' ? structureIndex(state) : null;
  if (known) return known.working.get(kind) ?? NONE;
  return state.structures.filter(
    (structure) => structure.kind === kind && structure.status === status,
  );
}

/** Structures that work or can still be repaired. */
export function standing(state: ColonyState, kind: StructureKind): readonly Structure[] {
  const known = structureIndex(state);
  if (known) return known.standing.get(kind) ?? NONE;
  return state.structures.filter(
    (structure) => structure.kind === kind && structure.status !== 'ruined',
  );
}

/** Warmth outside the walls today, in kelvin. */
export function outsideKelvin(context: ColonyContext): number {
  const { environment } = context.state;
  return Math.max(
    20,
    context.facts.site.temperatureKelvin + environment.temperatureDrift + environment.seasonKelvin,
  );
}

export function materialFor(context: ColonyContext, kind: StructureKind): number {
  // Whatever has to float is built light, all but the rafts that carry it.
  const light = context.facts.site.kind !== 'ground' && kind !== 'raft';
  const share = light ? FLOATING_MATERIAL_SHARE : 1;
  return STRUCTURE_TYPES[kind].material * share;
}

/**
 * Electronics for a structure, in kilograms.
 *
 * A colony that knows its machines builds them with simple controls of its own:
 * relays, floats, and people who watch. Only the rest needs real chips.
 */
export function electronicsFor(state: ColonyState, kind: StructureKind): number {
  const simple = 0.75 * smoothstep(0.32, 0.75, state.society.technology);
  return STRUCTURE_TYPES[kind].electronics * (1 - simple);
}

export function setStatus(state: ColonyState, structure: Structure, status: StructureStatus): void {
  structure.status = status;
  index = null;
  structure.timeline.push({ day: state.clock.day, status });
}

/** Ends the life of a structure. What is left of it stays where it stood. */
export function endStructure(
  state: ColonyState,
  structure: Structure,
  ending: Ending,
  /** The log entry that tells of it. */
  event: number,
): void {
  setStatus(state, structure, 'ruined');
  structure.timeline.at(-1)!.ending = ending;
  structure.condition = 0;
  structure.repair = 0;
  structure.brokenBy = event;
}

/**
 * Puts up a structure. Without a site, it stands there at once, with nobody who built it: robots
 * set it up before anyone came.
 */
export function addStructure(
  context: ColonyContext,
  kind: StructureKind,
  site: Site = stakeOut(context.state, kind),
  doneDay = context.state.clock.day,
): Structure {
  const { state } = context;
  const structure: Structure = {
    id: state.counters.structure,
    kind,
    plot: site.plot,
    number: site.number,
    decision: site.decision,
    begunDay: site.begunDay,
    builtDay: state.clock.day,
    doneDay,
    lead: site.lead,
    crew: site.crew,
    spells: site.spells,
    growth: site.growth,
    status: 'working',
    condition: 1,
    durability: clamp(
      exp(fate(context.experiment, 'make', state.counters.structure).normal(0, 0.28)),
      0.5,
      1.9,
    ),
    electronics: electronicsFor(state, kind),
    brokenBy: null,
    repair: 0,
    improvised: false,
    clearedDay: null,
    raft: null,
    cell: null,
    sunkDay: null,
    timeline: [{ day: state.clock.day, status: 'working' }],
  };
  state.counters.structure += 1;
  state.structures.push(structure);
  index = null;
  return structure;
}

/** Gives somebody a trade from today on. */
export function takeUpTrade(state: ColonyState, person: Person, occupation: Occupation): void {
  person.occupation = occupation;
  person.trades.push({ day: state.clock.day, occupation });
}

/** The trade that somebody had on a day, or null if they had none yet. */
export function tradeOn({ trades }: Person, day: number): Occupation | null {
  return trades.findLast((trade) => trade.day <= day)?.occupation ?? null;
}

/** Below this health, somebody is sick and needs a medic. */
export const SICK_HEALTH = 0.6;

/**
 * Everybody who is in bed on a day. The record names the seriously ill only until their illness is
 * over, and the health of a person only for the last computed day. So for days long before that, it
 * tells of nobody.
 */
export function inBedOn({ people, ship, log, clock }: ColonyState, day: number): Set<number> {
  const inBed = new Set<number>();
  for (const { person, event, until } of ship?.sick ?? [])
    if (log[event]!.day <= day && day < until) inBed.add(person);
  if (day >= clock.day)
    for (const { id, end, health } of people) if (!end && health < SICK_HEALTH) inBed.add(id);
  return inBed;
}

export function currentHome(person: Person): number | null {
  return person.homes.at(-1)?.house ?? null;
}

export function shortageCause(state: ColonyState, kind: ShortageKind): EventCause[] {
  const shortage = state.shortages[kind];
  return shortage ? [{ event: shortage.event }] : [];
}

/** Points to the latest events of some kinds, newest first. */
export function recentEvents(
  state: ColonyState,
  kinds: readonly EventKind[],
  withinDays: number,
  limit = 2,
): EventCause[] {
  const causes: EventCause[] = [];
  for (let i = state.log.length - 1; i >= 0 && causes.length < limit; i -= 1) {
    const event = state.log[i];
    if (!event || state.clock.day - event.day > withinDays) break;
    if (kinds.includes(event.kind) && event.weight > 0) causes.push({ event: event.id });
  }
  return causes;
}

/** Removes a person from the colony. Everyone who dies has an event that says why. */
export function endLife(
  context: ColonyContext,
  person: Person,
  kind: 'died' | 'left',
  cause: DeathCause | null,
  event: number,
): void {
  person.end = { day: context.state.clock.day, kind, cause, event };
  const known = aliveNow.get(context.state);
  if (known) known.stale = true;
  if (kind === 'died') context.state.society.recentLoss += 1;
  if (person.partner !== null) {
    const partner = context.state.people[person.partner];
    if (!partner) return;
    partner.partner = null;
    for (const one of [person, partner]) {
      const bond = one.partners.at(-1);
      if (!bond || bond.until !== null) continue;
      bond.until = context.state.clock.day;
      bond.end = kind;
    }
  }
}

/** An age between two commas. Nobody says of a baby that it was zero. */
export function spokenAge(years: number): string {
  return years < 1 ? 'not yet a year old' : String(Math.floor(years));
}

/**
 * Records the death of one or more people from the same cause, and returns its number in the log,
 * or -1 if it is undone for all of them.
 */
export function recordDeaths(
  context: ColonyContext,
  dying: readonly Person[],
  cause: DeathCause,
  causes: EventCause[],
  detail: string,
): number {
  const { state } = context;
  const people = dying.filter(({ id }) => !isUndone(context, 'death', id));
  if (dying.length > 0 && people.length === 0) return -1;
  const first = people[0];
  if (!first) throw new Error('Nobody died.');
  const text =
    people.length === 1
      ? `${first.name}, ${spokenAge(ageYears(state, first))}, dies ${detail}.`
      : `${people.length} people die ${detail}.`;
  const share = people.length / Math.max(1, living(state).length);
  const event = record(state, {
    kind: 'death',
    // In a small place, everyone knew them. In a town, only their street stops for a day.
    weight:
      share > 0.1 && people.length > 1
        ? 3
        : people.length > 1
          ? 2
          : share > 0.01 || !['old age', 'illness', 'cancer'].includes(cause)
            ? 1
            : 0,
    text,
    causes,
    people: people.map((person) => person.id),
  });
  for (const person of people) endLife(context, person, 'died', cause, event);
  return event;
}

/** Formats a number of days as months or years, for the log. */
export function spokenDays(days: number): string {
  if (days < 50) return countOf(Math.max(1, Math.round(days)), 'day');
  if (days < 700) return `${Math.round(days / 30.4)} months`;
  return `${Math.round(days / DAYS_PER_YEAR)} years`;
}

export function countOf(amount: number, singular: string, plural = `${singular}s`): string {
  return `${amount} ${amount === 1 ? singular : plural}`;
}

/** Several of one kind of structure, for the middle of a sentence. */
export function pluralOf(label: string): string {
  const word = label.toLowerCase();
  if (word.endsWith('s')) return word;
  return word.endsWith('y') ? `${word.slice(0, -1)}ies` : `${word}s`;
}

/** Joins names the way people say them: "a, b, and c". */
export function listOf(names: readonly string[]): string {
  if (names.length < 3) return names.join(' and ');
  return `${names.slice(0, -1).join(', ')}, and ${names.at(-1)}`;
}

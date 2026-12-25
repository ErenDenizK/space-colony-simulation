/** Explains a finished run: how it ended, what led there, and what the numbers say. */

import { ageYears, countOf, living, spokenDays, structuresOf } from './colony.ts';
import {
  DAYS_PER_YEAR,
  type ColonyContext,
  type ColonyEvent,
  type ColonyState,
  type DeathCause,
  type Person,
  type ShortageKind,
  type StructureKind,
} from './types.ts';

/** How a sentence about several deaths ends. */
export const HOW_THEY_DIE: Record<DeathCause, string> = {
  'old age': 'of old age',
  illness: 'after an illness',
  cancer: 'of cancer',
  accident: 'in accidents at work',
  hunger: 'of hunger',
  thirst: 'of thirst',
  suffocation: 'when the air runs out',
  cold: 'of cold',
  heat: 'of heat',
  decompression: 'behind walls that lose their air',
  radiation: 'of radiation sickness',
  impact: 'under a falling rock',
  'the fall of the platform': 'when the platform falls',
};

export interface CauseStep {
  day: number;
  text: string;
  /** Null for a plain fact, which ends the chain. */
  event: number | null;
}

export interface Crisis {
  day: number;
  /** The first event of the crisis. */
  event: number;
  text: string;
  /** The first cause behind it. */
  root: string;
}

export type Trend = 'growing' | 'steady' | 'shrinking';

export interface Report {
  outcome: 'alive' | 'died-out' | 'abandoned';
  years: number;
  /** One sentence that says how it ended. */
  headline: string;
  /** Where the end began, or an empty text while the colony lives. */
  root: string;
  /** What had weakened the colony before the end began. May be empty. */
  weakness: string;
  /** From the end back to its root. */
  chain: CauseStep[];
  /** What the last three years cost, the worst first. Empty while the colony lives. */
  lastLosses: { cause: DeathCause; count: number }[];
  turningPoints: ColonyEvent[];
  peakPopulation: number;
  peakYear: number;
  finalPopulation: number;
  trend: Trend;
  bornHere: number;
  arrived: number;
  left: number;
  deaths: Partial<Record<DeathCause, number>>;
  structures: Partial<Record<StructureKind, number>>;
  /** The worst times, the earliest first, with where each of them began. */
  crises: Crisis[];
  /** For a living colony: what threatens it next. */
  dangers: string[];
}

function causeEvents(state: ColonyState, event: ColonyEvent): ColonyEvent[] {
  const events: ColonyEvent[] = [];
  for (const cause of event.causes) {
    if (!('event' in cause)) continue;
    const found = state.log[cause.event];
    if (found) events.push(found);
  }
  return events;
}

/**
 * Walks from an event back to its root.
 *
 * Systems list their causes with the most important first, so the walk stops
 * where a fact comes first, and otherwise follows the first event it finds.
 */
export function traceCauses(state: ColonyState, start: number): CauseStep[] {
  const steps: CauseStep[] = [];
  const visited = new Set<number>();
  let current = state.log[start];
  while (current && !visited.has(current.id)) {
    const previous = steps.at(-1);
    const event: ColonyEvent = current;
    // Skip steps that would only repeat the last one, such as one more death by the same cause.
    const sameKind =
      previous?.event !== undefined &&
      previous.event !== null &&
      state.log[previous.event]?.kind === event.kind &&
      event.kind === 'death';
    const { first, text } = blowOf(state, event);
    visited.add(event.id).add(first.id);
    if (!sameKind) steps.push({ day: first.day, text, event: first.id });
    const root = first.causes[0];
    const next =
      root && 'fact' in root
        ? undefined
        : causeEvents(state, first).find((candidate) => !visited.has(candidate.id));
    if (!next) {
      const fact = first.causes.find((cause) => 'fact' in cause);
      if (fact && 'fact' in fact) steps.push({ day: first.day, text: fact.fact, event: null });
    }
    current = next;
  }
  return steps;
}

/**
 * Leads the trail on where it stops too late.
 *
 * The last people of a dying colony often fall to some small thing. If most of the
 * others were dead by then, what killed those is the better answer.
 */
function traceEnding(state: ColonyState, end: number): CauseStep[] {
  let chain = traceCauses(state, end);
  for (let round = 0; round < 3; round += 1) {
    const at = chain.findLastIndex((step) => step.event !== null);
    const root = chain[at];
    if (!root) return chain;
    const before = state.history.filter((sample) => sample.day <= root.day);
    const peak = Math.max(0, ...before.map((sample) => sample.population));
    const left = before.at(-1)?.population ?? 0;
    if (left > peak * 0.5) return chain;
    const known = new Set(chain.map((step) => step.event));
    const worst = listCrises(state)
      .filter(({ first, count }) => first.day < root.day && !known.has(first.id) && count >= 4)
      .reduce<ReturnType<typeof listCrises>[number] | null>(
        (best, crisis) => (best && best.count >= crisis.count ? best : crisis),
        null,
      );
    // A slow decline has no worst day.
    if (!worst || worst.count < (peak - left) * 0.3) return chain;
    const [, ...behind] = traceCauses(state, worst.first.id);
    chain = [
      ...chain.slice(0, at + 1),
      { day: root.day, text: `By then, only ${left} of ${peak} people were left.`, event: null },
      {
        day: worst.first.day,
        text: `${worst.count} people die ${HOW_THEY_DIE[worst.cause]}.`,
        event: worst.first.id,
      },
      ...behind,
    ];
  }
  return chain;
}

function findTrend(state: ColonyState): Trend {
  const last = state.history.at(-1);
  if (!last) return 'steady';
  const before = state.history.findLast((sample) => sample.day <= last.day - 12 * DAYS_PER_YEAR);
  if (!before || before.population === 0) return 'steady';
  const change = last.population / before.population - 1;
  return change > 0.08 ? 'growing' : change < -0.08 ? 'shrinking' : 'steady';
}

/** Lists what a careful council would worry about, worst first. */
function findDangers(context: ColonyContext): string[] {
  const { state } = context;
  const dangers: string[] = [];
  const people = living(state);
  if (people.length === 0) return dangers;
  const works = state.structures.filter(
    (structure) => structure.kind === 'electronics-works' && structure.status === 'working',
  ).length;
  const sample = state.history.at(-1);
  if (works === 0 && state.supply.nextShipDay === null) {
    dangers.push('Nobody can make electronics here, and no ship will bring any.');
  } else if (works === 0) {
    dangers.push('Every spare lamp and pump still comes by ship.');
  }
  if (sample && sample.powerGeneration < sample.powerDemand * 1.1) {
    dangers.push('There is hardly any power in reserve.');
  }
  const reactors = structuresOf(state, 'reactor').length;
  if (reactors > 0 && state.supply.nextShipDay === null && state.supply.reactorKits === 0) {
    dangers.push(
      `No ship will bring new fuel, and ${reactors === 1 ? 'the last reactor burns' : `${reactors} reactors burn`} what is left.`,
    );
  }
  for (const [kind, name] of [
    ['oxygen-plant', 'oxygen plant'],
    ['water-plant', 'water plant'],
  ] as const) {
    if (people.length > 30 && structuresOf(state, kind).length === 1)
      dangers.push(`Only one ${name} still runs.`);
  }
  const peak = state.history.reduce((best, s) => (s.population > best.population ? s : best));
  if (people.length < peak.population * 0.75) {
    dangers.push(
      `${countOf(peak.population - people.length, 'person', 'people')} fewer live here than in year ${Math.round(peak.day / DAYS_PER_YEAR)}.`,
    );
  }
  if (sample && sample.foodDays < 120) {
    dangers.push(`The food stores would last only ${spokenDays(sample.foodDays)}.`);
  }
  const old = people.filter((person) => ageYears(state, person) > 60).length;
  if (old > people.length * 0.35) dangers.push('A third of the people are older than sixty.');
  if (people.length < 40) dangers.push('So few people live here that one accident can end it.');
  if (state.society.caution < 0.2) {
    dangers.push('Nobody remembers the last disaster, and the reserves show it.');
  }
  if (state.society.morale < 0.45) dangers.push('People are losing heart.');
  if (dangers.length === 0) {
    dangers.push(
      state.supply.nextShipDay !== null
        ? 'Nothing urgent. The colony could live without ships.'
        : 'Nothing urgent. The colony keeps itself alive without any ship.',
    );
  }
  return dangers;
}

function lastLosses(state: ColonyState, years: number): Report['lastLosses'] {
  const counts = new Map<DeathCause, number>();
  for (const { end } of state.people) {
    if (!end?.cause || end.day < state.clock.day - years * DAYS_PER_YEAR) continue;
    counts.set(end.cause, (counts.get(end.cause) ?? 0) + 1);
  }
  return [...counts].map(([cause, count]) => ({ cause, count })).sort((a, b) => b.count - a.count);
}

/**
 * Deaths from one cause, with less than a year between them, are one blow. Returns the
 * first of them and how many people it took up to the given event.
 */
function blowOf(state: ColonyState, event: ColonyEvent): { first: ColonyEvent; text: string } {
  const causeOf = (id: number | undefined): DeathCause | null =>
    state.people[id ?? -1]?.end?.cause ?? null;
  const cause = event.kind === 'death' ? causeOf(event.people[0]) : null;
  if (!cause || cause === 'old age') return { first: event, text: event.text };
  let first = event;
  let count = event.people.length;
  for (let id = event.id - 1; id >= 0; id -= 1) {
    const other = state.log[id]!;
    if (first.day - other.day > DAYS_PER_YEAR) break;
    if (other.kind !== 'death' || causeOf(other.people[0]) !== cause) continue;
    first = other;
    count += other.people.length;
  }
  const text = first === event ? event.text : `${count} people die ${HOW_THEY_DIE[cause]}.`;
  return { first, text };
}

const SHORTAGE_WORDS: Record<ShortageKind, string> = {
  power: 'power',
  oxygen: 'air',
  water: 'water',
  food: 'food',
  warmth: 'warmth',
  housing: 'homes',
  parts: 'spare parts',
  electronics: 'electronics',
  lift: 'lift',
};

const LONE_SOURCES: Partial<Record<StructureKind, string>> = {
  'solar-field': 'All its power came from the sun, and nothing could take over.',
  'wind-turbine': 'All its power came from the wind, and nothing could take over.',
  'heat-well': 'All its power came from the heat below, and nothing could take over.',
  reactor: 'All its power came from reactors, and nothing could take over.',
};

/** Says what had already gone wrong, or had never been right, when the end began. */
function describeWeakness(state: ColonyState, chain: readonly CauseStep[]): string {
  const root = chain.findLast((step) => step.event !== null);
  if (!root) return '';
  const words: string[] = [];
  const steps = chain.flatMap((step) => (step.event === null ? [] : [state.log[step.event]!]));
  const open = new Set<ShortageKind>();
  for (const event of state.log) {
    if (event.day > root.day || event.id === root.event) break;
    if (!event.shortage) continue;
    if (event.kind === 'shortage') open.add(event.shortage);
    else open.delete(event.shortage);
  }
  if (open.size > 0) {
    const missing = [...open].map((kind) => SHORTAGE_WORDS[kind]);
    const list =
      missing.length < 2
        ? missing.join('')
        : `${missing.slice(0, -1).join(', ')}${missing.length > 2 ? ',' : ''} and ${missing.at(-1)}`;
    words.push(`By then, the colony was already short of ${list}.`);
  }
  const before = state.history.filter((sample) => sample.day <= root.day);
  const peak = Math.max(0, ...before.map((sample) => sample.population));
  const left = before.at(-1)?.population ?? 0;
  if (left < peak * 0.6) words.push(`Of ${peak} people, only ${left} were left.`);
  if (steps.some((event) => event.shortage === 'power')) {
    const sources = new Set(
      state.structures
        .filter(
          (structure) =>
            LONE_SOURCES[structure.kind] !== undefined &&
            structure.builtDay <= root.day &&
            !structure.timeline.some(
              (change) => change.status === 'ruined' && change.day <= root.day,
            ),
        )
        .map((structure) => structure.kind),
    );
    const [only] = sources;
    if (sources.size === 1 && only) words.push(LONE_SOURCES[only]!);
  }
  return words.join(' ');
}

interface Blow {
  first: ColonyEvent;
  last: number;
  cause: DeathCause;
  count: number;
}

/** Every time in which people died of the same thing, with less than a year between them. */
function listCrises(state: ColonyState): Blow[] {
  const found: Blow[] = [];
  for (const event of state.log) {
    if (event.kind !== 'death') continue;
    const cause = state.people[event.people[0] ?? -1]?.end?.cause;
    if (!cause || cause === 'old age' || cause === 'cancer') continue;
    const known = found.findLast(
      (crisis) => crisis.cause === cause && event.day - crisis.last < DAYS_PER_YEAR,
    );
    if (known) {
      known.count += event.people.length;
      known.last = event.day;
    } else found.push({ first: event, last: event.day, cause, count: event.people.length });
  }
  return found;
}

/** Finds up to three times in which many people died of the same thing. */
function findCrises(state: ColonyState): Crisis[] {
  const populationAt = (day: number): number =>
    state.history.findLast((sample) => sample.day <= day)?.population ??
    state.history[0]?.population ??
    1;
  return listCrises(state)
    .map((crisis) => ({ ...crisis, share: crisis.count / populationAt(crisis.first.day) }))
    .filter(({ share, count }) => count >= 4 && share > 0.06)
    .sort((a, b) => b.share - a.share)
    .slice(0, 3)
    .sort((a, b) => a.first.id - b.first.id)
    .map(({ first, cause, count }) => {
      const chain = traceCauses(state, first.id).slice(1);
      const step = chain.findLast(({ event }) => event !== null) ?? chain.at(-1);
      return {
        day: first.day,
        event: first.id,
        text: `${count} people die ${HOW_THEY_DIE[cause]}.`,
        root: step?.text ?? '',
      };
    });
}

/** Tells where the chain of causes begins: the first event, and the fact behind it. */
function describeRoot(chain: readonly CauseStep[]): string {
  const fact = chain.at(-1);
  const event = chain.findLast((step) => step.event !== null);
  if (!fact || !event) return '';
  const year = Math.floor(event.day / DAYS_PER_YEAR);
  return `The trail leads back to year ${year}. ${event.text}${fact === event ? '' : ` ${fact.text}`}`;
}

function headline(context: ColonyContext): string {
  const { state, experiment } = context;
  const name = experiment.colony.name;
  const outcome = state.outcome;
  const years = (outcome?.day ?? state.clock.day) / DAYS_PER_YEAR;
  if (!outcome || outcome.kind === 'alive') {
    return `${name} is alive after ${Math.round(years)} years, with ${living(state).length} people.`;
  }
  const verb = outcome.kind === 'abandoned' ? 'was abandoned' : 'died out';
  const when = years < 1 ? 'in its first year' : `in year ${Math.floor(years)}`;
  return `${name} ${verb} ${when}.`;
}

export function writeReport(context: ColonyContext): Report {
  const { state } = context;
  const people = state.people;
  const peak = state.history.reduce(
    (best, sample) => (sample.population > best.population ? sample : best),
    { day: 0, population: context.experiment.colony.crew },
  );
  const deaths: Partial<Record<DeathCause, number>> = {};
  for (const person of people) {
    const cause = person.end?.kind === 'died' ? person.end.cause : null;
    if (cause) deaths[cause] = (deaths[cause] ?? 0) + 1;
  }
  const structures: Partial<Record<StructureKind, number>> = {};
  for (const structure of state.structures) {
    if (structure.status === 'ruined') continue;
    structures[structure.kind] = (structures[structure.kind] ?? 0) + 1;
  }
  const end = state.outcome?.event ?? state.log.length - 1;
  const ended = state.outcome !== null && state.outcome.kind !== 'alive';
  const chain = ended ? traceEnding(state, end) : traceCauses(state, end);
  const count = (test: (person: Person) => boolean): number => people.filter(test).length;
  return {
    outcome: state.outcome?.kind ?? 'alive',
    years: (state.outcome?.day ?? state.clock.day) / DAYS_PER_YEAR,
    headline: headline(context),
    root: ended ? describeRoot(chain) : '',
    weakness: ended ? describeWeakness(state, chain) : '',
    chain,
    lastLosses: state.outcome ? lastLosses(state, 3) : [],
    turningPoints: state.log.filter((event) => event.weight >= 2),
    peakPopulation: peak.population,
    peakYear: peak.day / DAYS_PER_YEAR,
    finalPopulation: living(state).length,
    trend: findTrend(state),
    bornHere: count((person) => person.bornHere),
    arrived: count((person) => !person.bornHere),
    left: count((person) => person.end?.kind === 'left'),
    deaths,
    structures,
    crises: findCrises(state),
    dangers: findDangers(context),
  };
}

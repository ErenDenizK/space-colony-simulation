/** Explains a finished run: how it ended, what led there, and what the numbers say. */

import { ageYears, living, spokenDays } from './colony.ts';
import {
  DAYS_PER_YEAR,
  type ColonyContext,
  type ColonyEvent,
  type ColonyState,
  type DeathCause,
  type Person,
  type StructureKind,
} from './types.ts';

export interface CauseStep {
  day: number;
  text: string;
  /** Null for a plain fact, which ends the chain. */
  event: number | null;
}

export type Trend = 'growing' | 'steady' | 'shrinking';

export interface Report {
  outcome: 'alive' | 'died-out' | 'abandoned';
  years: number;
  /** One sentence that says how it ended. */
  headline: string;
  /** Where the end began, or an empty text while the colony lives. */
  root: string;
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
export function traceCauses(state: ColonyState, start: number, limit = 9): CauseStep[] {
  const steps: CauseStep[] = [];
  const visited = new Set<number>();
  let current = state.log[start];
  while (current && !visited.has(current.id) && steps.length < limit) {
    visited.add(current.id);
    const previous = steps.at(-1);
    const event: ColonyEvent = current;
    // Skip steps that would only repeat the last one, such as one more death by the same cause.
    const sameKind =
      previous?.event !== undefined &&
      previous.event !== null &&
      state.log[previous.event]?.kind === event.kind &&
      event.kind === 'death';
    if (!sameKind) steps.push({ day: event.day, text: event.text, event: event.id });
    const root = event.causes[0];
    const next =
      root && 'fact' in root
        ? undefined
        : causeEvents(state, event).find((candidate) => !visited.has(candidate.id));
    if (!next) {
      const fact = event.causes.find((cause) => 'fact' in cause);
      if (fact && 'fact' in fact) steps.push({ day: event.day, text: fact.fact, event: null });
    }
    current = next;
  }
  return steps;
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
  const { state, experiment } = context;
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
      experiment.planet.parameters.supplyIntervalYears > 0
        ? 'Nothing urgent. The colony could live without ships.'
        : 'Nothing urgent. The colony keeps itself alive.',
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
  const chain = traceCauses(state, end);
  const count = (test: (person: Person) => boolean): number => people.filter(test).length;
  return {
    outcome: state.outcome?.kind ?? 'alive',
    years: (state.outcome?.day ?? state.clock.day) / DAYS_PER_YEAR,
    headline: headline(context),
    root: state.outcome && state.outcome.kind !== 'alive' ? describeRoot(chain) : '',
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
    dangers: findDangers(context),
  };
}

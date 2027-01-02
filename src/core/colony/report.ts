/** Explains a finished run: how it ended, what led there, and what the numbers say. */

import { oxygenShare, yearsOfNitrogen } from './air.ts';
import {
  ageYears,
  countOf,
  eventsOf,
  listOf,
  living,
  pluralOf,
  spokenDays,
  structuresOf,
} from './colony.ts';
import { STRUCTURE_TYPES } from './content.ts';
import { EVENT_TYPES, firstLike } from './events.ts';
import { RULE_KINDS, describeLapse, lapsedRule } from './rules.ts';
import { cameBackWorse } from './systems/farm.ts';
import { generatorOutput } from './systems/power.ts';
import { stonesOf } from './stones.ts';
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
  illness: 'of illness',
  cancer: 'of cancer',
  accident: 'in accidents at work',
  hunger: 'of hunger',
  thirst: 'of thirst',
  suffocation: 'for want of air',
  cold: 'of cold',
  heat: 'of heat',
  decompression: 'behind walls that lose their air',
  radiation: 'of radiation sickness',
  impact: 'under a falling rock',
  fire: 'in fires',
  drowning: 'when their raft goes down',
  'the fall of the platform': 'when the platform falls',
};

export interface CauseStep {
  day: number;
  text: string;
  /** Null for a plain fact, which ends the chain. */
  event: number | null;
  /** Set for a fact that held from the first day. */
  always?: true;
}

export interface Crisis {
  day: number;
  /** The first event of the crisis. */
  event: number;
  text: string;
  /** The first cause behind it. */
  root: string;
}

/** A time in which many people died of the same thing, or went home. */
export interface Loss {
  day: number;
  cause: DeathCause | 'left';
  count: number;
}

export type Trend = 'growing' | 'steady' | 'shrinking';

export interface Report {
  outcome: 'alive' | 'died-out' | 'abandoned';
  years: number;
  name: string;
  /** One sentence that says how it ended. */
  headline: string;
  /** Where the trail of the end begins, or an empty text while the colony lives. */
  root: string;
  /**
   * What the trail of the end tells, in a few sentences: what had weakened the colony, and what
   * came then. It says what came before what. Only `inquiry.ts` finds out what decided anything.
   */
  why: string;
  /** One person whose life stands for the colony, in a sentence. Empty if nobody fits. */
  witness: string;
  /** The greatest losses of people, the earliest first. */
  losses: Loss[];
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
  /** Dead for whom nobody was left to set a stone. Nobody sets any where there is no ground. */
  withoutStone: number;
  /** People who went home by ship. */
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

/** All that went the same way as one machine in the year up to it, and the day of the first. */
export function waveUpTo(
  state: ColonyState,
  event: ColonyEvent,
): { structures: number[]; since: number } {
  const kind = state.structures[event.structures[0] ?? -1]?.kind;
  const same = new Set(event.structures);
  let since = event.day;
  for (let id = event.id - 1; id >= 0; id -= 1) {
    const other = state.log[id]!;
    if (event.day - other.day > DAYS_PER_YEAR) break;
    if (other.kind !== event.kind) continue;
    for (const one of other.structures)
      if (state.structures[one]?.kind === kind) {
        same.add(one);
        since = other.day;
      }
  }
  return { structures: [...same], since };
}

/** From this many machines on, a year of them is told as one thing. */
export const WAVE = 4;

/**
 * One broken machine starves no town. Where many of a kind went within a year, tells of all of
 * them, and otherwise repeats the event.
 */
export function waveOf(state: ColonyState, event: ColonyEvent): string {
  const verb = EVENT_TYPES[event.kind].machines;
  const kind = state.structures[event.structures[0] ?? -1]?.kind;
  // Whoever gives up a whole street has said so.
  if (!verb || !kind || event.structures.length > 1) return event.text;
  const { structures } = waveUpTo(state, event);
  if (structures.length < WAVE) return event.text;
  return `Within a year, ${structures.length} ${pluralOf(STRUCTURE_TYPES[kind].label)} ${verb}.`;
}

/** One death among many people is a sorrow, but not the reason why a store runs empty. */
function isSmallLoss(state: ColonyState, event: ColonyEvent): boolean {
  if (event.kind !== 'death') return false;
  const before = state.history.findLast((sample) => sample.day < event.day);
  return event.people.length < (before?.population ?? 0) * 0.04;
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
  /** Spares that run out again within a year or two never lasted. The first time has the reason. */
  const firstTime = (event: ColonyEvent): ColonyEvent => {
    const { kind, shortage } = event;
    if (kind !== 'shortage' || (shortage !== 'parts' && shortage !== 'electronics')) return event;
    const first = wornSince(state, event.day, shortage, AGAIN)?.first;
    return first && !visited.has(first.id) ? first : event;
  };
  while (current && !visited.has(current.id)) {
    const previous = steps.at(-1);
    const event: ColonyEvent = firstTime(current);
    if (event !== current) visited.add(current.id);
    // Skip steps that would only repeat the last one, such as one more death by the same cause.
    const sameKind =
      previous?.event !== undefined &&
      previous.event !== null &&
      state.log[previous.event]?.kind === event.kind &&
      event.kind === 'death';
    const blow = blowOf(state, event, previous?.day ?? Infinity);
    // A blow that has been told already says nothing new, so the trail goes on from the event.
    const told = visited.has(blow.worst.id);
    const worst = told ? event : blow.worst;
    visited.add(event.id).add(worst.id);
    if (!sameKind && !told) steps.push({ day: worst.day, text: blow.text, event: worst.id });
    const root = worst.causes[0];
    // Why the world does this is told with the first blow of its kind, and later ones only count.
    const { fromTheWorld } = EVENT_TYPES[worst.kind];
    const { causes } = fromTheWorld ? firstLike(state, worst) : worst;
    const fact = causes.find((cause) => 'fact' in cause);
    const events = causeEvents(state, worst).filter(
      // A ship makes it possible to leave. It is never the reason.
      (candidate) => !visited.has(candidate.id) && candidate.kind !== 'ship-arrived',
    );
    const next =
      root && 'fact' in root
        ? undefined
        : (events.find((candidate) => !isSmallLoss(state, candidate)) ??
          (fact ? undefined : events[0]));
    if (!next && fact && 'fact' in fact) {
      steps.push({
        day: worst.day,
        text: fact.fact,
        event: null,
        ...(fact.always ? { always: true } : {}),
      });
    }
    current = next;
  }
  // A disease that keeps coming back is told once at each end.
  const comesBack = (step?: CauseStep): boolean =>
    step?.event != null && state.log[step.event]?.kind === 'blight';
  return tellSpiralOnce(
    steps.filter(
      (step, i) =>
        // The same line twice says nothing the second time, however it got there.
        step.text !== steps[i - 1]?.text &&
        !(comesBack(steps[i - 1]) && comesBack(step) && comesBack(steps[i + 1])),
    ),
  );
}

/**
 * Two troubles that feed each other, such as worn workshops and missing parts, go around many
 * times. The trail tells the last round and the first one.
 */
function tellSpiralOnce(steps: CauseStep[]): CauseStep[] {
  for (const { text } of steps) {
    const rounds = steps.flatMap((step, i) => (step.text === text ? [i] : []));
    if (rounds.length < 3) continue;
    // What was said about the length of a round in between belongs to that round.
    const from = steps[rounds[1]! - 1]!.event === null ? rounds[1]! - 1 : rounds[1]!;
    return tellSpiralOnce([...steps.slice(0, from), ...steps.slice(rounds.at(-1))]);
  }
  return steps;
}

/** A shortage that lasted this long before it did harm is told with its length. */
const LONG_SHORTAGE = 2 * DAYS_PER_YEAR;

/** Shortages of spares with fewer days than this between them are one long shortage. */
const SHORTAGE_GAP = 4 * DAYS_PER_YEAR;

/** Spares that are back for less than this are not back. */
const AGAIN = 1.5 * DAYS_PER_YEAR;

/** Where the shortage of spares began that a colony never got over before a certain day. */
function wornSince(
  state: ColonyState,
  until: number,
  kind: ShortageKind = 'parts',
  gap = SHORTAGE_GAP,
): { first: ColonyEvent; text: string } | null {
  let first: ColonyEvent | null = null;
  let ended = -Infinity;
  for (const event of state.log) {
    if (event.day >= until) break;
    if (event.shortage !== kind) continue;
    if (event.kind === 'shortage-ended') ended = event.day;
    else {
      if (event.day - ended > gap) first = event;
      ended = Infinity;
    }
  }
  if (!first || until - ended > gap) return null;
  return { first, text: first.text };
}

/** Days after which what a town has come through is no longer the reason for its end (invented). */
const LONG_LIVED = 15 * DAYS_PER_YEAR;
/** Share of the best years' people whose loss in one blow has to be on the trail of an end (invented). */
const DECISIVE = 0.3;

/**
 * Leads the trail through the blow that took most people, where it only tells how the last of them
 * died. Whoever asks why a town ended wants to hear of the day on which half of it was gone.
 */
function throughTheBlow(state: ColonyState, chain: CauseStep[]): CauseStep[] {
  const peak = Math.max(0, ...state.history.map((sample) => sample.population));
  const worst = listCrises(state).reduce<Blow | null>(
    (best, blow) => (best && best.count >= blow.count ? best : blow),
    null,
  );
  if (!worst || worst.count < peak * DECISIVE) return chain;
  const told = chain.findIndex(({ event }) => event !== null && state.log[event]!.kind === 'death');
  const last = chain[told];
  if (!last || last.day <= worst.first.day) return chain;
  if (chain.some(({ event }) => event === worst.first.id)) return chain;
  const left = state.history.findLast((sample) => sample.day <= last.day)?.population ?? 0;
  const text = `${worst.count} people die ${HOW_THEY_DIE[worst.cause]}.`;
  const [, ...behind] = traceCauses(state, worst.first.id);
  return [
    ...chain.slice(0, told + 1),
    { day: last.day, text: `By then, only ${left} of ${peak} people were left.`, event: null },
    { day: worst.first.day, text, event: worst.first.id },
    ...behind,
  ];
}

/**
 * Leads the trail on where it stops too late.
 *
 * The last people of a dying colony often fall to some small thing. If most of the
 * others were dead by then, what killed those is the better answer.
 */
function traceEnding(state: ColonyState, end: number): CauseStep[] {
  let chain = throughTheBlow(state, traceCauses(state, end));
  for (let round = 0; round < 3; round += 1) {
    const at = chain.findLastIndex((step) => step.event !== null);
    const root = chain[at];
    if (!root) return chain;
    const before = state.history.filter((sample) => sample.day <= root.day);
    const peak = Math.max(0, ...before.map((sample) => sample.population));
    const left = before.at(-1)?.population ?? 0;
    if (peak === 0 || left > peak * 0.5) return chain;
    const known = new Set(chain.map((step) => step.event));
    const earlier = greatestLosses(state, root.day).find(
      ({ first, count }) =>
        first.day < root.day &&
        // Losses that the town lived with for so long did not end it.
        first.day > root.day - LONG_LIVED &&
        !known.has(first.id) &&
        count >= Math.max(4, (peak - left) * 0.3),
    );
    // Where nobody died in a blow, people grew old and few, and the machines felt it first.
    const step = earlier ?? wornSince(state, root.day);
    if (!step || known.has(step.first.id)) return chain;
    const [, ...behind] = traceCauses(state, step.first.id);
    chain = [
      ...chain.slice(0, at + 1),
      { day: root.day, text: `By then, only ${left} of ${peak} people were left.`, event: null },
      { day: step.first.day, text: step.text, event: step.first.id },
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

/** What the air in the rooms has in store for a colony that cannot win nitrogen. */
function airDangers(context: ColonyContext): string[] {
  if (context.facts.breathable) return [];
  const { state } = context;
  const share = Math.round(100 * oxygenShare(state.air.filling));
  if (share >= 40)
    return [`The air in the rooms holds ${share}% oxygen. One spark can take a street.`];
  const years = yearsOfNitrogen(context);
  if (years > 30) return [];
  return state.supply.nextShipDay === null
    ? [
        `The spare nitrogen for the air lasts ${spokenDays(years * DAYS_PER_YEAR)}, and nobody can make more.`,
      ]
    : ['The nitrogen in the air leaks away, and every kilogram of it has to come by ship.'];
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
  dangers.push(...airDangers(context));
  for (const [kind, name] of [
    ['oxygen-plant', 'oxygen plant'],
    ['water-plant', 'water plant'],
  ] as const) {
    if (people.length > 30 && structuresOf(state, kind).length === 1)
      dangers.push(`Only one ${name} still runs.`);
  }
  // On the day of the landing, nobody has been counted yet.
  const peak = state.history.reduce<ColonyState['history'][number] | null>(
    (best, s) => (best && best.population >= s.population ? best : s),
    null,
  );
  if (peak && people.length < peak.population * 0.75) {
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
  for (const kind of RULE_KINDS) {
    const rule = lapsedRule(state, kind);
    if (rule) dangers.push(describeLapse(state, rule));
  }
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
 * Tells a death with all others that belong to it, up to the day on which it had a consequence.
 *
 * A famine takes people one step after another, and a few more years later while the stores are
 * still empty. The trail goes to the greatest blow, so it names the same one as the losses do.
 */
function blowOf(
  state: ColonyState,
  event: ColonyEvent,
  until: number,
): { worst: ColonyEvent; text: string } {
  const cause = event.kind === 'death' ? state.people[event.people[0] ?? -1]?.end?.cause : null;
  if (!cause) return { worst: event, text: waveOf(state, event) };
  const crises = listCrises(state, until).filter((crisis) => crisis.cause === cause);
  const own = crises.find(({ start, last }) => start <= event.day && event.day <= last);
  if (!own) return { worst: event, text: event.text };
  const reasonOf = ({ first }: Blow): number | null => {
    const [reason] = first.causes;
    return reason && 'event' in reason ? reason.event : null;
  };
  const reason = reasonOf(own);
  const greatest = crises
    .filter((crisis) => crisis === own || (reason !== null && reasonOf(crisis) === reason))
    .reduce((best, crisis) => (crisis.count > best.count ? crisis : best));
  const { first, count } = greatest;
  const text =
    count === first.people.length ? first.text : `${count} people die ${HOW_THEY_DIE[cause]}.`;
  return { worst: first, text };
}

const SHORTAGE_WORDS: Record<ShortageKind, string> = {
  power: 'power',
  oxygen: 'air',
  nitrogen: 'nitrogen',
  water: 'water',
  food: 'food',
  warmth: 'warmth',
  housing: 'homes',
  parts: 'spare parts',
  electronics: 'electronics',
  lift: 'lift',
  rafts: 'rafts',
};

/** "68 storms", when a trouble is of a kind that a colony had often come through, or null. */
function usualTrouble(state: ColonyState, root: ColonyEvent): string | null {
  // The heaviest kind is unlike anything that came before.
  const isHeaviest = root.weight === 3 || (root.kind === 'blight' && cameBackWorse(state, root));
  const name = isHeaviest ? undefined : EVENT_TYPES[root.kind].counted?.[1];
  if (!name) return null;
  const earlier = eventsOf(state, root.kind).filter((event) => event.id < root.id).length;
  return earlier < 3 ? null : `${earlier} ${name}`;
}

function middleOf(values: readonly number[]): number {
  return [...values].sort((a, b) => a - b)[Math.floor(values.length / 2)] ?? 0;
}

/** Compares the stores and the power just before `day` with what was usual in better years. */
function describeReserves(state: ColonyState, steps: readonly ColonyEvent[], day: number): string {
  const before = state.history.filter((sample) => sample.day < day);
  const now = middleOf(before.slice(-3).map((sample) => sample.foodDays));
  const usual = middleOf(before.map((sample) => sample.foodDays));
  if (steps.some((event) => event.shortage === 'food') && usual > 60 && now < usual * 0.6)
    return `The food stores used to last ${spokenDays(usual)}. Now they held ${spokenDays(now)}.`;
  const margin = (sample: ColonyState['history'][number]): number =>
    sample.powerGeneration / Math.max(sample.powerDemand, 1e-6);
  const spare = middleOf(before.slice(-3).map(margin)) - 1;
  if (steps.some((event) => event.shortage === 'power') && spare < 0.12)
    return spare < 0.02
      ? 'The colony had no power to spare.'
      : `The colony had only ${Math.round(spare * 100)}% more power than it needed.`;
  return '';
}

/** Generators that stood on a certain day, by kind. */
function sourcesOn(state: ColonyState, day: number): Map<StructureKind, number> {
  const sources = new Map<StructureKind, number>();
  for (const { kind, builtDay, timeline } of state.structures) {
    if (STRUCTURE_TYPES[kind].aloneAsSource === null || builtDay > day) continue;
    if (timeline.some((change) => change.status === 'ruined' && change.day <= day)) continue;
    sources.set(kind, (sources.get(kind) ?? 0) + 1);
  }
  return sources;
}

/** What was left of the power when dust hid the sun, or nothing when that was enough. */
function describeBackup(
  context: ColonyContext,
  sources: ReadonlyMap<StructureKind, number>,
  storm: ColonyEvent,
): string {
  if (storm.kind !== 'storm' || !storm.text.includes('dust')) return '';
  const need = context.state.history.findLast((sample) => sample.day < storm.day)?.powerDemand ?? 0;
  const others = [...sources].filter(([kind]) => kind !== 'solar-field');
  const made = others.reduce((sum, [kind, n]) => sum + n * generatorOutput(context.facts, kind), 0);
  if (!sources.has('solar-field') || need === 0 || made > 0.8 * need) return '';
  if (others.length === 0) return STRUCTURE_TYPES['solar-field'].aloneAsSource!;
  const names = others.map(([kind, n]) => {
    const { label } = STRUCTURE_TYPES[kind];
    return countOf(n, label.toLowerCase(), pluralOf(label));
  });
  return `Without the sun, its ${listOf(names)} could make only ${Math.round((100 * made) / need)}% of the power that it needed.`;
}

/** Says what had already gone wrong, or had never been right, when the end began. */
function describeWeakness(
  context: ColonyContext,
  chain: readonly CauseStep[],
  root: ColonyEvent,
): string {
  const { state } = context;
  const words: string[] = [];
  const steps = chain.flatMap((step) => (step.event === null ? [] : [state.log[step.event]!]));
  const open = new Map<ShortageKind, number>();
  for (const event of state.log) {
    if (event.day > root.day || event.id === root.id) break;
    if (!event.shortage) continue;
    if (event.kind === 'shortage') open.set(event.shortage, event.day);
    else open.delete(event.shortage);
  }
  const old = [...open].filter(([, since]) => root.day - since > 2 * DAYS_PER_YEAR);
  const names = (kinds: readonly ShortageKind[]): string =>
    listOf(kinds.map((kind) => SHORTAGE_WORDS[kind]));
  if (old.length > 0) {
    const since = Math.floor(Math.max(...old.map(([, day]) => day)) / DAYS_PER_YEAR);
    words.push(
      `The colony had been short of ${names(old.map(([kind]) => kind))} since year ${since}.`,
    );
  } else if (open.size > 0)
    words.push(`The colony was already short of ${names([...open.keys()])}.`);
  words.push(describeReserves(state, steps, root.day));
  if (steps.some((event) => event.shortage === 'power')) {
    const sources = sourcesOn(state, root.day);
    const [only] = sources.keys();
    if (sources.size === 1 && only) words.push(STRUCTURE_TYPES[only].aloneAsSource!);
    else words.push(describeBackup(context, sources, root));
  }
  return words.filter(Boolean).join(' ');
}

/**
 * Tells what the trail of an end shows. Behind a trouble that the colony had often come through
 * before, something had weakened it, so that comes first. Anything else is where the trail begins.
 */
function explainEnding(context: ColonyContext, chain: readonly CauseStep[]): string {
  const { state } = context;
  const step = chain.findLast(({ event }) => event !== null);
  const root = state.log[step?.event ?? -1];
  if (!root) return '';
  const weakness = describeWeakness(context, chain, root);
  const usual = usualTrouble(state, root);
  if (!usual) return `${describeRoot(state, chain)} ${weakness}`.trim();
  const year = Math.floor(root.day / DAYS_PER_YEAR);
  const sudden = (state.outcome?.day ?? state.clock.day) - root.day < 5 * DAYS_PER_YEAR;
  return [
    weakness,
    // Some colonies fall at once, and others live on for years.
    `${sudden ? 'The last trouble on the trail came in' : 'The trail leads back to'} year ${year}. ${root.text}`,
    `The colony had come through ${usual} before it.`,
  ]
    .filter(Boolean)
    .join(' ');
}

/**
 * Leads the trail on behind a trouble that the colony had often come through before, to what
 * made it too weak this time: years without spares, or too little power behind the sun.
 */
function leadOn(context: ColonyContext, chain: CauseStep[]): CauseStep[] {
  const { state } = context;
  const at = chain.findLastIndex((step) => step.event !== null);
  const root = state.log[chain[at]?.event ?? -1];
  if (!root || !usualTrouble(state, root)) return chain;
  const upToRoot = chain.slice(0, at + 1);
  const worn = wornSince(state, root.day);
  if (worn && !chain.some((step) => step.event === worn.first.id)) {
    const years = spokenDays(root.day - worn.first.day);
    const { paused } = shortThrough(state, 'parts', worn.first.day, root.day);
    const text = `The colony had been short of spare parts${paused ? ', on and off,' : ''} for ${years}.`;
    const [, ...behind] = traceCauses(state, worn.first.id);
    return [
      ...upToRoot,
      { day: root.day, text, event: null },
      { day: worn.first.day, text: worn.text, event: worn.first.id },
      ...behind,
    ];
  }
  // What makes the power counts only where the trail has led through a lack of it.
  const isDark = chain.some((step) => state.log[step.event ?? -1]?.shortage === 'power');
  if (!isDark) return chain;
  const sources = sourcesOn(state, root.day);
  const [only] = sources.keys();
  const backup =
    sources.size === 1 && only
      ? STRUCTURE_TYPES[only].aloneAsSource!
      : describeBackup(context, sources, root);
  return backup ? [...upToRoot, { day: root.day, text: backup, event: null }] : chain;
}

/** Whether a shortage was open for most of the days between two days, and whether it ever paused. */
function shortThrough(
  state: ColonyState,
  kind: ShortageKind,
  from: number,
  to: number,
): { most: boolean; paused: boolean } {
  let open = from;
  let days = 0;
  let paused = false;
  for (const event of state.log) {
    if (event.day < from || event.shortage !== kind) continue;
    if (event.day >= to) break;
    if (event.kind === 'shortage-ended') {
      if (open !== Infinity) days += event.day - open;
      open = Infinity;
      paused = true;
    } else if (open === Infinity) open = event.day;
  }
  if (open !== Infinity) days += to - open;
  return { most: days > (to - from) / 2, paused };
}

/**
 * Fills the places where the trail jumps over years: a shortage that lasted, and the deaths
 * between a vote to go home and the ship.
 */
function fillGaps(state: ColonyState, chain: readonly CauseStep[]): CauseStep[] {
  const told = new Set<ShortageKind>();
  return chain.flatMap((step, i) => {
    const event = state.log[chain[i + 1]?.event ?? -1];
    const later = state.log[step.event ?? -1];
    if (!event || !later) return [step];
    const days = step.day - event.day;
    if (event.kind === 'decision' && later.kind === 'departure') {
      const there = state.people.filter(
        ({ arrivedDay, end }) => arrivedDay <= event.day && (!end || end.day > event.day),
      );
      const dead = there.filter(({ end }) => end?.kind === 'died' && end.day <= later.day).length;
      const ships = eventsOf(state, 'departure').filter(
        ({ day }) => day > event.day && day <= later.day,
      ).length;
      const tell = (text: string): CauseStep[] => [step, { day: step.day, text, event: null }];
      if (dead >= there.length * 0.25)
        return tell(
          `Before the ${ships > 1 ? 'last ' : ''}ship came, ${dead} of the ${there.length} people died.`,
        );
      if (ships > 1 && days > 3 * DAYS_PER_YEAR)
        return tell(`It took ${ships} ships and ${spokenDays(days)} to bring everyone home.`);
      return [step];
    }
    if (event.kind !== 'shortage' || !event.shortage || days < LONG_SHORTAGE) return [step];
    // In a long fall the same shortage comes back. Its length is told once.
    if (told.has(event.shortage)) return [step];
    const { most, paused } = shortThrough(state, event.shortage, event.day, step.day);
    if (!most) return [step];
    told.add(event.shortage);
    const often = paused ? ', on and off,' : '';
    const text =
      event.shortage === 'lift'
        ? `By then, the platform had been sinking${often} for ${spokenDays(days)}.`
        : `By then, the colony had been short of ${SHORTAGE_WORDS[event.shortage]}${often} for ${spokenDays(days)}.`;
    return [step, { day: step.day, text, event: null }];
  });
}

/** What the lack of nitrogen did, where it lay on the way to the end. */
function describeAir(state: ColonyState, chain: readonly CauseStep[]): string {
  const first = eventsOf(state, 'shortage').find((event) => event.shortage === 'nitrogen');
  if (!first) return '';
  const burned = state.people.filter((person) => person.end?.cause === 'fire').length;
  const { strict, noNewRooms } = state.air;
  const known = [first.id, strict, noNewRooms];
  if (burned < 4 && !chain.some((step) => step.event !== null && known.includes(step.event)))
    return '';
  const since = `From year ${Math.floor(first.day / DAYS_PER_YEAR)} on, there was too little nitrogen for all the rooms`;
  return burned > 0
    ? `${since}, and ${countOf(burned, 'person', 'people')} died in fires.`
    : `${since}.`;
}

interface Blow {
  /** The event that took the most people. */
  first: ColonyEvent;
  start: number;
  last: number;
  cause: DeathCause;
  count: number;
}

/** Every time in which people died of the same thing, with less than a year between them. */
function listCrises(state: ColonyState, until = Infinity): Blow[] {
  const found: Blow[] = [];
  for (const event of state.log) {
    if (event.day > until) break;
    if (event.kind !== 'death') continue;
    const cause = state.people[event.people[0] ?? -1]?.end?.cause;
    if (!cause || cause === 'old age' || cause === 'cancer') continue;
    const known = found.findLast(
      (crisis) => crisis.cause === cause && event.day - crisis.last < DAYS_PER_YEAR,
    );
    if (known) {
      known.count += event.people.length;
      known.last = event.day;
      // The worst day tells why. A single death the month before does not.
      if (event.people.length > known.first.people.length) known.first = event;
    } else
      found.push({
        first: event,
        start: event.day,
        last: event.day,
        cause,
        count: event.people.length,
      });
  }
  return found;
}

interface Departure {
  first: ColonyEvent;
  last: number;
  count: number;
}

/** Every time in which people went home, with less than a few years between the ships. */
function listDepartures(state: ColonyState, until = Infinity): Departure[] {
  const found: Departure[] = [];
  for (const event of state.log) {
    if (event.day > until) break;
    if (event.kind !== 'departure') continue;
    const known = found.at(-1);
    if (known && event.day - known.last < 3 * DAYS_PER_YEAR) {
      known.count += event.people.length;
      known.last = event.day;
    } else found.push({ first: event, last: event.day, count: event.people.length });
  }
  return found;
}

/**
 * What a colony lost most people to until a certain day, the worst first: single blows, then slow bleeding from
 * one cause over years.
 */
function greatestLosses(
  state: ColonyState,
  until: number,
): { first: ColonyEvent; count: number; text: string }[] {
  const blows = listCrises(state, until);
  const single = [
    ...blows.map(({ first, cause, count }) => ({
      first,
      count,
      text: `${count} people die ${HOW_THEY_DIE[cause]}.`,
    })),
    ...listDepartures(state, until).map(({ first, last, count }) => {
      const year = Math.floor(last / DAYS_PER_YEAR);
      const span = year > Math.floor(first.day / DAYS_PER_YEAR) ? `Up to year ${year}, ` : '';
      return { first, count, text: `${span}${countOf(count, 'person goes', 'people go')} home.` };
    }),
  ].sort((a, b) => b.count - a.count);
  const slow = [...new Set(blows.map((blow) => blow.cause))]
    .map((cause) => {
      const same = blows.filter((blow) => blow.cause === cause);
      const count = same.reduce((sum, blow) => sum + blow.count, 0);
      const until = Math.floor(same.at(-1)!.last / DAYS_PER_YEAR);
      return {
        first: same[0]!.first,
        count,
        text: `Up to year ${until}, ${count} people die ${HOW_THEY_DIE[cause]}.`,
      };
    })
    .sort((a, b) => b.count - a.count);
  return [...single, ...slow];
}

/** Finds the times that took the most people, by death or by ship. */
function findLosses(state: ColonyState): Loss[] {
  const peak = Math.max(1, ...state.history.map((sample) => sample.population));
  return [
    ...listCrises(state).map(({ first, cause, count }): Loss => ({ day: first.day, cause, count })),
    ...listDepartures(state).map(({ first, count }): Loss => ({
      day: first.day,
      cause: 'left',
      count,
    })),
  ]
    .filter(({ count }) => count >= 4 && count > peak * 0.08)
    .sort((a, b) => b.count - a.count)
    .slice(0, 3)
    .sort((a, b) => a.day - b.day);
}

/** How soon a shortage kills. Days without air weigh more than months without spare power. */
const DEADLINESS: Partial<Record<ShortageKind, number>> = {
  oxygen: 6,
  lift: 6,
  water: 3,
  warmth: 3,
  food: 1,
  power: 0.4,
  nitrogen: 0.05,
};

/** The most dangerous time without something vital, for a colony that never lost many people at once. */
function closestCall(state: ColonyState): Crisis[] {
  let worst = 0;
  let call: ColonyEvent | null = null;
  for (const over of state.log) {
    const cause = over.kind === 'shortage-ended' ? over.causes[0] : undefined;
    const event = cause && 'event' in cause ? state.log[cause.event] : undefined;
    if (!event || event.weight < 2 || event.kind !== 'shortage') continue;
    const danger = (over.day - event.day) * (DEADLINESS[event.shortage!] ?? 0);
    if (danger <= worst) continue;
    worst = danger;
    call = event;
  }
  if (!call) return [];
  const root = traceCauses(state, call.id).at(-1)!.text;
  return [{ day: call.day, event: call.id, text: call.text, root: root === call.text ? '' : root }];
}

/** Finds up to three times in which many people died of the same thing. */
function findCrises(state: ColonyState): Crisis[] {
  const populationAt = (day: number): number =>
    state.history.findLast((sample) => sample.day <= day)?.population ??
    state.history[0]?.population ??
    1;
  return (
    listCrises(state)
      .map((crisis) => ({ ...crisis, share: crisis.count / populationAt(crisis.first.day) }))
      .filter(({ share, count }) => count >= 4 && share > 0.06)
      // Half of a dozen is a tragedy, but a third of a hundred is the greater one.
      .sort((a, b) => b.share * Math.sqrt(b.count) - a.share * Math.sqrt(a.count))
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
      })
  );
}

/** Tells where the chain of causes begins: the first event, and the fact behind it. */
function describeRoot(state: ColonyState, chain: readonly CauseStep[]): string {
  const fact = chain.at(-1);
  const event = chain.findLast((step) => step.event !== null);
  if (!fact || !event) return '';
  const year = Math.floor(event.day / DAYS_PER_YEAR);
  // An empty store follows from its reason, and says little without it.
  const shortage = fact !== event && state.log[event.event!]?.kind === 'shortage';
  if (fact.always) {
    return `The trail leads back to year ${year}. ${event.text} ${fact.text} ${describeChange(state, event.day)}`.trim();
  }
  const told = shortage ? [fact, event] : fact === event ? [event] : [event, fact];
  return `The trail leads back to year ${year}. ${told.map((step) => step.text).join(' ')}`;
}

/** Buildings and machines that a blow damaged. A quake names them only in its text. */
function countHits(event: ColonyEvent): number {
  return Math.max(event.structures.length, Number(/(\d+) buildings/.exec(event.text)?.[1] ?? 0));
}

/** A blow, in a few words that fit into a list. */
function nameBlow(event: ColonyEvent): string | null {
  return EVENT_TYPES[event.kind].blow?.(event, countHits(event)) ?? null;
}

/**
 * Says what was new in the years before a collapse. What has always been so makes life hard,
 * but it cannot be the whole reason why it became impossible.
 */
function describeChange(state: ColonyState, since: number): string {
  const lived = Math.floor(since / DAYS_PER_YEAR);
  const end = state.outcome?.day ?? state.clock.day;
  const patient = lived >= 10 ? `The colony had lived with that for ${lived} years.` : '';
  const fall = greatestLosses(state, end).find(({ first }) => first.day >= since);
  const until = fall?.first.day ?? end;
  const from = Math.max(0, until - 4 * DAYS_PER_YEAR);
  const blows = state.log
    // Hungry people fall ill, so only an illness that nobody had ever seen is a blow of its own.
    .filter((event) => event.weight >= (event.kind === 'outbreak' ? 3 : 2))
    .filter((event) => event.day >= from && event.day <= until)
    .map((event) => ({ event, name: nameBlow(event) }))
    .filter(({ name }) => name !== null)
    .sort((a, b) => countHits(b.event) - countHits(a.event))
    .filter(({ name }, i, all) => all.findIndex((other) => other.name === name) === i)
    .slice(0, 3)
    .sort((a, b) => a.event.day - b.event.day);
  if (blows.length === 0) return patient;
  const years = [blows[0]!, blows.at(-1)!].map(({ event }) =>
    Math.floor(event.day / DAYS_PER_YEAR),
  );
  const span =
    years[0] === years[1] ? `in year ${years[0]}` : `from year ${years[0]} to ${years[1]}`;
  return `${patient} Then, ${span}, came ${listOf(blows.map(({ name }) => name!))}.`.trim();
}

/**
 * One life that stands for the colony: the first child of this world while it goes on or when
 * everyone leaves, and the youngest of the last ones when it dies.
 */
function findWitness(state: ColonyState): string {
  const outcome = state.outcome?.kind ?? 'alive';
  if (outcome === 'died-out') {
    const last = state.people.filter((person) => person.end?.day === state.outcome!.day);
    const youngest = last.reduce<Person | null>(
      (best, person) => (best && best.bornDay >= person.bornDay ? best : person),
      null,
    );
    if (!youngest) return '';
    const years = Math.floor(ageYears(state, youngest));
    const age = years < 1 ? 'not yet one year old' : `${countOf(years, 'year')} old`;
    const home = youngest.bornHere ? ' and born there' : '';
    return last.length === 1
      ? `The last of them was ${youngest.name}, ${age}${home}.`
      : `Of the last ${last.length}, ${youngest.name} was the youngest, ${age}${home}.`;
  }
  const child = state.people.find((person) => person.bornHere);
  if (!child) return outcome === 'abandoned' ? 'No child was ever born there.' : '';
  const who = `${child.name}, the first child of this world,`;
  const until = child.end?.day ?? state.clock.day;
  const age = Math.floor((until - child.bornDay) / DAYS_PER_YEAR);
  const heirs = countLivingHeirs(state, child);
  if (child.end?.kind === 'died') {
    const year = Math.floor(until / DAYS_PER_YEAR);
    const end = age < 1 ? 'before the first birthday' : `at the age of ${age}`;
    return `${who} died in year ${year}, ${end}.${
      heirs > 1 && outcome === 'alive'
        ? ` ${heirs} of those who live here now descend from ${child.name.split(' ')[0]}.`
        : ''
    }`;
  }
  if (child.end) return `${who} was ${age < 1 ? 'a baby' : age} on the day of leaving.`;
  return `${who} is ${age} now${heirs > 0 ? ` and has ${countOf(heirs, 'living descendant', 'living descendants')}` : ''}.`;
}

/** Counts the living children, grandchildren, and so on, of one person. */
function countLivingHeirs(state: ColonyState, person: Person): number {
  const byId = new Map(state.people.map((other) => [other.id, other]));
  const seen = new Set<number>();
  const open = [...person.children];
  while (open.length > 0) {
    const id = open.pop()!;
    if (seen.has(id)) continue;
    seen.add(id);
    open.push(...(byId.get(id)?.children ?? []));
  }
  return [...seen].filter((id) => byId.get(id)?.end === null).length;
}

function headline(context: ColonyContext): string {
  const { state, experiment } = context;
  const name = experiment.colony.name;
  const outcome = state.outcome;
  const years = (outcome?.day ?? state.clock.day) / DAYS_PER_YEAR;
  if (!outcome || outcome.kind === 'alive') {
    const left = living(state).length;
    const peak = Math.max(0, ...state.history.map((sample) => sample.population));
    const alive = `${name} is alive after ${Math.round(years)} years`;
    return left < peak * 0.6 && peak > 20
      ? `${alive}, but of the ${peak} people who once lived here, ${left} are left.`
      : `${alive}, with ${left} people.`;
  }
  const verb = outcome.kind === 'abandoned' ? 'was abandoned' : 'died out';
  const when = years < 1 ? 'in its first year' : `in year ${Math.floor(years)}`;
  const peak = Math.max(1, ...state.history.map((sample) => sample.population));
  const gone = state.people.filter((person) => person.end?.kind === 'left').length;
  // A town where most people boarded a ship did not simply die.
  const home =
    outcome.kind === 'died-out' && gone > peak * 0.3
      ? ` By then ${gone} of its ${peak} people had gone home.`
      : '';
  return `${name} ${verb} ${when}.${home}`;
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
  const trail = ended ? traceEnding(state, end) : traceCauses(state, end);
  const chain = ended ? fillGaps(state, leadOn(context, trail)) : trail;
  const count = (test: (person: Person) => boolean): number => people.filter(test).length;
  const crises = findCrises(state);
  return {
    outcome: state.outcome?.kind ?? 'alive',
    years: (state.outcome?.day ?? state.clock.day) / DAYS_PER_YEAR,
    name: context.experiment.colony.name,
    headline: headline(context),
    root: ended ? describeRoot(state, chain) : '',
    why: ended
      ? [explainEnding(context, trail), describeAir(state, chain)].filter(Boolean).join(' ')
      : '',
    witness: findWitness(state),
    losses: findLosses(state),
    chain,
    lastLosses: state.outcome ? lastLosses(state, 3) : [],
    turningPoints: state.log.filter((event) => event.weight >= 2),
    peakPopulation: peak.population,
    peakYear: peak.day / DAYS_PER_YEAR,
    finalPopulation: living(state).length,
    trend: findTrend(state),
    bornHere: count((person) => person.bornHere),
    arrived: count((person) => !person.bornHere),
    withoutStone:
      state.outcome?.kind === 'died-out' && context.facts.site.kind === 'ground'
        ? count((person) => person.end?.kind === 'died') - stonesOf(state).length
        : 0,
    left: count((person) => person.end?.kind === 'left'),
    deaths,
    structures,
    crises: crises.length > 0 ? crises : closestCall(state),
    dangers: findDangers(context),
  };
}

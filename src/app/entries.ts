/** Turns the colony's log into lines worth reading: what repeats within a year becomes one. */

import { STRUCTURE_TYPES } from '../core/colony/content.ts';
import { countOf, listOf, spokenDays } from '../core/colony/colony.ts';
import { HOW_THEY_DIE } from '../core/colony/report.ts';
import {
  DAYS_PER_YEAR,
  type ColonyEvent,
  type ColonyState,
  type DeathCause,
  type EventCause,
  type ShortageKind,
  type StructureKind,
} from '../core/colony/types.ts';

/** Causes of death in the past tense, short enough for a list of numbers. */
export const IN_NUMBERS: Record<DeathCause, string> = {
  'old age': 'of old age',
  illness: 'of illness',
  cancer: 'of cancer',
  accident: 'at work',
  hunger: 'of hunger',
  thirst: 'of thirst',
  suffocation: 'for want of air',
  cold: 'of cold',
  heat: 'of heat',
  decompression: 'behind broken walls',
  radiation: 'of radiation sickness',
  impact: 'under a falling rock',
  fire: 'in fires',
  'the fall of the platform': 'when the platform fell',
};

const SHORT_WORDS: Record<ShortageKind, string> = {
  power: 'power',
  oxygen: 'air',
  nitrogen: 'nitrogen',
  water: 'water',
  food: 'food',
  warmth: 'warmth',
  housing: 'room',
  parts: 'spare parts',
  electronics: 'electronics',
  lift: 'lift',
};

export interface Entry {
  readonly key: string;
  readonly year: number;
  readonly events: ColonyEvent[];
}

export function yearOf(day: number): number {
  return Math.floor(day / DAYS_PER_YEAR);
}

/** Month of a colony year, from 1 to 12. */
export function monthOf(day: number): number {
  return 1 + Math.min(11, Math.floor(((day % DAYS_PER_YEAR) / DAYS_PER_YEAR) * 12));
}

function plural(kind: StructureKind): string {
  const label = STRUCTURE_TYPES[kind].label.toLowerCase();
  if (label.endsWith('s')) return label;
  return label.endsWith('ry') ? `${label.slice(0, -1)}ies` : `${label}s`;
}

function kindOf(state: ColonyState, event: ColonyEvent): StructureKind | undefined {
  return state.structures[event.structures[0] ?? -1]?.kind;
}

function causeOf(state: ColonyState, event: ColonyEvent): DeathCause | null {
  return state.people[event.people[0] ?? -1]?.end?.cause ?? null;
}

/** Events of one year with the same key are told as one. */
function keyOf(state: ColonyState, event: ColonyEvent): string {
  if (event.kind === 'death') return `death ${causeOf(state, event)}`;
  if (event.text.includes(' taken apart ')) return 'salvage';
  if (event.kind === 'failure' || event.kind === 'worn-out' || event.kind === 'abandoned') {
    return `${event.kind} ${kindOf(state, event)}`;
  }
  return event.text;
}

/** Adds an event to the entry of its year that it repeats, or to a new one at the end. */
export function addEvent(entries: Entry[], state: ColonyState, event: ColonyEvent): Entry {
  const year = yearOf(event.day);
  const key = keyOf(state, event);
  for (let i = entries.length - 1; i >= 0; i -= 1) {
    const entry = entries[i]!;
    if (entry.year !== year) break;
    if (entry.key !== key) continue;
    entry.events.push(event);
    return entry;
  }
  const entry: Entry = { key, year, events: [event] };
  entries.push(entry);
  return entry;
}

function beginningOf(state: ColonyState, event: ColonyEvent): number | null {
  const cause = event.causes[0];
  return cause && 'event' in cause ? (state.log[cause.event]?.day ?? null) : null;
}

/** The end of a shortage, with how long it lasted. */
function describeRelief(state: ColonyState, events: readonly ColonyEvent[]): string {
  const last = events.at(-1)!;
  const from = beginningOf(state, last);
  const said = last.text.replace(/\.$/, '');
  return from === null ? last.text : `${said} after ${spokenDays(last.day - from)}.`;
}

/** Says in one sentence what the events of an entry amount to. */
export function describeEntry(state: ColonyState, entry: Entry): string {
  const { events } = entry;
  const first = events[0]!;
  if (first.kind === 'shortage-ended') return describeRelief(state, events);
  if (events.length === 1 || entry.key === first.text) return first.text;
  if (first.kind === 'death') {
    const count = events.reduce((sum, event) => sum + event.people.length, 0);
    const cause = causeOf(state, first);
    return `${count} people die${cause ? ` ${HOW_THEY_DIE[cause]}` : ''}.`;
  }
  const structures = new Set(events.flatMap((event) => event.structures));
  if (entry.key === 'salvage') {
    return `${structures.size} buildings are taken apart so that others can run.`;
  }
  const kind = kindOf(state, first);
  if (structures.size < 2 || !kind) return events.at(-1)!.text;
  const verb = {
    failure: 'break down',
    'worn-out': 'are worn out',
    abandoned: 'are given up',
  }[first.kind as 'failure' | 'worn-out' | 'abandoned'];
  return `${structures.size} ${plural(kind)} ${verb}.`;
}

/** The reasons of an entry: those of its first event, which the others usually share. */
export function reasonsOf(entry: Entry): readonly EventCause[] {
  // Its reason would be the shortage itself, which is over.
  if (entry.events[0]!.kind === 'shortage-ended') return [];
  return entry.events[0]!.causes.slice(0, 3);
}

/** Times that something has to happen before it is no longer news. */
const NEWS = 3;
/** Years after which a reason is worth telling again. */
const FORGET_YEARS = 25;

const COUNTED: Partial<Record<ColonyEvent['kind'], readonly [string, string]>> = {
  storm: ['storm', 'storms'],
  flare: ['flare', 'flares'],
  quake: ['quake', 'quakes'],
  blight: ['crop disease', 'crop diseases'],
  outbreak: ['wave of illness', 'waves of illness'],
};

/** Whether an event is only one more of its kind, in a colony that has seen many of them. */
function isRoutine(state: ColonyState, event: ColonyEvent, seen: number, people: number): boolean {
  // Empty shelves in the workshop kill nobody by themselves, however empty they are.
  const shelf = event.shortage === 'parts' || event.shortage === 'electronics';
  if ((event.weight > 1 && !shelf) || seen < NEWS) return false;
  if (event.kind === 'death') return event.people.length <= Math.max(1, people * 0.01);
  if (event.kind === 'decision') return / another | more /.test(event.text);
  if (event.kind === 'failure' || event.kind === 'worn-out') {
    const kind = kindOf(state, event);
    // The last machine of its kind stays news for longer, and its end always is.
    if (event.kind === 'worn-out' && / runs now/.test(event.text)) return false;
    const lastOne = / still runs| runs now/.test(event.text);
    return kind !== undefined && (!lastOne || seen >= NEWS * 2);
  }
  return event.kind === 'shortage' || event.kind === 'ship-arrived' || event.kind in COUNTED;
}

/**
 * Ten years of small things in a few sentences. `events` holds everything that happened in that
 * time, also what the story has told already, so that every number is a true total.
 */
function sumUp(state: ColonyState, events: readonly ColonyEvent[], years: number): string {
  const tally = (keys: readonly string[]): [string, number][] => {
    const counts = new Map<string, number>();
    for (const key of keys) counts.set(key, (counts.get(key) ?? 0) + 1);
    return [...counts].sort((a, b) => b[1] - a[1]);
  };
  const of = (kind: ColonyEvent['kind']): ColonyEvent[] =>
    events.filter((event) => event.kind === kind);
  const deaths = tally(of('death').flatMap((e) => e.people.map(() => causeOf(state, e) ?? '')));
  const worn = tally(of('worn-out').map((event) => kindOf(state, event) ?? ''));
  const seen = (Object.keys(COUNTED) as ColonyEvent['kind'][])
    .map((kind) => [kind, of(kind).length] as const)
    .filter(([, count]) => count > 0)
    .map(([kind, count]) => countOf(count, ...COUNTED[kind]!));
  const short = tally(of('shortage').map((event) => SHORT_WORDS[event.shortage!]));
  const ships = of('ship-arrived').length;
  const rest = deaths.slice(3).reduce((sum, [, count]) => sum + count, 0);
  const sentences = [
    [
      ...deaths
        .slice(0, 3)
        .map(
          ([cause, count], i) =>
            `${i === 0 ? countOf(count, 'person', 'people') + ' died' : count} ${IN_NUMBERS[cause as DeathCause]}`,
        ),
      ...(rest > 0 ? [`${rest} of other causes`] : []),
    ],
    worn
      .slice(0, 2)
      .map(([kind, count]) =>
        count === 1
          ? `1 ${STRUCTURE_TYPES[kind as StructureKind].label.toLowerCase()} wore out`
          : `${count} ${plural(kind as StructureKind)} wore out`,
      ),
    seen.length > 0 ? [`The colony came through ${listOf(seen)}`] : [],
    short.map(([word, count]) => `${word} ran short ${count === 1 ? 'once' : `${count} times`}`),
    ships > 0 ? [`${countOf(ships, 'ship')} landed`] : [],
  ]
    .filter((parts) => parts.length > 0)
    .map((parts) => listOf(parts))
    .map((text) => `${text[0]!.toUpperCase()}${text.slice(1)}.`);
  return `${years === 10 ? 'Ten' : years} years in short: ${sentences.join(' ')}`;
}

/** What the story tells: everything new or serious, and one line for ten years of the rest. */
export function newsOf(state: ColonyState): ColonyEvent[] {
  const news: ColonyEvent[] = [];
  const seen = new Map<string, number>();
  const hidden = new Set<number>();
  const end = state.outcome?.day ?? state.clock.day;
  let decade: ColonyEvent[] = [];
  let routine = false;
  let from = 0;
  let sample = 0;
  const close = (day: number): void => {
    const years = Math.round((day - from) / DAYS_PER_YEAR);
    if (routine && years > 1) {
      const text = sumUp(state, decade, years);
      const causes: EventCause[] = [];
      const id = -1 - news.length;
      news.push({
        id,
        day: day - 1,
        kind: 'milestone',
        weight: 1,
        text,
        causes,
        people: [],
        structures: [],
      });
    }
    decade = [];
    routine = false;
    from = day;
  };
  for (const event of state.log) {
    while (event.day >= from + 10 * DAYS_PER_YEAR) close(from + 10 * DAYS_PER_YEAR);
    decade.push(event);
    if (event.weight < 1) continue;
    while (state.history[sample + 1] && state.history[sample + 1]!.day <= event.day) sample += 1;
    // One illness or one ship is much like the next, whatever it is called or brings.
    const same = ['ship-arrived', 'blight', 'outbreak'].includes(event.kind);
    const key = same ? event.kind : keyOf(state, event);
    const times = seen.get(key) ?? 0;
    seen.set(key, times + 1);
    const cause = event.causes[0];
    const over = event.kind === 'shortage-ended' && cause && 'event' in cause;
    if (over && hidden.has(cause.event)) continue;
    if (isRoutine(state, event, times, state.history[sample]?.population ?? 0)) {
      hidden.add(event.id);
      routine = true;
      continue;
    }
    if (event.kind === 'end') close(end);
    news.push(event);
  }
  if (routine) close(end);
  return news;
}

/**
 * Facts that a reader of the story has only just been told, by the event that would repeat them.
 *
 * What follows a death stays, however often it was told. "Workshop 2 breaks down. 16 people die
 * of hunger." makes no sense without the hands that are now missing.
 */
export function repeatedFacts(
  state: ColonyState,
  events: readonly ColonyEvent[],
): Map<number, Set<string>> {
  const told = new Map<string, number>();
  const repeated = new Map<number, Set<string>>();
  for (const event of events) {
    for (const [i, cause] of event.causes.entries()) {
      if (!('fact' in cause)) continue;
      const before = event.causes[i - 1];
      if (before && 'event' in before && state.log[before.event]?.kind === 'death') continue;
      const last = told.get(cause.fact);
      if (last === undefined || event.day - last > FORGET_YEARS * DAYS_PER_YEAR) {
        told.set(cause.fact, event.day);
        continue;
      }
      const known = repeated.get(event.id);
      if (known) known.add(cause.fact);
      else repeated.set(event.id, new Set([cause.fact]));
    }
  }
  return repeated;
}

export function weightOf(entry: Entry): number {
  return Math.max(...entry.events.map((event) => event.weight));
}

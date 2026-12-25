/** Turns the colony's log into lines worth reading: what repeats within a year becomes one. */

import { STRUCTURE_TYPES } from '../core/colony/content.ts';
import {
  DAYS_PER_YEAR,
  type ColonyEvent,
  type ColonyState,
  type DeathCause,
  type EventCause,
  type StructureKind,
} from '../core/colony/types.ts';

export interface Entry {
  readonly key: string;
  readonly year: number;
  readonly events: ColonyEvent[];
}

const HOW_THEY_DIE: Record<DeathCause, string> = {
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

/** Says in one sentence what the events of an entry amount to. */
export function describeEntry(state: ColonyState, entry: Entry): string {
  const { events } = entry;
  const first = events[0]!;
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
  return entry.events[0]!.causes.slice(0, 3);
}

export function weightOf(entry: Entry): number {
  return Math.max(...entry.events.map((event) => event.weight));
}

/**
 * The small past of one thing: when it began, what it gained, and when it was broken or lost
 * something. A machine is built, breaks, and is mended. A person arrives, has children, and buries
 * somebody. The sky has its storms. All of them fit on the same small line.
 */

import { DAYS_PER_YEAR, type ColonyState, type Person } from '../../core/colony/types.ts';
import { wordOn } from '../answers.ts';
import { howItStarted } from '../building-words.ts';
import { cameWith } from '../known.ts';
import { spokenDays } from '../../core/colony/colony.ts';
import type { Thing } from './things.ts';

export interface PastMark {
  readonly day: number;
  /** Something came, such as a child or an overhaul, or something was broken or lost. */
  readonly kind: 'gain' | 'loss';
  /** The day on which it was over, for what lasted. */
  readonly until?: number;
  readonly words: string;
}

export interface ThingPast {
  readonly from: number;
  /** The shown day, or the day on which it ended. */
  readonly until: number;
  readonly isOver: boolean;
  /** How it began. */
  readonly start: string;
  readonly marks: readonly PastMark[];
}

/** The sky is as old as the planet. This many years of it say enough. */
const SKY_YEARS = 30;

const yearOf = (day: number): number => Math.floor(day / DAYS_PER_YEAR);
const inYear = (day: number): string => `in year ${yearOf(day)}`;

function pastOfStructure(state: ColonyState, id: number, day: number): ThingPast {
  const { builtDay, timeline } = state.structures[id]!;
  const changes = timeline.filter((change) => change.day <= day);
  const end = changes.find(({ status }) => status === 'ruined');
  const events = state.log.filter((event) => event.day <= day && event.structures.includes(id));
  const marks: PastMark[] = [];
  changes.forEach((change, i) => {
    if (change.status !== 'broken') return;
    const next = changes[i + 1];
    const cause = events.find((event) => event.day === change.day && event.kind === 'failure');
    const isQuake = cause?.causes.some(
      (one) => 'event' in one && state.log[one.event]?.kind === 'quake',
    );
    const words = `Broke ${isQuake ? 'in a quake ' : ''}${inYear(change.day)}`;
    const mended = next?.status === 'working' ? `, for ${spokenDays(next.day - change.day)}` : '';
    marks.push({
      day: change.day,
      kind: 'loss',
      until: next?.day ?? day,
      words: `${words}${mended}`,
    });
  });
  // A repair that no breakdown came before is an overhaul.
  for (const event of events)
    if (event.kind === 'repaired' && !changes.some((change) => change.day === event.day))
      marks.push({ day: event.day, kind: 'gain', words: `Overhauled ${inYear(event.day)}` });
  return {
    from: Math.max(0, builtDay),
    until: end?.day ?? day,
    isOver: end !== undefined,
    start: howItStarted(state, state.structures[id]!),
    marks,
  };
}

const first = ({ name }: Person): string => name.split(' ')[0]!;
const capital = (words: string): string => words.charAt(0).toUpperCase() + words.slice(1);

function pastOfPerson(state: ColonyState, id: number, day: number): ThingPast {
  const person = state.people[id]!;
  const { bornHere, bornDay, arrivedDay, partners, children, parents, end } = person;
  const from = Math.max(0, bornHere ? bornDay : arrivedDay);
  const isOver = end !== null && end.day <= day;
  const until = isOver ? end.day : day;
  const marks: PastMark[] = [];
  const add = (mark: PastMark): void => {
    if (mark.day > from && mark.day <= until) marks.push(mark);
  };
  for (const { id: other, from: since } of partners)
    add({
      day: since,
      kind: 'gain',
      words: `A couple with ${first(state.people[other]!)} since year ${yearOf(since)}`,
    });
  for (const other of children) {
    const child = state.people[other]!;
    const word = capital(child.female ? 'daughter' : 'son');
    add({
      day: child.bornDay,
      kind: 'gain',
      words: `${word} ${first(child)} born ${inYear(child.bornDay)}`,
    });
  }
  const family = new Set([...partners.map((one) => one.id), ...children, ...(parents ?? [])]);
  for (const other of family) {
    const lost = state.people[other]!;
    if (lost.end?.kind !== 'died' || lost.end.day >= until) continue;
    const word = wordOn(state, person, lost, day);
    if (word)
      add({
        day: lost.end.day,
        kind: 'loss',
        words: `Lost ${person.female ? 'her' : 'his'} ${word} ${first(lost)} ${inYear(lost.end.day)}`,
      });
  }
  const along = cameWith(state, person);
  return {
    from,
    until,
    isOver,
    start: bornHere
      ? `Born ${inYear(bornDay)}`
      : arrivedDay <= 0
        ? `Came with the first ship${along ? `, with ${along}` : ''}`
        : `Came by ship ${inYear(arrivedDay)}`,
    marks,
  };
}

function pastOfSky(state: ColonyState, day: number): ThingPast {
  const from = Math.max(0, day - SKY_YEARS * DAYS_PER_YEAR);
  const storms = state.environment.storms
    .filter(({ startDay, endDay }) => startDay <= day && endDay > from)
    .map(({ startDay, endDay }): PastMark => ({
      day: Math.max(from, startDay),
      kind: 'loss',
      until: Math.min(endDay, day),
      words:
        endDay > day
          ? `A storm for ${spokenDays(Math.max(1, day - startDay))} so far`
          : `A storm of ${spokenDays(endDay - startDay)} ${inYear(startDay)}`,
    }));
  return {
    from,
    until: day,
    isOver: false,
    start: from === 0 ? 'The landing' : `The last ${SKY_YEARS} years`,
    marks: storms,
  };
}

/** It was left on one day, and nothing has happened to it since. */
function pastOfRemain({ log }: ColonyState, event: number, day: number): ThingPast {
  const from = log[event]!.day;
  return { from, until: day, isOver: false, start: `Since year ${yearOf(from)}`, marks: [] };
}

/** What happened to a thing up to a day. */
export function pastOf(state: ColonyState, thing: Thing, day: number): ThingPast {
  switch (thing.kind) {
    case 'structure':
      return pastOfStructure(state, thing.structure, day);
    case 'sky':
      return pastOfSky(state, day);
    case 'remain':
      return pastOfRemain(state, thing.event, day);
    default:
      return pastOfPerson(state, thing.person, day);
  }
}

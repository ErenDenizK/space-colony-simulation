/**
 * Tells a century in about a minute.
 *
 * A run writes thousands of lines. Read at the speed of the picture, that is
 * far more than anyone can follow, so a few moments are chosen to carry the
 * story: those that cost or changed the most, spread over the years, and no
 * two of a kind where it can be helped. Each says what happened and what came
 * of it. Time slows down for them, and hurries on in between.
 */

import { countOf, eventsOf, spokenDays } from '../core/colony/colony.ts';
import { hasTwin } from '../core/colony/compare.ts';
import { EVENT_TYPES, isYours } from '../core/colony/events.ts';
import type { Question } from '../core/colony/questions.ts';
import { HOW_THEY_DIE, traceCauses } from '../core/colony/report.ts';
import {
  DAYS_PER_YEAR,
  type ColonyEvent,
  type ColonyState,
  type DeathCause,
  type EventKind,
} from '../core/colony/types.ts';
import { clamp, lerp } from '../core/math.ts';
import { endOf, lastDayOf, paceAt, populationOn } from './timeline.ts';

export interface Beat {
  readonly day: number;
  /** Number of the event in the log of its run, or null for a day on which nothing happened. */
  readonly event: number | null;
  /** What happened. */
  readonly text: string;
  /** What came of it, or why it happened. */
  readonly after: string;
  readonly weight: ColonyEvent['weight'];
  /** Days that pass while it is being read. */
  readonly span: number;
  /** Which of two futures it belongs to, in words, where two are told side by side. */
  readonly future?: string;
}

/** Moments in a full century, besides the landing and the end. */
const MOST = 8;
/** Longest time without a moment, as a share of the whole story. */
const LONGEST_SILENCE = 0.3;
/** Years after which nobody would still say that one thing came of another. */
const REACH_YEARS = 3;
/** Words of a reason, at most, so that it can be read in passing. */
const LONGEST_REASON = 16;

/** Everything in a run that the choice needs more than once. */
interface Reading {
  state: ColonyState;
  end: number;
  /** What each event led to, by its number. */
  followers: Map<number, ColonyEvent[]>;
  /** How often a person has stood in the story, by their number. */
  known: Map<number, string>;
}

function read(state: ColonyState): Reading {
  const followers = new Map<number, ColonyEvent[]>();
  const known = new Map<number, string>();
  for (const event of state.log) {
    for (const cause of event.causes) {
      if (!('event' in cause)) continue;
      const list = followers.get(cause.event);
      if (list) list.push(event);
      else followers.set(cause.event, [event]);
    }
    const person = event.people[0];
    if (event.people.length !== 1 || person === undefined) continue;
    if (event.kind === 'birth' && event.weight > 0) known.set(person, 'the first child born here');
    if (event.kind === 'election' && !known.has(person))
      known.set(person, 'who once led the council');
  }
  return { state, end: endOf(state) ?? state.clock.day, followers, known };
}

/** Everything that an event led to within a few years, directly or through other events. */
function wake({ followers }: Reading, event: ColonyEvent): ColonyEvent[] {
  const found = new Set<ColonyEvent>();
  const open = [event];
  while (open.length > 0 && found.size < 400) {
    for (const next of followers.get(open.pop()!.id) ?? []) {
      if (found.has(next) || next.day > event.day + REACH_YEARS * DAYS_PER_YEAR) continue;
      found.add(next);
      // A new council or a vote follows from many things. What it does later is its own doing.
      if (next.kind !== 'election' && next.kind !== 'decision') open.push(next);
    }
  }
  return [...found];
}

interface Toll {
  dead: number;
  cause: DeathCause | null;
  broken: number;
  lastDay: number;
}

function tollOf(record: Reading, event: ColonyEvent): Toll {
  const { state } = record;
  const causes = new Map<DeathCause, number>();
  const broken = new Set<number>();
  let dead = 0;
  let lastDay = event.day;
  const events =
    event.kind === 'death' ? [event, ...sameDeaths(state, event)] : wake(record, event);
  for (const next of events) {
    if (next.kind === 'failure') for (const id of next.structures) broken.add(id);
    if (next.kind !== 'death') continue;
    dead += next.people.length;
    lastDay = Math.max(lastDay, next.day);
    for (const id of next.people) {
      const cause = state.people[id]?.end?.cause;
      if (cause) causes.set(cause, (causes.get(cause) ?? 0) + 1);
    }
  }
  const [cause = null] = [...causes].sort((a, b) => b[1] - a[1]).map(([name]) => name);
  return { dead, cause, broken: broken.size, lastDay };
}

/** Deaths of the same cause that follow on each other without a pause. */
function sameDeaths(state: ColonyState, event: ColonyEvent): ColonyEvent[] {
  const cause = state.people[event.people[0] ?? -1]?.end?.cause;
  const found: ColonyEvent[] = [];
  let last = event.day;
  for (let i = event.id + 1; i < state.log.length; i += 1) {
    const next = state.log[i]!;
    if (next.day > last + 150) break;
    if (next.kind !== 'death') continue;
    if (state.people[next.people[0] ?? -1]?.end?.cause !== cause) continue;
    found.push(next);
    last = next.day;
  }
  return found;
}

interface Candidate {
  event: ColonyEvent;
  toll: Toll;
  value: number;
  /** The part of its value that comes from the people who died of it. */
  grief: number;
}

/** Two moments that led to deaths at the same time, so they tell of the same people. */
function sameDead(a: Candidate, b: Candidate): boolean {
  if (a.toll.dead < 2 || b.toll.dead < 2) return false;
  return a.event.day <= b.toll.lastDay && b.event.day <= a.toll.lastDay;
}

function griefOf(state: ColonyState, event: ColonyEvent, toll: Toll): number {
  if (event.people.length === 1 && event.kind === 'death') return 0;
  // Losing four in a hundred at once is a sad day. Losing a third is the story.
  return Math.min(7, (26 * toll.dead) / Math.max(populationOn(state, event.day - 1), 1));
}

/** How much an event would add to the story besides its dead, before anything else is chosen. */
function worth(record: Reading, event: ColonyEvent, toll: Toll, first: boolean): number {
  const { state } = record;
  let value = [0, 1, 3, 6][event.weight]!;
  const people = Math.max(populationOn(state, event.day - 1), 1);
  value += Math.min(1.5, toll.broken * 0.12);
  if (event.kind === 'shortage' && toll.dead === 0) value -= 2;
  if (event.kind === 'shortage-ended') value -= 1.5;
  if (first && EVENT_TYPES[event.kind].first) value += 1.5;
  if (event.kind === 'death' && event.people.length === 1) {
    const id = event.people[0]!;
    const fame = record.known.get(id);
    if (fame) value += fame.startsWith('the first') ? 5 : 1.5;
  }
  if (event.kind === 'milestone' && /^\d/.test(event.text)) value += 0.5;
  if (event.kind === 'knowledge') value += 1;
  if (event.kind === 'departure') value += Math.min(4, (event.people.length / people) * 14);
  if (EVENT_TYPES[event.kind].machines) value -= 1;
  return value;
}

/** The first reason of an event that has not been told yet, if it is short enough to be read. */
function reasonOf(event: ColonyEvent, told: ReadonlySet<string>): string | null {
  for (const cause of event.causes) {
    if (!('fact' in cause) || told.has(cause.fact)) continue;
    // What follows after the first sentence only adds to it.
    const [short] = /^.*?[.?!](?= |$)/.exec(cause.fact) ?? [cause.fact];
    const text = wordsIn(cause.fact) > LONGEST_REASON ? short : cause.fact;
    if (wordsIn(text) <= LONGEST_REASON && !told.has(text)) return text;
  }
  return null;
}

/**
 * The first event of the kind in the log, which says what in this world does it, and which was too
 * small to be told here. What a visitor did has a reason of its own.
 */
function firstLike(state: ColonyState, event: ColonyEvent): ColonyEvent {
  if (isYours(event)) return event;
  return eventsOf(state, event.kind).find((one) => !isYours(one)) ?? event;
}

/** A sentence for what came of an event, or for why it happened. */
function explain(record: Reading, event: ColonyEvent, toll: Toll, told: Set<string>): string {
  const { state } = record;
  const parts: string[] = [];
  const tell = (reason: string | null): void => {
    if (reason === null) return;
    told.add(reason);
    parts.push(reason);
  };
  // The first of each kind that is told says what in this world does it.
  const { fromTheWorld } = EVENT_TYPES[event.kind];
  const isFirst = fromTheWorld && !told.has(event.kind);
  if (isFirst) tell(reasonOf(firstLike(state, event), told));
  if (fromTheWorld) told.add(event.kind);
  const alone = event.people.length === 1 && (event.kind === 'death' || event.kind === 'birth');
  if (event.kind === 'death' && !alone) {
    // The text of the beat already counts them.
  } else if (event.kind === 'death') {
    const fame = record.known.get(event.people[0]!);
    if (fame)
      parts.push(
        fame.startsWith('the first') ? 'The first child born here.' : 'Once led the council.',
      );
  } else if (toll.dead > 1) {
    const how = toll.cause ? ` ${HOW_THEY_DIE[toll.cause]}` : '';
    parts.push(
      `Before it is over, ${toll.dead} people die${event.kind === 'outbreak' ? '' : how}.`,
    );
  } else if (event.kind === 'outbreak') {
    parts.push(toll.dead === 1 ? 'One person does not recover.' : 'Everyone recovers.');
  } else if (toll.broken > 2 && !/\d/.test(event.text)) {
    parts.push(`${toll.broken} machines and buildings fail.`);
  }
  if (event.kind === 'election') return parts.join(' ');
  if (event.kind !== 'end' && (event.kind === 'milestone' || parts.length === 0))
    tell(reasonOf(event, told));
  if (event.kind === 'death' && !alone) {
    // Back to where it began, unless that has been told already.
    const began = traceCauses(state, event.id).findLast(
      (step) =>
        step.event !== null &&
        step.event !== event.id &&
        event.day - step.day > 40 &&
        !told.has(step.text),
    );
    if (began) {
      const before = event.day - began.day;
      told.add(began.text);
      parts.push(`It began ${spokenDays(before)} earlier. ${began.text}`);
    }
  }
  return parts.join(' ');
}

function sentence(event: ColonyEvent, toll: Toll): string {
  if (event.kind !== 'death' || toll.dead <= event.people.length || !toll.cause) return event.text;
  const days = toll.lastDay - event.day;
  const time = days < 45 ? 'a few weeks' : spokenDays(days);
  return `In ${time}, ${countOf(toll.dead, 'person dies', 'people die')} ${HOW_THEY_DIE[toll.cause]}.`;
}

/**
 * Chooses the moments that tell a run, the earliest first. `founding` says what kind of world they
 * land on. It is the reason that the landing itself cannot name.
 */
export function chooseBeats(state: ColonyState, founding = ''): Beat[] {
  const record = read(state);
  const { end, log } = { end: record.end, log: state.log };
  const seen = new Set<EventKind>();
  const candidates: Candidate[] = [];
  for (const event of log) {
    if (event.day > end) break;
    const famous =
      event.kind === 'death' && event.people.length === 1 && record.known.has(event.people[0]!);
    if (event.weight === 0 && !famous) continue;
    // The change itself is told by whoever tells of both futures.
    if (event.kind === 'intervention' || isYours(event)) continue;
    const toll = tollOf(record, event);
    const first = !seen.has(event.kind);
    seen.add(event.kind);
    const grief = griefOf(state, event, toll);
    candidates.push({ event, toll, grief, value: grief + worth(record, event, toll, first) });
  }
  const landing = candidates.find(({ event }) => event.kind === 'landing');
  const last = candidates.findLast(({ event }) => event.kind === 'end');
  const chosen = [landing, last].filter((one) => one !== undefined);
  const room = Math.round(lerp(4, MOST, clamp(end / (80 * DAYS_PER_YEAR), 0, 1)));
  const apart = (end / (room + 2)) * 0.62;
  /** What a moment would add to those that are chosen already. */
  const adds = (one: Candidate): number => {
    let value = one.value;
    let nearest = Infinity;
    let grieved = false;
    for (const other of chosen) {
      const away = Math.abs(other.event.day - one.event.day);
      nearest = Math.min(nearest, away);
      // The same thing twice says less, and the same words say almost nothing.
      if (other.event.kind === one.event.kind) value -= 1.7;
      if (other.event.text === one.event.text) value -= 2.5;
      // What has been told as the result of another moment is not news.
      const soon = away < 2 * DAYS_PER_YEAR;
      const led = soon && other.toll.dead > 1 && one.event.kind === 'death';
      const leads = soon && one.toll.dead > 1 && other.event.kind === 'death';
      if (led) value -= 6;
      if (leads) value -= 6;
      if (!led && !leads && !grieved && sameDead(one, other)) {
        value -= 0.7 * one.grief;
        grieved = true;
      }
    }
    // Moments need room between them, though what matters most may come at once.
    if (nearest < 0.25 * DAYS_PER_YEAR) return -Infinity;
    value -= 6 * clamp(1 - nearest / apart, 0, 1);
    // A long silence is worth filling.
    return value + 1.5 * clamp(nearest / apart - 1, 0, 1.5);
  };
  const add = (from: number, to: number, least: number): boolean => {
    let best: Candidate | null = null;
    let most = least;
    for (const one of candidates) {
      if (one.event.day <= from || one.event.day >= to || chosen.includes(one)) continue;
      const value = adds(one);
      if (value <= most) continue;
      most = value;
      best = one;
    }
    if (best) chosen.push(best);
    return best !== null;
  };
  while (chosen.length < room + 2) if (!add(-1, end + 1, 0.6)) break;
  chosen.sort((a, b) => a.event.day - b.event.day);
  // Nobody should watch a third of the story without a word, if there is anything to say.
  const gap = Math.max(LONGEST_SILENCE * end, 8 * DAYS_PER_YEAR);
  for (const [i, { event }] of [...chosen.entries()].slice(1)) {
    const before = chosen[i - 1]!.event.day;
    const margin = 0.2 * (event.day - before);
    if (event.day - before > gap) add(before + margin, event.day - margin, -4);
  }
  const told = new Set<string>();
  return chosen
    .sort((a, b) => a.event.day - b.event.day || a.event.id - b.event.id)
    .map((one, i): Beat => {
      const { event, toll } = one;
      // The dead are counted once: where they die, or else at the last moment that led to nearly
      // all of them.
      const counted = chosen.some((other, k) => {
        if (k === i || !sameDead(one, other)) return false;
        if (other.event.kind === 'death') return k > i;
        if (event.kind === 'death') return false;
        const nearly = 0.9 * toll.dead;
        return k > i ? other.toll.dead >= nearly : 0.9 * other.toll.dead > toll.dead;
      });
      const text = sentence(event, toll);
      const after =
        event.kind === 'landing'
          ? founding
          : explain(record, event, counted ? { ...toll, dead: 0 } : toll, told);
      told.add(event.text);
      const span = event.kind === 'end' ? 0 : clamp(toll.lastDay - event.day, 30, 240);
      return { day: event.day, event: event.id, text, after, weight: event.weight, span };
    });
}

const lower = (text: string): string => text[0]!.toLowerCase() + text.slice(1);

/** The change itself, as the first moment that only one of the two futures has. */
function changeOf(now: ColonyState, { intervention, label }: Question): Beat {
  const event = now.log.find((one) => one.day === intervention.day && isYours(one));
  return {
    day: intervention.day,
    event: null,
    text:
      event?.text ??
      (intervention.kind === 'other-luck'
        ? 'From here on, chance falls out differently.'
        : 'This time, the day passes like any other.'),
    after: '',
    weight: 2,
    span: 30,
    future: lower(label),
  };
}

/** Tells two futures of one colony side by side: what they share, and what only one of them has. */
export function tellBoth(
  was: ColonyState,
  now: ColonyState,
  question: Question,
  founding = '',
): Beat[] {
  const before = chooseBeats(was, founding).filter(({ day }) => day <= question.day);
  const own = (state: ColonyState, other: ColonyState, future: string): Beat[] =>
    chooseBeats(state)
      .filter(({ day }) => day > question.day)
      .map((beat) => {
        const event = beat.event === null ? undefined : state.log[beat.event];
        const both = event !== undefined && hasTwin(event, other, DAYS_PER_YEAR / 2);
        // What came of it belongs to one future, even where the event itself does not.
        return both ? { ...beat, after: '', future: 'in both' } : { ...beat, future };
      });
  const after = own(was, now, 'as it was');
  for (const beat of own(now, was, lower(question.label))) {
    const known = after.some(
      ({ text, day }) => text === beat.text && Math.abs(day - beat.day) < 90,
    );
    if (!known) after.push(beat);
  }
  return [...before, changeOf(now, question), ...after].sort((a, b) => a.day - b.day);
}

/** Seconds that the years between the moments take, all together. */
const TRAVEL_SECONDS = 24;
/**
 * After the landing, time gathers speed, or else whoever has just met somebody would see them nine
 * years older within two seconds. Each entry is a number of years and the seconds for them.
 */
const FIRST_YEARS: readonly (readonly [years: number, seconds: number])[] = [
  [3, 3],
  [6, 3],
];
/** Seconds that the ruins are watched after the end. */
const AFTERMATH_SECONDS = 9;
/** Words that a calm reader takes in per second. */
const WORDS_PER_SECOND = 3.8;

function wordsIn(text: string): number {
  return text === '' ? 0 : text.split(' ').length;
}

/**
 * The order of time in which a run is shown: slow at each moment, and fast in between. Two
 * futures that are told side by side share one time.
 */
export class Telling {
  readonly beats: readonly Beat[];
  /** Points on the way, each a time in seconds and the day that it shows. */
  private readonly points: { at: number; day: number }[] = [{ at: 0, day: 0 }];

  constructor(states: readonly ColonyState[], beats: readonly Beat[]) {
    this.beats = beats;
    const last = Math.max(...states.map(lastDayOf));
    const ends = states.map(endOf);
    // The story goes on for as long as people live in one of the futures.
    const end = ends.reduce((a, b) => (a === null || b === null ? null : Math.max(a, b)));
    const years = last / DAYS_PER_YEAR;
    let travel = TRAVEL_SECONDS * clamp(years / 70, 0.4, 1);
    // Where many people are about to die, a day takes longer.
    const step = 60;
    const slow: number[] = [0];
    for (let day = 0; day < last; day += step)
      slow.push(slow.at(-1)! + Math.max(...states.map((state) => 1 / paceAt(state, day))));
    const passed = (day: number): number => {
      const i = Math.min(slow.length - 2, Math.floor(day / step));
      return lerp(slow[i]!, slow[i + 1]!, clamp(day / step - i, 0, 1));
    };
    const whole = passed(end ?? last);
    let { at, day } = this.points[0]!;
    const add = (seconds: number, to: number): void => {
      at += seconds;
      day = to;
      this.points.push({ at, day });
    };
    for (const [i, beat] of beats.entries()) {
      for (const [spell, seconds] of i === 1 ? FIRST_YEARS : []) {
        const share = Math.min(1, (beat.day - day) / (spell * DAYS_PER_YEAR));
        if (share <= 0) break;
        add(seconds * share, day + share * spell * DAYS_PER_YEAR);
        // The later years give back half of it, so that the whole story takes hardly longer.
        travel -= (seconds * share) / 2;
      }
      if (beat.day > day)
        add(Math.max(0.8, (travel * (passed(beat.day) - passed(day))) / whole), beat.day);
      const next = beats[i + 1]?.day ?? last;
      const words = wordsIn(beat.text) + wordsIn(beat.after);
      add(1 + words / WORDS_PER_SECOND, Math.min(beat.day + beat.span, lerp(beat.day, next, 0.6)));
    }
    if (day < last) add(end === null ? 2 : AFTERMATH_SECONDS, last);
  }

  get seconds(): number {
    return this.points.at(-1)!.at;
  }

  dayAt(seconds: number): number {
    // Time speeds up and slows down over most of a second, not from one frame to the next.
    let sum = 0;
    for (const early of [-0.4, -0.2, 0, 0.2, 0.4])
      sum += along(this.points, 'at', 'day', clamp(seconds + early, 0, this.seconds));
    return seconds >= this.seconds ? this.points.at(-1)!.day : sum / 5;
  }

  secondsAt(day: number): number {
    return along(this.points, 'day', 'at', day);
  }

  /** The time at which a moment that is told on this day has been read. */
  afterReading(day: number): number {
    const start = this.points.findLastIndex((point) => point.day <= day);
    return this.points[Math.min(start + 1, this.points.length - 1)]!.at;
  }
}

function along<A extends string, B extends string>(
  points: readonly Record<A | B, number>[],
  from: A,
  to: B,
  value: number,
): number {
  for (let i = 1; i < points.length; i += 1) {
    const a = points[i - 1]!;
    const b = points[i]!;
    if (value > b[from]) continue;
    const share = b[from] > a[from] ? clamp((value - a[from]) / (b[from] - a[from]), 0, 1) : 0;
    return lerp(a[to], b[to], share);
  }
  return points.at(-1)![to];
}

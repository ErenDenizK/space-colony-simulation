/**
 * Says how two futures of one colony differ, and where they part.
 *
 * Both futures follow the same dice, so whatever differs is a consequence of the change. What
 * is said here comes from the two records. A single pair can still mislead, because a small
 * change may lead to another roll of the dice at a bad moment. So the same question is asked
 * again under other lucks, and `judgeLucks` says what those have in common.
 */

import { log } from '../math.ts';
import { countOf, spokenDays } from './colony.ts';
import type { Question } from './questions.ts';
import { YOURS } from './systems/interventions.ts';
import type { Report } from './report.ts';
import { DAYS_PER_YEAR, type ColonyEvent, type ColonyState, type Sample } from './types.ts';

export interface Future {
  state: ColonyState;
  report: Report;
}

export interface Comparison {
  headline: string;
  /** What became of both, what one had that the other lacked, and where they part. */
  sentences: string[];
  /** The day of the first step on the way to the end that only one future took. */
  partingDay: number | null;
}

/** How one of many futures ended. */
export interface Fate {
  day: number;
  alive: boolean;
  people: number;
}

/** The same question under other luck: as it was, and with the change. */
export interface Trial {
  luck: number;
  was: Fate;
  now: Fate;
}

/** Days within which the same thing in both futures counts as one thing. */
const TOGETHER_DAYS = 2 * DAYS_PER_YEAR;

const yearOf = (day: number): number => Math.floor(day / DAYS_PER_YEAR);
const lower = (text: string): string => text[0]!.toLowerCase() + text.slice(1);
const plain = (text: string): string => text.replace(/\d+/g, '#');

export function fateOf({ outcome, people, clock }: ColonyState): Fate {
  return {
    day: outcome?.day ?? clock.day,
    alive: outcome === null || outcome.kind === 'alive',
    people: people.filter((person) => person.end === null).length,
  };
}

/** Whether the same thing happens in another future at about the same time. */
export function hasTwin(event: ColonyEvent, other: ColonyState, within = TOGETHER_DAYS): boolean {
  return other.log.some(
    (twin) =>
      twin.kind === event.kind &&
      Math.abs(twin.day - event.day) < within &&
      plain(twin.text) === plain(event.text),
  );
}

/** Whether an event is the change itself. Nobody has to be told that it never happened before. */
function isYours({ causes }: ColonyEvent): boolean {
  return causes.some((cause) => 'fact' in cause && cause.fact === YOURS);
}

/** The first step on the way to an end that the other future did not take. */
function findParting(ended: Future, other: Future, since: number): ColonyEvent | null {
  for (const step of [...ended.report.chain].reverse()) {
    const event = step.event === null ? undefined : ended.state.log[step.event];
    if (!event || event.day <= since || isYours(event)) continue;
    if (!hasTwin(event, other.state)) return event;
  }
  return null;
}

/** Stores that can be compared in one sentence. */
const STORES: readonly {
  read: (sample: Sample) => number;
  /** Differences below this do not matter. */
  least: number;
  say: (more: number, less: number, year: number) => string;
}[] = [
  {
    read: (sample) => sample.partsKilograms / 1000,
    least: 6,
    say: (now, was, year) =>
      `In year ${year} there were ${Math.round(now)} tonnes of spare parts instead of ${Math.round(was)}.`,
  },
  {
    read: (sample) => sample.electronicsKilograms / 1000,
    least: 1,
    say: (now, was, year) =>
      `In year ${year} there were ${now.toFixed(1)} tonnes of electronics instead of ${was.toFixed(1)}.`,
  },
  {
    read: (sample) => Math.min(sample.foodDays, 1500),
    least: 120,
    say: (now, was, year) =>
      `In year ${year} there was food for ${spokenDays(now)} instead of ${spokenDays(was)}.`,
  },
];

/** The store that differs most in the years before a day. */
function widestGap(was: ColonyState, now: ColonyState, from: number, to: number): string {
  let best = '';
  let widest = log(1.8);
  for (const sample of was.history) {
    if (sample.day <= from + DAYS_PER_YEAR || sample.day > to) continue;
    const twin = now.history.find(({ day }) => day === sample.day);
    if (!twin) continue;
    for (const { read, least, say } of STORES) {
      const [a, b] = [read(sample), read(twin)];
      if (Math.abs(a - b) < least) continue;
      const gap = Math.abs(log((b + least * 0.2) / (a + least * 0.2)));
      if (gap <= widest) continue;
      widest = gap;
      best = say(b, a, yearOf(sample.day));
    }
  }
  return best;
}

function becameOf(fate: Fate, { state }: Future): string {
  if (fate.alive) return `${countOf(fate.people, 'person lives', 'people live')} there at the end`;
  const how = state.outcome?.kind === 'abandoned' ? 'everyone leaves' : 'nobody is left';
  return `${how} in year ${yearOf(fate.day)}`;
}

/** Tells one pair of futures: as it was, and as it would have been. */
export function compareFutures(was: Future, now: Future, { label, day }: Question): Comparison {
  const [before, after] = [fateOf(was.state), fateOf(now.state)];
  // The next sentence names both years, so the headline has to be their difference.
  const years = yearOf(after.day) - yearOf(before.day);
  const longer = `${Math.abs(years)} ${Math.abs(years) === 1 ? 'year' : 'years'}`;
  const headline =
    before.alive && after.alive
      ? `${label}, they hold on as well.`
      : after.alive
        ? `${label}, they hold on.`
        : before.alive
          ? `${label}, they do not hold on.`
          : years >= 1
            ? `${label}, it lasts ${longer} longer.`
            : years <= -1
              ? `${label}, it ends ${longer} sooner.`
              : `${label}, it ends just the same.`;
  const sentences = [`As it was, ${becameOf(before, was)}. ${label}, ${becameOf(after, now)}.`];
  // The trail of the future that ended first shows where the other one went elsewhere.
  const same = before.alive && after.alive;
  const wasFirst = !before.alive && (after.alive || before.day <= after.day);
  const parting = same ? null : wasFirst ? findParting(was, now, day) : findParting(now, was, day);
  const until = parting?.day ?? Math.min(before.day, after.day);
  const gap = widestGap(was.state, now.state, day, until);
  if (gap) sentences.push(gap);
  if (parting) {
    const [here, there] = wasFirst ? ['As it was', lower(label)] : [label, 'as it was'];
    sentences.push(
      `The change in year ${yearOf(day)} first shows in year ${yearOf(parting.day)}. ${here}: “${parting.text}” That never happens ${there}.`,
    );
  }
  return { headline, sentences, partingDay: parting?.day ?? null };
}

/** The chance that a fair coin splits this unevenly or more, for pairs that differ. */
function signTest(better: number, worse: number): number {
  const n = better + worse;
  if (n === 0) return 1;
  let ways = 1;
  let uneven = 0;
  let all = 0;
  for (let k = 0; k <= n; k += 1) {
    if (Math.min(k, n - k) <= Math.min(better, worse)) uneven += ways;
    all += ways;
    ways = (ways * (n - k)) / (k + 1);
  }
  return uneven / all;
}

/** Says how often luck alone would have brought them through. */
export function judgeLuck(trials: readonly Trial[]): string {
  const alive = trials.filter((trial) => trial.was.alive).length;
  const share = alive / Math.max(1, trials.length);
  if (share === 0) return 'Luck alone never saves them.';
  if (share === 1) return 'They hold on, whatever luck brings.';
  if (share < 0.25) return 'It would have taken great luck to hold on.';
  if (share > 0.75) return 'It would have taken very bad luck to end this.';
  return 'From this year on, it was a toss-up.';
}

/** Says what many lucks have in common, and whether the one pair that was shown is typical. */
export function judgeLucks(trials: readonly Trial[], shown: Trial, label: string): string {
  const n = trials.length;
  const was = trials.filter((trial) => trial.was.alive).length;
  const now = trials.filter((trial) => trial.now.alive).length;
  const better = trials.filter((trial) => trial.now.alive && !trial.was.alive).length;
  const worse = trials.filter((trial) => trial.was.alive && !trial.now.alive).length;
  const change = lower(label);
  if (signTest(better, worse) < 0.05) {
    const helps = better > worse;
    const agrees = helps
      ? shown.now.alive || !shown.was.alive
      : !shown.now.alive || shown.was.alive;
    const verdict = helps
      ? 'So it was not only luck. It would have helped.'
      : 'So it was not only luck. It would have made things worse.';
    return agrees ? verdict : `${verdict} The pair that you saw is an exception.`;
  }
  const spans = trials
    .filter((trial) => !trial.was.alive && !trial.now.alive)
    .map((trial) => (trial.now.day - trial.was.day) / DAYS_PER_YEAR)
    .sort((a, b) => a - b);
  const middle = Math.round(spans[Math.floor(spans.length / 2)] ?? 0);
  if (was === 0 && now === 0) {
    const later = spans.filter((span) => span > 0.5).length;
    const sooner = spans.filter((span) => span < -0.5).length;
    return signTest(later, sooner) < 0.05 && Math.abs(middle) >= 2
      ? `Nothing saves them, but ${change} most of them last ${Math.abs(middle)} years ${middle > 0 ? 'longer' : 'less long'}.`
      : 'Nothing saves them, neither this nor luck.';
  }
  if (was === n && now === n) return 'They hold on either way. It was never close.';
  return 'Too close to call. Luck decides more here than this one change.';
}

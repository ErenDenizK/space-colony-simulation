/**
 * Says in plain words what decided an end. A reader gets counted towns and never a share, a range,
 * or an error. What is too close to call is called that.
 */

import { listOf, spokenDays } from './colony.ts';
import {
  LONGER_DAYS,
  LOST,
  lostOn,
  oddsOf,
  SAFE,
  shareOf,
  whatDecided,
  type Chance,
  type Findings,
  type TriedCause,
  type TriedLanding,
} from './causes.ts';
import type { Phase } from './inquiry.ts';
import type { Life } from './second-lives.ts';
import { DAYS_PER_YEAR, type DeathCause } from './types.ts';

/** Whoever has lived this long was not lost on the first day, however few such towns go on. */
const LONG_DAYS = 25 * DAYS_PER_YEAR;

/** The town that is asked about. */
export interface Ended {
  readonly name: string;
  /** The day of its end. */
  readonly day: number;
}

/** An event that decided an end, and what came of taking it out. */
export interface Turn {
  readonly year: number;
  readonly text: string;
  readonly counts: string;
}

export interface Told {
  /** What stands in place of "Nobody knows yet". */
  readonly headline: string;
  readonly lines: (string | Turn)[];
}

const yearOf = (day: number): number => Math.floor(day / DAYS_PER_YEAR);

const NUMBERS =
  'none one two three four five six seven eight nine ten eleven twelve thirteen fourteen fifteen sixteen seventeen eighteen nineteen twenty'.split(
    ' ',
  );
/** A small number in the middle of a sentence, and any up to twenty at its beginning. */
const inWords = (count: number): string => (count <= 12 ? NUMBERS[count]! : String(count));
function first(count: number): string {
  const word = NUMBERS[count] ?? String(count);
  return `${word[0]!.toUpperCase()}${word.slice(1)}`;
}

/** What it was that ended a town. */
const ENDED_WHEN: Readonly<Record<DeathCause | 'left', string>> = {
  left: 'everyone went home',
  'old age': 'the last people died of old age',
  illness: 'illness took the last people',
  cancer: 'cancer took the last people',
  accident: 'the last people died at work',
  hunger: 'the food ran out',
  thirst: 'the water ran out',
  suffocation: 'the air ran out',
  cold: 'the last people froze',
  heat: 'the heat took the last people',
  decompression: 'the walls lost their air',
  radiation: 'radiation took the last people',
  impact: 'a falling rock took the last people',
  fire: 'fire took the last people',
  drowning: 'the last raft went down',
  'the fall of the platform': 'the platform fell',
};

/** What ended those lives that did not go on, the most common first. */
function endsOf(lives: readonly Life[]): { when: string; count: number; year: number }[] {
  const days = new Map<string, number[]>();
  for (const { end, day } of lives)
    if (end !== null) days.set(ENDED_WHEN[end], [...(days.get(ENDED_WHEN[end]) ?? []), day]);
  return [...days]
    .map(([when, all]) => ({
      when,
      count: all.length,
      year: yearOf(all.sort((a, b) => a - b)[all.length >> 1]!),
    }))
    .sort((a, b) => b.count - a.count);
}

/** "Fourteen ended when everyone went home, around year 40, and six when the food ran out." */
function tellEnds(lives: readonly Life[]): string {
  const [most, next] = endsOf(lives);
  if (!most) return '';
  const { length } = lives;
  const who = most.count === length ? `All ${length}` : first(most.count);
  const about = most.count === 1 ? 'in' : 'around';
  // Two numbers that stand together are written the same way.
  const other = next && (most.count > 20 ? String(next.count) : inWords(next.count));
  const rest = next ? `, and ${other} when ${next.when}` : '';
  return `${who} ended when ${most.when}, ${about} year ${most.year}${rest}.`;
}

/** "Three of 20 such towns held on. Without the fever, 18 did." */
function tellBoth(label: string, was: readonly Life[], now: readonly Life[], start = ''): string {
  const [before, after] = [oddsOf(was), oddsOf(now)];
  const then =
    before.livedOn === after.livedOn
      ? before.livedOn === 0
        ? 'none did either'
        : 'just as many did'
      : `${after.livedOn === 0 ? 'none' : after.livedOn === 1 ? 'one' : after.livedOn} did`;
  const many = start ? `${start} ${inWords(before.livedOn)}` : first(before.livedOn);
  return `${many} of ${before.of}${start ? '' : ' such towns'} held on. ${label}, ${then}.`;
}

/** What a page about an end begins with, as long as nobody has lived the past again. */
export const sayUnsolved = ({ name }: Pick<Ended, 'name'>): string =>
  `Nobody knows yet why ${name} ended.`;

/** What it means to hold on. Whoever reads a number has to be able to look it up. */
export function whatHoldingOnMeans({ name, day }: Ended): string {
  return `To hold on is to live ${spokenDays(LONGER_DAYS)} longer than ${name} did, to year ${yearOf(day + LONGER_DAYS)}.`;
}

/** What the tried lives of one event mean, in one short sentence. */
function verdictOn({ verdict, undoing, was }: TriedCause): string {
  const { isGift } = undoing;
  const share = shareOf(was);
  switch (verdict) {
    case 'decided':
      return isGift ? 'Yes, it would have.' : 'It made the difference.';
    case 'part':
      return isGift ? 'It would have helped, but not enough.' : 'It had a part in the end.';
    case 'nothing':
      if (share <= LOST) return isGift ? 'No, that came too late.' : 'No. They were lost already.';
      return share >= SAFE
        ? 'No. The town could have got over it.'
        : 'No. It changed hardly anything.';
    case 'open':
      return 'Too close to call.';
  }
}

/** Everything about one event that somebody has pointed at, once enough lives are lived. */
export function sayCause(cause: TriedCause, { name, day }: Ended): string[] {
  const { was, now, undoing, verdict } = cause;
  const lived = day - undoing.until;
  const isLost = verdict === 'nothing' && shareOf(was) <= LOST;
  const isSafe = verdict === 'nothing' && shareOf(was) >= SAFE;
  return [
    verdictOn(cause),
    tellBoth(undoing.label, was, now),
    // Whoever hears that it changed nothing wants to know what did it instead.
    verdict !== 'decided' && !isSafe && tellEnds(now),
    isLost &&
      lived >= DAYS_PER_YEAR &&
      `And yet ${name} went on living for ${spokenDays(lived)} after that day.`,
    isSafe && 'Whatever ended the town came later.',
  ].filter((line): line is string => Boolean(line));
}

/** One line for a step of the trail that the search has tried by itself. */
export function sayCauseInShort(cause: TriedCause): string {
  return `${verdictOn(cause)} ${tellBoth(cause.undoing.label, cause.was, cause.now)}`;
}

/** "With twice the cargo, 17 of 20 did." Or that nothing of the kind would have helped. */
function tellLandings(landings: readonly TriedLanding[], isDone: boolean): string[] {
  const saves = landings.filter(({ verdict }) => verdict === 'decided');
  if (saves.length > 0)
    return saves.slice(0, 2).map(({ label, now }) => {
      const { livedOn, of } = oddsOf(now);
      return `${label}, ${livedOn} of ${of} held on.`;
    });
  if (!isDone || landings.length === 0) return [];
  const tried = landings.map(({ label }) => label.replace('With ', ''));
  return [`We also landed them with ${listOf(tried)}. None of it was enough.`];
}

/** How long a town that was lost went on living. */
function tellRest({ name, day }: Ended, lost: number): string[] {
  const lived = day - lost;
  return lived < 2 * DAYS_PER_YEAR
    ? []
    : [`${name} went on living for ${spokenDays(lived)} after that.`];
}

/**
 * The answer to the question what decided the end of a town. While the search goes on, the headline
 * is empty until nothing can take it back.
 */
export function sayFindings(findings: Findings, town: Ended, isDone: boolean): Told {
  const { name } = town;
  const answer = whatDecided(findings, isDone);
  switch (answer.kind) {
    case 'landing': {
      const { lives } = answer.chance;
      const [most] = endsOf(lives);
      const isBetter = most && most.year < yearOf(town.day) * 0.7;
      const isLong = town.day >= LONG_DAYS;
      const lived =
        town.day >= DAYS_PER_YEAR &&
        ` ${name} ${isLong ? 'itself lived' : 'went on living'} for ${spokenDays(town.day)}`;
      return {
        headline: !isDone
          ? ''
          : isLong
            ? `Few towns like ${name} last much longer.`
            : shareOf(lives) <= LOST
              ? `${name} was lost on the day it landed.`
              : `${name} never had much of a chance.`,
        lines: [
          tellBeginning(answer.chance),
          `${tellEnds(lives)}${lived ? `${lived}${isBetter ? ', so its people did better than most.' : isLong ? '.' : ' all the same.'}` : ''}`,
          ...tellLandings(answer.saves.length > 0 ? answer.saves : findings.landings, isDone),
        ],
      };
    }
    case 'event': {
      const lost = lostOn(findings.chances);
      const known = answer.causes.slice(0, 3);
      return {
        headline: !isDone
          ? ''
          : lost === null
            ? `${name} could have held on.`
            : `${name} was lost in year ${yearOf(lost)}.`,
        lines: [
          tellBeginning(answer.chance),
          known.length > 1 &&
            `${known.length === 2 ? 'Two' : 'Three'} things decided it. Take one of them away, and far more of these towns hold on.`,
          ...known.map(({ event, was, now, undoing }) => ({
            year: yearOf(event.day),
            text: event.text,
            counts: tellBoth(undoing.label, was, now, 'After that,'),
          })),
          ...(isDone && lost !== null ? tellRest(town, lost) : []),
        ].filter((line): line is string | Turn => Boolean(line)),
      };
    }
    case 'slowly': {
      const { from, to } = answer;
      const isSudden = to.day - from.day < 2 * DAYS_PER_YEAR;
      const [then, later] = [oddsOf(from.lives), oddsOf(to.lives)];
      const since = from.day === 0 ? 'On the day of the landing' : `In year ${yearOf(from.day)}`;
      const until = isSudden
        ? `${spokenDays(to.day - from.day)} later`
        : `In year ${yearOf(to.day)}`;
      const few = later.livedOn === 0 ? 'none' : `only ${inWords(later.livedOn)}`;
      return {
        headline: isSudden
          ? `${name} was lost in year ${yearOf(to.day)}, and we cannot say to what.`
          : `${name} was lost little by little.`,
        lines: [
          `${since}, ${then.livedOn} of ${then.of} such towns still held on. ${until}, ${few}${later.of === then.of ? '' : ` of ${later.of}`} did.`,
          'Nothing that we took out of the time between brings that back.',
          tellEnds(to.lives),
          ...tellRest(town, to.day),
        ],
      };
    }
    case 'luck':
      return {
        headline: 'It hung on luck.',
        lines: [
          `${tellBeginning(answer.chance)} It was the same place and the same ship each time.`,
          `Nothing that we took out of its past changes that much. ${tellEnds(answer.chance.lives)}`,
        ],
      };
    case 'open':
      return isDone
        ? {
            headline: `Nobody can say why ${name} ended.`,
            lines: [
              ...findings.chances.slice(0, 1).map(tellBeginning),
              'Nothing that we took out of its past makes a clear difference.',
            ],
          }
        : { headline: '', lines: [] };
  }
}

function tellBeginning({ lives }: Chance): string {
  const { livedOn, of } = oddsOf(lives);
  return `We let ${of} such towns land, each with other luck. ${first(livedOn)} held on.`;
}

/** What the search does just now, so that whoever waits has something to read. */
export function sayPhase(phase: Phase, { chances }: Findings): string {
  const [landing] = chances;
  switch (phase.kind) {
    case 'landing':
      return 'The same town lands twenty times, each time with other luck.';
    case 'other landings':
      return 'Now it lands with more cargo, and with more or fewer people.';
    case 'years':
      return `${landing ? `${first(oddsOf(landing.lives).livedOn)} of ${landing.lives.length} held on, so it was not lost at the landing. ` : ''}Now they start again from year ${yearOf(phase.from)}.`;
    case 'event':
      return `Now one thing after another is taken out of the past. ${phase.undoing.question}`;
  }
}

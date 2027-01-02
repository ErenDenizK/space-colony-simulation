/**
 * Who was last in a town that ended, in which house, and the way back from there to where it could
 * still have turned. Every word comes from the record or from lives that have been lived.
 */

import type { Findings, TriedCause } from '../core/colony/causes.ts';
import { LONGER_DAYS, oddsOf, shareOf, whatDecided } from '../core/colony/causes.ts';
import { currentHome, listOf, spokenDays, structureName } from '../core/colony/colony.ts';
import { HOW_THEY_DIE, waveOf, type Report } from '../core/colony/report.ts';
import { wordFor } from '../core/colony/ties.ts';
import {
  DAYS_PER_YEAR,
  type ColonyState,
  type DeathCause,
  type Person,
} from '../core/colony/types.ts';

/** Whoever was there on the last day. */
export interface LastLamp {
  readonly day: number;
  /** The one whose house is the last lamp: of several, the oldest. */
  readonly who: Person;
  /** The house of that person, or null for somebody without one. */
  readonly house: number | null;
  readonly title: string;
  readonly lines: readonly string[];
}

/** One stop on the way back. */
export interface Stop {
  readonly day: number;
  readonly text: string;
  /** Null for what only held then, and for the landing. */
  readonly event: number | null;
}

/** Where the way back ends: the last moment at which the end was still open. */
export interface Turn extends Stop {
  /** What this stop means, above its text. */
  readonly head: string;
  /** What the lives that were lived again say about it. */
  readonly counts: readonly string[];
}

export interface WayBack {
  /** From the end back to the turn. */
  readonly stops: readonly Stop[];
  /** Stops in the middle that are left out. */
  readonly skipped: number;
  /** Null as long as nobody knows it. */
  readonly turn: Turn | null;
  /** Earlier moments that decided it as well, the latest first. */
  readonly earlier: readonly Turn[];
}

/** So many stops stand between the end and the turn. Longer ways lose their middle. */
const STOPS = 4;
/** It could still turn where at least this share of such towns live on without what happened. */
const TURNS = 0.5;
/** As many of the last ones are named one by one. */
const NAMED = 3;
/** Whoever has lived this long was not lost on the first day, however few such towns go on. */
const LONG_DAYS = 25 * DAYS_PER_YEAR;

const yearOf = (day: number): number => Math.floor(day / DAYS_PER_YEAR);
const firstName = ({ name }: Person): string => name.split(' ')[0]!;

/** "at 44", or what one says of a baby. */
function at(person: Person): string {
  const age = yearOf(person.end!.day - person.bornDay);
  return age < 1 ? 'before the first birthday' : `at ${age}`;
}

/** Causes whose words tell of something that happens, and so need another tense here. */
const THEN: Partial<Record<DeathCause, string>> = {
  suffocation: 'when the air ran out',
  decompression: 'behind walls that lost their air',
  drowning: 'when the raft went down',
  'the fall of the platform': 'when the platform fell',
};

/** What came over somebody on the last day. */
function fateOf(person: Person): string {
  const { kind, cause } = person.end!;
  return kind === 'left'
    ? `went home ${at(person)}`
    : `died ${at(person)} ${THEN[cause!] ?? HOW_THEY_DIE[cause!]}`;
}

/** Nobody moves after their last day, so the last house of a person is the one of that day. */
const houseOf = (state: ColonyState, person: Person): string | null => {
  const house = currentHome(person);
  return house === null ? null : structureName(state.structures[house]!);
};

/** Whether the house of somebody still stood and worked on the last day. Otherwise no lamp was there. */
const hasLamp = (state: ColonyState, person: Person): boolean => {
  const house = currentHome(person);
  return house !== null && state.structures[house]!.status === 'working';
};

/** Who was there on the last day, or null where nobody has ended anything. */
export function lastLampOf(state: ColonyState): LastLamp | null {
  const { outcome, people } = state;
  if (!outcome || outcome.kind === 'alive') return null;
  const { day } = outcome;
  const last = people
    .filter(({ end }) => end?.day === day)
    .sort((a, b) => a.bornDay - b.bornDay || a.id - b.id);
  const [who] = last;
  if (!who) return null;
  const lines = last.length === 1 ? tellOne(state, who, day) : tellSeveral(state, last);
  return { day, who, house: currentHome(who), ...lines };
}

function tellOne(state: ColonyState, who: Person, day: number): Pick<LastLamp, 'title' | 'lines'> {
  const house = houseOf(state, who);
  const first = firstName(who);
  const where = !house
    ? `${first} had no house any more.`
    : hasLamp(state, who)
      ? `The last lamp was in ${house}.`
      : `${first}’s last house was ${house}, which ${state.structures[currentHome(who)!]!.status === 'ruined' ? 'was in ruins by then' : 'no longer worked'}.`;
  return {
    title: `${who.name} was the last.`,
    lines: [
      `${first} ${fateOf(who)}${who.bornHere ? ', and was born there' : ''}. ${where}`,
      tellBefore(state, who, day),
    ].filter(Boolean),
  };
}

/** Who was the last but one, and how long the last one was alone. */
function tellBefore(state: ColonyState, who: Person, day: number): string {
  const gone = state.people.filter(({ end, id }) => end && id !== who.id);
  const last = Math.max(0, ...gone.map(({ end }) => end!.day));
  const before = gone.filter(({ end }) => end!.day === last);
  const [one] = before;
  if (!one) return '';
  const alone = `${firstName(who)} was alone there for the last ${spokenDays(day - last)}`;
  if (before.length > 1) return `${alone}.`;
  const isQuarrel = who.quarrels.some((id) => one.quarrels.includes(id));
  const word = isQuarrel ? '' : wordFor(who, one);
  const name = word ? `${one.name}, ${firstName(who)}’s ${word},` : one.name;
  return `${alone}, after ${name} ${one.end!.kind === 'left' ? 'had gone home' : 'had died'}.`;
}

function tellSeveral(
  state: ColonyState,
  last: readonly Person[],
): Pick<LastLamp, 'title' | 'lines'> {
  const [who] = last as [Person];
  const isLeaving = last.every(({ end }) => end!.kind === 'left');
  const isDying = last.every(({ end }) => end!.kind === 'died');
  if (last.length > NAMED) {
    const house = houseOf(state, who);
    const home = house ? `, and lived in ${house}` : '';
    return {
      title: isLeaving
        ? `${who.name} was among the last, who left together.`
        : `${who.name} was among the last.`,
      lines: [
        isLeaving
          ? `The last ${last.length} went home on the same ship. ${who.name} was the oldest of them, ${at(who)}${home}.`
          : `The last ${last.length} ${isDying ? 'died' : 'were gone'} within ten days. ${who.name} was the oldest of them, ${at(who)}${home}.`,
      ],
    };
  }
  const houses = last.map((person) => houseOf(state, person));
  const isShared = houses.every((house) => house === houses[0]);
  const isLit = last.every((person) => currentHome(person) === null || hasLamp(state, person));
  const where = isShared
    ? houses[0]
      ? isLit
        ? `The last lamp was theirs, in ${houses[0]}.`
        : `They lived in ${houses[0]}.`
      : 'They had no house any more.'
    : `${isLit ? 'The last lamps' : 'They lived apart'}: ${listOf(
        last.map(
          (person, i) =>
            `${firstName(person)}${isLit ? '’s' : ''} in ${houses[i] ?? 'no house of their own'}`,
        ),
      )}.`;
  return {
    title: `${listOf(last.map(({ name }) => name))} were the last.`,
    lines: [
      `${isLeaving ? 'They left on the same ship.' : `They ${isDying ? 'died' : 'were gone'} within the same ten days.`} ${listOf(last.map((person) => `${firstName(person)} ${fateOf(person)}`))}.`,
      where,
    ],
  };
}

// ---------------------------------------------------------------------------
// The way back

const longer = spokenDays(LONGER_DAYS);
const few = (count: number): string => (count === 0 ? 'none' : count === 1 ? 'one' : `${count}`);

/** "Without the storm, 18 of 20 such towns lived 10 years longer. With it, 3 did." */
function countsOf({ undoing, was, now }: TriedCause, name: string): string {
  const [before, after] = [oddsOf(was), oddsOf(now)];
  return `${undoing.label}, ${after.livedOn} of ${after.of} such towns lived ${longer} longer than ${name} did. As it was, ${few(before.livedOn)} did.`;
}

/** An event as it is taken out: with all machines, or all deaths of a year, that go with it. */
function whatWasTaken(state: ColonyState, { event, undoing }: TriedCause): string {
  const { length } = undoing.intervention.people ?? [];
  const cause = state.people[event.people[0] ?? -1]?.end?.cause;
  return event.kind === 'death' && cause && length > event.people.length
    ? `Within a year, ${length} people die ${HOW_THEY_DIE[cause]}.`
    : waveOf(state, event);
}

const turnOf = (state: ColonyState, cause: TriedCause, head: string, name: string): Turn => ({
  day: cause.event.day,
  text: whatWasTaken(state, cause),
  event: cause.event.id,
  head,
  counts: [countsOf(cause, name)],
});

/**
 * The way from the end back to the last moment at which it could still have turned. `findings` are
 * null as long as nobody looks for it.
 */
export function wayBackOf(
  state: ColonyState,
  { name, chain }: Pick<Report, 'name' | 'chain'>,
  findings: Findings | null,
  isDone: boolean,
): WayBack {
  const answer = findings && isDone ? whatDecided(findings, true) : null;
  const [turn, ...earlier] = answer ? turnsOf(state, name, answer) : [];
  // The end itself is told by who was last.
  const trail = chain.filter(({ event }) => event === null || state.log[event]!.kind !== 'end');
  const at = turn ? trail.findIndex(({ event }) => event !== null && event === turn.event) : -1;
  const isKnown = new Set([turn, ...earlier].map((one) => one?.event));
  const since = (at >= 0 ? trail.slice(0, at) : trail)
    .filter(({ day, event }) => !turn || (event !== null && day > turn.day && !isKnown.has(event)))
    .filter(({ event }) => event !== null)
    .map(({ day, text, event }) => ({ day, text, event }));
  const skipped = Math.max(0, since.length - STOPS);
  const stops = skipped === 0 ? since : [...since.slice(0, 2), ...since.slice(-(STOPS - 2))];
  return { stops, skipped, turn: turn ?? null, earlier };
}

/** The moments that decided it, the latest first. Exactly one where there was no single moment. */
function turnsOf(state: ColonyState, name: string, answer: ReturnType<typeof whatDecided>): Turn[] {
  switch (answer.kind) {
    case 'event': {
      const causes = [...answer.causes].reverse();
      // Where the town would have ended in most lives all the same, it was too late to turn.
      const at = causes.findIndex(({ now }) => shareOf(now) >= TURNS);
      return causes
        .slice(Math.max(0, at), Math.max(0, at) + 3)
        .map((cause, i) =>
          turnOf(
            state,
            cause,
            i === 0 ? 'Here it could still have turned.' : 'And here, before that.',
            name,
          ),
        );
    }
    case 'landing': {
      const { livedOn, of } = oddsOf(answer.chance.lives);
      const isLong = (state.outcome?.day ?? 0) >= LONG_DAYS;
      return [
        {
          day: 0,
          event: null,
          head: isLong
            ? 'No later day decided it. Few such towns last much longer.'
            : 'It was as good as lost when it landed.',
          text: 'The landing.',
          counts: [
            `We let ${of} such towns land here, each with other luck. ${livedOn === 0 ? 'None' : livedOn === 1 ? 'One' : livedOn} lived ${longer} longer than ${name} did.`,
            ...tellSaves(answer.saves),
          ],
        },
      ];
    }
    case 'slowly': {
      const { from, to } = answer;
      const [then, later] = [oddsOf(from.lives), oddsOf(to.lives)];
      return [
        {
          day: from.day,
          event: null,
          head: 'Here it could still have turned.',
          text: `After this year, ${name} was lost little by little, and no single thing did it.`,
          counts: [
            `From here on, ${then.livedOn} of ${then.of} such towns lived ${longer} longer than ${name} did. From year ${yearOf(to.day)} on, ${few(later.livedOn)} of ${later.of} did.`,
          ],
        },
      ];
    }
    case 'luck': {
      const { livedOn, of } = oddsOf(answer.chance.lives);
      return [
        {
          day: 0,
          event: null,
          head: 'No single day decided it. It hung on luck.',
          text: 'The landing.',
          counts: [
            `We let ${of} such towns land here, each with other luck, and ${livedOn} lived ${longer} longer than ${name} did. Nothing that we took out of its past changes that much.`,
          ],
        },
      ];
    }
    case 'open':
      return [
        {
          day: 0,
          event: null,
          head: 'Nobody can say where it could have turned.',
          text: 'The landing.',
          counts: ['Nothing that we took out of its past makes a clear difference.'],
        },
      ];
  }
}

function tellSaves(
  saves: readonly { label: string; now: Parameters<typeof oddsOf>[0] }[],
): string[] {
  return saves.slice(0, 1).map(({ label, now }) => {
    const { livedOn, of } = oddsOf(now);
    return `${label}, ${livedOn} of ${of} did.`;
  });
}

/** What stands in place of the turn while lives are lived to find it. */
export const LOOKING = 'Looking for the day on which it could still have turned.';

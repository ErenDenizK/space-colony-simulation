/**
 * Words for what the record holds about three people: a wish, a refusal, a death, how long ago.
 * Every phrase says what the record says, in the past. `three-words.ts` makes sentences of them.
 */

import { inWords } from '../core/colony/polar-night.ts';
import { currentHome, listOf, standing } from '../core/colony/colony.ts';
import { STRUCTURE_TYPES } from '../core/colony/content.ts';
import { wordFor } from '../core/colony/ties.ts';
import type { Dispute } from '../core/colony/turns.ts';
import { DAYS_PER_YEAR, type ColonyState, type Person } from '../core/colony/types.ts';

export const capital = (text: string): string => `${text[0]!.toUpperCase()}${text.slice(1)}`;
export const first = ({ name }: Person): string => name.split(' ')[0]!;
export const her = ({ female }: Person): string => (female ? 'her' : 'his');
export const whom = ({ female }: Person): string => (female ? 'her' : 'him');
export const she = ({ female }: Person): string => (female ? 'she' : 'he');

/** A length of time as somebody says it: "three weeks", "five months", "a year and a half". */
export function lengthOf(days: number): string {
  const many = (count: number, one: string): string =>
    count === 1 ? `a ${one}` : `${inWords(count)} ${one}s`;
  if (days < 12) return 'a few days';
  if (days < 45) return many(Math.round(days / 7), 'week');
  if (days < 335) return many(Math.max(2, Math.round(days / 30.4)), 'month');
  const years = days / DAYS_PER_YEAR;
  if (years < 1.3) return 'a year';
  if (years < 1.75) return 'a year and a half';
  return many(Math.round(years), 'year');
}

export const ago = (days: number): string => `${lengthOf(days)} ago`;
export const later = (days: number): string => `${lengthOf(days)} later`;

const ORDINALS = ['', 'first', 'second', 'third', 'fourth', 'fifth', 'sixth', 'seventh', 'eighth'];

/** How many of a kind the town had when somebody asked for one more, or null if nobody says so. */
function hadThen({ asked, instead }: Dispute): number | null {
  if (asked !== 'one more') return null;
  const found = /^the (one|\d+) /.exec(instead);
  return found ? (found[1] === 'one' ? 1 : Number(found[1])) : null;
}

/** Long rules by what somebody would say of them. */
const RULES: readonly (readonly [string, string])[] = [
  ['every house gets a second door', 'a second door for every house'],
  ['food for half a year', 'food for half a year behind a lock'],
  ['nobody works outside alone', 'a rule that nobody works outside alone'],
  ['whoever coughs', 'a rule that whoever coughs stays at home'],
];

/** What somebody asked for: "a second clinic", "a rule that nobody works outside alone". */
export function wishOf(dispute: Dispute): string {
  const { asked, kind } = dispute;
  const rule = RULES.find(([words]) => asked.includes(words));
  if (rule) return rule[1];
  const had = hadThen(dispute);
  if (kind && had !== null) {
    const label = STRUCTURE_TYPES[kind].label.toLowerCase();
    const ordinal = ORDINALS[had + 1];
    return ordinal ? `a ${ordinal} ${label}` : `one more ${label}`;
  }
  return asked;
}

export const isForHouseFirst = ({ asked }: Dispute): boolean => asked.endsWith(' to come first');

/** "asked for a second clinic", or for a house that stands still, "asked for House 3 to come first". */
export const askedFor = (dispute: Dispute): string => `asked for ${wishOf(dispute)}`;

/** What the leader did instead, as the end of a sentence about them. */
export function refusalOf(dispute: Dispute): string {
  const { instead, kind, asked } = dispute;
  if (instead === 'things as they are') return 'left things as they were';
  if (instead === 'the same ration for everybody') return 'gave everybody the same ration';
  if (instead === 'staying') return 'decided to stay';
  if (instead === 'what the town has') return 'decided to do without';
  const repair = /^the repair of (.+)$/.exec(instead);
  if (repair) return `put ${repair[1]} first`;
  const had = hadThen(dispute);
  if (asked === 'one more' && had !== null && kind)
    return `decided that ${inWords(had)} ${had === 1 ? 'was' : 'were'} enough`;
  return `put ${instead} first`;
}

/** What came of a wish, as far as one can see it in the town today. */
export type Standing =
  /** It is there, or the rule holds. */
  | 'there'
  | 'begun'
  | 'planned'
  /** Nobody has it, and nobody works on it. */
  | 'missing'
  /** The record does not say, or it no longer matters. */
  | 'unknown';

export function standingOf(state: ColonyState, dispute: Dispute): Standing {
  const { kind, day, asked } = dispute;
  if (asked.startsWith('a rule that ')) {
    const words = asked.slice('a rule that '.length);
    const rule = state.rules.find(
      (one) => one.since > day && state.log[one.event]?.text.includes(words),
    );
    if (rule) return rule.until === null ? 'there' : 'unknown';
    // The town may have had it before, or the log may have told of it in other words.
    return state.rules.some(({ until }) => until === null) ? 'unknown' : 'missing';
  }
  if (!kind) return 'unknown';
  if (state.structures.some((one) => one.kind === kind && one.builtDay > day)) return 'there';
  const site = state.projects.find((one) => one.kind === kind);
  if (site) return site.begunDay === null ? 'planned' : 'begun';
  const now = standing(state, kind).length;
  return now <= (hadThen(dispute) ?? 0) ? 'missing' : 'unknown';
}

/** "There is still no clinic.", or null where nothing is plain enough to say. */
export function stillMissing(state: ColonyState, dispute: Dispute): string | null {
  const { kind } = dispute;
  const status = standingOf(state, dispute);
  if (status === 'there' || status === 'unknown') return null;
  if (!kind) return 'There is still no such rule.';
  const label = STRUCTURE_TYPES[kind].label.toLowerCase();
  const had = hadThen(dispute);
  if (status === 'begun')
    return `People are building ${had === null ? `a ${label}` : 'one'} now.`
      .replace('a electronics', 'an electronics')
      .replace('a oxygen', 'an oxygen');
  if (status === 'planned') return `One is planned now, and nobody has begun it.`;
  if (had !== null) return `There ${had === 1 ? 'is' : 'are'} still only ${inWords(had)}.`;
  return standing(state, kind).length === 0 ? `There is still no ${label}.` : null;
}

/** The building in which somebody died at work, such as "House 1", or null. */
export function placeOfDeath(state: ColonyState, person: Person): string | null {
  const text = person.end && state.log[person.end.event]?.text;
  return (text && / dies in an accident at ([A-Z][a-z ]+ \d+)\.$/.exec(text)?.[1]) || null;
}

const DIED: Record<string, string> = {
  'old age': 'of old age',
  illness: 'of an illness',
  accident: 'in an accident',
  cancer: 'of cancer',
  hunger: 'of hunger',
  thirst: 'of thirst',
  suffocation: 'when the air ran out',
  cold: 'of the cold',
  heat: 'of the heat',
  decompression: 'when a house lost its air',
  radiation: 'of radiation sickness',
  impact: 'when a rock came down from the sky',
  fire: 'in a fire',
  drowning: 'when a raft went down',
  'the fall of the platform': 'when the platform fell',
};

/** How somebody died, as the end of "she died". */
export const howTheyDied = ({ end }: Person): string => DIED[end?.cause ?? ''] ?? '';

/** What a person is to another with their name: "his father Kaan", or the name for strangers. */
export function kinOf(person: Person, other: Person): string {
  const word = wordFor(person, other);
  return word ? `${her(person)} ${word} ${first(other)}` : other.name;
}

/** The same without the name: "his father". */
export function kinWord(person: Person, other: Person): string {
  const word = wordFor(person, other);
  return word ? `${her(person)} ${word}` : other.name;
}

/** Turns the reason of a wish, which the log tells in the present, into a clause about the past. */
const PAST: readonly (readonly [RegExp, string])[] = [
  [
    /\bstill sleeps in the ship and ((?:her|his) .+|she|he) has a house\b/,
    'still slept in the ship while $1 had a house',
  ],
  [/\bstill sleeps\b/, 'still slept'],
  [/\bdoes not get\b/, 'did not get'],
  [/\bbreathes\b/, 'breathed'],
  [/\bsits\b/, 'sat'],
  [/\bthat is too full\b/, 'that was too full'],
  [/\bsleeps?\b/g, 'slept'],
  [/\blives there\b/, 'lived there'],
];

/** How to say why somebody asked, behind "asked for a house", or null where it has to stand alone. */
export function becauseOf(state: ColonyState, dispute: Dispute, opponent: Person): string | null {
  const { why, reason } = dispute;
  const event = state.log[reason ?? -1];
  const gone = /^(?:Her|His) (?:\w+ )?(.+?) died (.+)\.$/.exec(why);
  if (gone) {
    const dead = event?.people
      .map((id) => state.people[id]!)
      .find(({ name }) => why.includes(name));
    return dead ? `after ${kinWord(opponent, dead)} had died ${howTheyDied(dead)}` : null;
  }
  const mended = /^(?:She|He) had to repair (.+) when it broke down\.$/.exec(why);
  if (mended) return `after ${she(opponent)} had repaired ${mended[1]}`;
  const ill = /^(?:Her|His) .+ lies ill\.$/.test(why);
  if (ill && event?.people[0] !== undefined)
    return `while ${kinWord(opponent, state.people[event.people[0]]!)} lay ill`;
  const baby = /^(.+?) is (.+?) old, and (\w+) people sleep in a house for (\w+)\.$/.exec(why);
  if (baby)
    return `because ${baby[3]} people slept in a house for ${baby[4]}, ${shortKin(baby[1]!)} among them, who was ${baby[2]} old`;
  const grown =
    /^(?:She|He) is (\d+), and has slept in the house of (.+) since the landing\.$/.exec(why);
  if (grown)
    return `because ${she(opponent)} was ${grown[1]} and still slept in the house of ${shortKin(grown[2]!)}`;
  const child = /^(.+?) sleeps there, (not yet a year old|who is \d+)\.$/.exec(why);
  if (child)
    return `because ${shortKin(child[1]!)} slept there, ${child[2]!.replace('who is', 'who was')}`;
  const fed = /^(.+?) is (\d+)\.$/.exec(why);
  if (fed)
    return `when the food was rationed and ${shortKin(fed[1]!)} was ${inWords(Number(fed[2]))}`;
  const said = PAST.reduce(
    (words, [now, then]) => words.replace(now, then),
    why.replace(/\.$/, ''),
  );
  if (said === why.replace(/\.$/, '')) return null;
  return `because ${shortKin(said)}`;
}

/** "Her daughter Ada Kim" in the middle of a sentence: "her daughter Ada". */
function shortKin(words: string): string {
  return `${words[0]!.toLowerCase()}${words.slice(1)}`.replace(
    /\b((?:her|his) (?:\w+) [^\s,]+) [A-Z][^\s,]*/g,
    '$1',
  );
}

const PROMISES: readonly (readonly [RegExp, string])[] = [
  [
    /and wants to risk what is left on new buildings/,
    'wanted to risk what was left on new buildings',
  ],
  [
    /and promises to build the colony out of its trouble/,
    'promised to build the town out of its trouble',
  ],
  [/and promises (.+)\./, 'promised $1'],
  [/and calls the full stores a waste/, 'said that the full stores were a waste'],
  [/and wants the colony to stay as small as it is/, 'wanted the town to stay as small as it was'],
];

/** What somebody promised before they came to lead, behind "She", or null. */
export function promiseOf(text: string): string | null {
  for (const [words, past] of PROMISES) {
    const found = words.exec(text);
    if (found) return past.replace('$1', found[1] ?? '');
  }
  return null;
}

/** Where somebody lives, with a few words on how full it is: "House 2, with ten others". */
export function homeOf(state: ColonyState, person: Person): string | null {
  const home = currentHome(person);
  const house = state.structures[home ?? -1];
  return house ? `${STRUCTURE_TYPES[house.kind].label} ${house.number}` : null;
}

export { listOf };

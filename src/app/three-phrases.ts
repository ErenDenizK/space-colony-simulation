/**
 * Words for what the record holds about three people: a wish, a refusal, a death, how long ago.
 * Every phrase says what the record says, in the past. `three-words.ts` makes sentences of them.
 */

import { inWords } from '../core/colony/polar-night.ts';
import { currentHome, pluralOf, standing } from '../core/colony/colony.ts';
import { STRUCTURE_TYPES } from '../core/colony/content.ts';
import { RULE_KINDS, RULE_TYPES } from '../core/colony/rules.ts';
import { wordFor } from '../core/colony/ties.ts';
import type { Dispute } from '../core/colony/turns.ts';
import {
  DAYS_PER_YEAR,
  type ColonyState,
  type DeathCause,
  type Person,
} from '../core/colony/types.ts';
import { FEARS } from '../core/colony/wishes.ts';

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
export function hadThen({ asked, instead }: Dispute): number | null {
  if (asked !== 'one more') return null;
  const found = /^the (one|\d+) /.exec(instead);
  return found ? (found[1] === 'one' ? 1 : Number(found[1])) : null;
}

/** Long rules by what somebody would say of them. */
const RULES: readonly (readonly [string, string])[] = [
  ['every house gets a second door', 'a second door for every house'],
  ['food for half a year', 'food for half a year behind a lock'],
  ['nobody works outside alone', 'a rule that nobody works outside alone'],
  ['the ship home', 'the ship home'],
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
    return ordinal ? `${had === 7 ? 'an' : 'a'} ${ordinal} ${label}` : `one more ${label}`;
  }
  if (kind && kind !== 'house' && dispute.isAnother && /^an? /.test(asked))
    return `another ${STRUCTURE_TYPES[kind].label.toLowerCase()}`;
  return asked;
}

export const isForHouseFirst = ({ asked }: Dispute): boolean => asked.endsWith(' to come first');

/** "asked for a second clinic", or for a house that stands still, "asked for House 3 to come first". */
export const askedFor = (dispute: Dispute): string => `asked for ${wishOf(dispute)}`;

/** A building by its label alone. Nobody tells a story with the numbers of machines. */
const oneOf = (label: string): string =>
  label.endsWith('s') ? `the ${label.toLowerCase()}` : withArticle(label.toLowerCase());

const withArticle = (word: string): string => `${/^[aeiou]/.test(word) ? 'an' : 'a'} ${word}`;

/** What the leader did instead, as the end of a sentence about them. */
export function refusalOf(dispute: Dispute): string {
  const { instead, kind, asked } = dispute;
  if (instead === 'things as they are') return 'decided against it';
  if (instead === 'the same ration for everybody') return 'gave everybody the same ration';
  if (instead === 'staying') return 'decided to stay';
  if (instead === 'what the town has') return 'decided to do without';
  const repair = /^the repair of ([A-Z][a-z ]+?) \d+$/.exec(instead);
  if (repair) return `put the repair of ${oneOf(repair[1]!)} first`;
  const had = hadThen(dispute);
  if (asked === 'one more' && had !== null && kind) {
    if (had > 12) return 'decided that there were enough';
    return `decided that ${inWords(had)} ${had === 1 ? 'was' : 'were'} enough`;
  }
  return `put ${instead} first`;
}

/**
 * What the council gave as its reason, as the log holds it, for the end of "put a greenhouse first".
 * This is where one hears that it is another world: how long its night is, and what the air takes.
 */
const GROUNDS: readonly (readonly [RegExp, string])[] = [
  [
    /^The night lasts (.+) hours, and the panels sleep/,
    'because a night lasts $1 hours there, and the solar panels sleep through it',
  ],
  [
    /^Nothing grows here yet.* The food in store lasts (.+)\.$/,
    'because nothing grew there yet, and the food in store lasted $1',
  ],
  [
    /the greenhouses? can feed (\d+) people, and the council plans for (\d+)\./i,
    'because the beds could feed $1 people, and the council planned for $2',
  ],
  [
    /^There are good beds for (\d+) people\. (\d+) live here/,
    'because there were good beds for $1 people, and $2 lived there',
  ],
  [
    /^There is room for (\d+) people, and (\d+) are expected/,
    'because there was room for $1 people, and $2 were expected',
  ],
  [
    /^(\d+) people sleep aboard the ship\. The air filters there last another ([^,]+),/,
    'because $1 people slept in the ship, and its air filters lasted another $2',
  ],
  [
    /^The colony will need .+ kW and can count on/,
    'because the town had less power than it would need',
  ],
  [
    /^Every lamp and pump depends on electronics that nobody here can make/,
    'because every lamp and pump depends on electronics, and nobody there could make any',
  ],
  [
    /^People stand idle, because the foundry casts/,
    'because wall panels came more slowly than people could build',
  ],
  [
    /^There are no wall panels left for another house/,
    'because there were no wall panels left for another house',
  ],
  [
    /^Everything the colony builds has to be carried by the air/,
    'because the air has to carry everything that the town builds',
  ],
  [
    /^The colony breathes and leaks (.+) of oxygen a day/,
    'because the town breathed and leaked $1 of oxygen a day',
  ],
  [/^The sick need a place/, 'because the sick needed a place'],
  [/^Children are growing up here/, 'because children were growing up there'],
];

/** ", because a night lasts 14 hours there, ...", or nothing where the log gives no such reason. */
export function groundsOf(state: ColonyState, { event, instead }: Dispute): string {
  if (!/^an? /.test(instead)) return '';
  for (const cause of state.log[event]!.causes.slice(1)) {
    if (!('fact' in cause)) continue;
    for (const [words, past] of GROUNDS) {
      const found = words.exec(cause.fact);
      if (found) return `, ${past.replace(/\$(\d)/g, (_, i: string) => found[Number(i)]!)}`;
    }
  }
  return '';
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

/** Whether nobody has yet what somebody asked for, as far as anybody can see. */
export function isMissing(state: ColonyState, dispute: Dispute): boolean {
  const status = standingOf(state, dispute);
  return status === 'missing' || status === 'planned' || status === 'begun';
}

/** "There is still no clinic.", or null where nothing is plain enough to say. */
export function stillMissing(state: ColonyState, dispute: Dispute): string | null {
  const { kind } = dispute;
  const status = standingOf(state, dispute);
  if (status === 'there' || status === 'unknown') return null;
  if (!kind) return 'there is still no such rule';
  const label = STRUCTURE_TYPES[kind].label.toLowerCase();
  const had = hadThen(dispute);
  const thing = had === null ? withArticle(label) : `another ${label}`;
  if (status === 'begun') return `people are building ${thing}`;
  if (status === 'planned') return `${thing} is planned, but nobody has begun it`;
  const now = standing(state, kind).length;
  if (had === null) return now === 0 ? `there is still no ${label}` : null;
  if (now === 0) return 'today the town has none at all';
  // Nobody counts the houses of a town.
  if (had > 5) return null;
  const are = now === 1 ? 'is' : 'are';
  return now < had
    ? `there ${are} only ${inWords(now)} now`
    : `there ${are} still only ${inWords(had)}`;
}

/** The building in which somebody died at work, such as "House 1", or null. */
export function placeOfDeath(state: ColonyState, person: Person): string | null {
  const text = person.end && state.log[person.end.event]?.text;
  return (text && / dies in an accident at ([A-Z][a-z ]+ \d+)\.$/.exec(text)?.[1]) || null;
}

/** What a wish was there to prevent: the causes of death that somebody feared, or none. */
export function fearsOf({ kind, asked }: Dispute): readonly DeathCause[] {
  if (kind) return FEARS[kind]?.deaths ?? [];
  const rule = RULE_KINDS.find((one) => asked.includes(RULE_TYPES[one].asks));
  if (rule) return RULE_TYPES[rule].causes;
  return asked.startsWith('full meals') ? ['hunger'] : [];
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

/** Who sleeps in the house that somebody wanted to be repaired first: "her daughter, who is 4". */
export function sleeperIn({ why }: Dispute): string | null {
  const child = /^(.+?) sleeps there, .+\.$/.exec(why);
  return child ? kinAlone(child[1]!) : null;
}

/** How somebody was lost, as the end of "she lost her father": "to an illness", "in an accident". */
export const lostHow = (person: Person): string => howTheyDied(person).replace(/^of /, 'to ');

const TEENS = ['thirteen', 'fourteen', 'fifteen', 'sixteen', 'seventeen', 'eighteen', 'nineteen'];

/** A number of people within a sentence. */
export const countInWords = (count: number): string => TEENS[count - 13] ?? inWords(count);

/** "partner", or "first partner" and "second partner" for whoever has had more than one. */
function whichPartner({ partner, partners }: Person, other: number): string {
  if (partners.length < 2 || partner === other) return 'partner';
  const ordinal = ORDINALS[partners.findIndex(({ id }) => id === other) + 1];
  return ordinal ? `${ordinal} partner` : 'partner';
}

/** What a person is to another: "his father", "a friend", or the name for a stranger. */
export function kinWord(person: Person, other: Person): string {
  const word = wordFor(person, other);
  if (!word) return other.name;
  if (word === 'friend') return 'a friend';
  return `${her(person)} ${word === 'partner' ? whichPartner(person, other.id) : word}`;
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

/**
 * How to say why somebody asked, behind "asked for a house", or null where the record has no words
 * for it. Those who were the reason are not named, because too many names tell of nobody.
 */
export function becauseOf(state: ColonyState, dispute: Dispute, opponent: Person): string | null {
  const why = dispute.why.replace(/\.$/, '');
  const event = state.log[dispute.reason ?? -1];
  if (/ died (?:of|in|for|when) /.test(why)) {
    const dead = event?.people
      .map((id) => state.people[id]!)
      .find(({ name }) => why.includes(name));
    return dead ? `after ${kinWord(opponent, dead)} had died ${howTheyDied(dead)}` : null;
  }
  if (/ had to repair .+ when it broke down$/.test(why)) return null;
  if (why.endsWith(' lies ill') && event?.people[0] !== undefined)
    return `while ${kinWord(opponent, state.people[event.people[0]]!)} lay ill`;
  const baby = /^(.+?) is (.+?) old, and (\w+) people sleep in a house for (\w+)$/.exec(why);
  if (baby)
    return `because there had been ${baby[3]} in a house for ${baby[4]} since ${kinAlone(baby[1]!)} was born`;
  const grown = /^(?:She|He) is (\d+), and has slept in the house of (.+) since the landing$/.exec(
    why,
  );
  if (grown)
    return `because ${she(opponent)} was ${grown[1]} and still slept in the house of ${kinAlone(grown[2]!)}`;
  if (/ sleeps there, /.test(why)) return null;
  const fed = /^((?:Her|His) [^,]+) is (\d+)$/.exec(why);
  if (fed)
    return `when the food was rationed and ${kinAlone(fed[1]!)} was ${inWords(Number(fed[2]))}`;
  const said = PAST.reduce((words, [now, then]) => words.replace(now, then), why);
  return said === why ? null : `because ${kinAlone(said)}`;
}

/**
 * What broke down and was repaired by whoever asked for another one: "the only water plant", "one of
 * the three oxygen plants". Null where somebody asked for another reason.
 */
export function repairedBy(dispute: Dispute): string | null {
  const broken = /^(?:She|He) had to repair ([A-Z][a-z ]+?) \d+ when it broke down\.$/.exec(
    dispute.why,
  );
  if (!broken) return null;
  const label = broken[1]!.toLowerCase();
  const had = hadThen(dispute);
  const isSame = dispute.kind !== null && STRUCTURE_TYPES[dispute.kind].label === broken[1];
  if (had === null || !isSame) return oneOf(broken[1]!);
  return had === 1 ? `the only ${label}` : `one of the ${inWords(had)} ${pluralOf(label)}`;
}

/** Whether the wish is for more of what somebody had to repair. */
export function wantsAnother({ why, kind }: Dispute): boolean {
  return kind !== null && why.includes(` had to repair ${STRUCTURE_TYPES[kind].label} `);
}

/** "Her daughter Ada Kim" in the middle of a sentence: "her daughter". */
function kinAlone(words: string): string {
  return `${words[0]!.toLowerCase()}${words.slice(1)}`.replace(
    /\b((?:her|his) [a-z]+)(?: [A-Z][^\s,]*)+/g,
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
  [/and calls the full stores a waste/, 'said that the town was saving too much'],
  [
    /and wants the colony to stay as small as it is/,
    'said that the town should stay as small as it was',
  ],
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

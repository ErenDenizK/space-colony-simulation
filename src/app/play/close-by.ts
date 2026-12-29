/**
 * Who and what belongs to a person or to a house: the way from a card to the next one. From a
 * house it leads to those who live there, from them to their home and to those who are close to
 * them, and from a child to the stone of its father.
 */

import { structureName, tradeOn } from '../../core/colony/colony.ts';
import { quarrelOf, tiesOf } from '../../core/colony/ties.ts';
import { DAYS_PER_YEAR, type ColonyState, type Person } from '../../core/colony/types.ts';
import { wordOn } from '../answers.ts';
import { isHere } from '../known.ts';
import type { Thing } from './things.ts';

/** Something that belongs to a thing, and that a touch leads to. */
export interface Near {
  readonly thing: Thing;
  /** What it is to the thing, in one word, such as "daughter". Empty where that is plain. */
  readonly word: string;
  readonly name: string;
  /** What stands after the name, such as an age. */
  readonly note: string;
  /** Whether it is only a memory. */
  readonly isGone: boolean;
  /** The whole name and a little more, for whoever rests on it. Empty where nothing is to add. */
  readonly hint: string;
}

const first = ({ name }: Person): string => name.split(' ')[0]!;
/** The first name, and a letter more for whoever shares it with somebody in the same list. */
const called = (person: Person, among: readonly Person[]): string =>
  among.some((other) => other !== person && first(other) === first(person))
    ? `${first(person)} ${person.name.split(' ').at(-1)![0]}.`
    : first(person);
const yearOf = (day: number): number => Math.floor(day / DAYS_PER_YEAR);
export const ageOn = ({ bornDay }: Person, day: number): number => yearOf(day - bornDay);

export const homeOn = ({ homes }: Person, day: number): number | null =>
  homes.findLast((home) => home.day <= day)?.house ?? null;

/** "35, engineer", or the age alone for whoever has no trade. */
export function ageAndTrade(person: Person, day: number): string {
  const age = ageOn(person, day);
  const trade = tradeOn(person, day);
  return trade ? `${age}, ${trade}` : age < 1 ? 'Not yet one' : `${age} years old`;
}

/** Where a touch on somebody leads to: to them, or to their stone. */
export const thingOfPerson = ({ id, end }: Person, day: number): Thing =>
  end?.kind === 'died' && end.day <= day
    ? { kind: 'stone', person: id }
    : { kind: 'person', person: id };

/** Everybody who lives in a house on a day, the oldest first. */
export function residentsOf(state: ColonyState, house: number, day: number): Near[] {
  const all = state.people
    .filter((person) => isHere(person, day) && homeOn(person, day) === house)
    .sort((a, b) => a.bornDay - b.bornDay);
  return all.map((person) => ({
    thing: { kind: 'person', person: person.id },
    word: '',
    name: called(person, all),
    note: String(ageOn(person, day)),
    isGone: false,
    hint: `${person.name}, ${ageAndTrade(person, day)}`,
  }));
}

/** The home of somebody and everybody who matters to them, the closest first, and then the dead. */
export function closeTo(state: ColonyState, person: Person, day: number): Near[] {
  const { people } = state;
  const house = isHere(person, day) ? homeOn(person, day) : null;
  const home: Near[] =
    house === null
      ? []
      : [
          {
            thing: { kind: 'structure', structure: house },
            word: 'home',
            name: structureName(state.structures[house]!),
            note: '',
            isGone: false,
            hint: '',
          },
        ];
  const living = tiesOf(state, person.id, day).map(({ person: id }) => people[id]!);
  const family = [
    ...person.partners.filter(({ from }) => from <= day).map(({ id }) => id),
    ...person.children,
    ...(person.parents ?? []),
  ].map((id) => people[id]!);
  // Whoever has died has no ties any more, but their family still leads on.
  const others = family.filter(
    (other) =>
      !living.includes(other) && other.arrivedDay <= day && (other.end?.day ?? Infinity) <= day,
  );
  const left = isHere(person, day) ? [] : family.filter((other) => isHere(other, day));
  const all = [...new Set([...living, ...left, ...others])];
  return [
    ...home,
    ...all.map((other): Near => {
      const { end } = other;
      const isGone = !isHere(other, day);
      const quarrel = isGone ? null : quarrelOf(state, person.id, other.id, day);
      const more = isGone
        ? `${end!.kind === 'left' ? 'went home' : 'died'} in year ${yearOf(end!.day)}`
        : quarrel
          ? `not on speaking terms since year ${yearOf(quarrel.since)}`
          : ageAndTrade(other, day);
      return {
        thing: thingOfPerson(other, day),
        word: wordOn(state, person, other, day) ?? '',
        name: called(other, all),
        note: '',
        isGone,
        hint: `${other.name}, ${more}`,
      };
    }),
  ];
}

/** Words that share another one as soon as there are several of them. */
const TOGETHER: Readonly<Record<string, string>> = {
  son: 'children',
  daughter: 'children',
  mother: 'parents',
  father: 'parents',
  brother: 'siblings',
  sister: 'siblings',
};

/** Those who are the same to somebody stand together, so that the word is said only once. */
export function inGroups(near: readonly Near[]): { word: string; members: Near[] }[] {
  const groups = new Map<string, Near[]>();
  for (const one of near) {
    const kind = TOGETHER[one.word] ?? one.word;
    groups.set(kind, [...(groups.get(kind) ?? []), one]);
  }
  return [...groups].map(([kind, members]) => {
    const [{ word }] = members as [Near];
    if (members.length === 1 || word === '') return { word, members };
    const isOneWord = members.every((one) => one.word === word);
    return { word: isOneWord ? `${word}s` : kind, members };
  });
}

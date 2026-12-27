/** What the log says when people of a gradual founding find a home, and why it was their turn. */

import {
  ageYears,
  countOf,
  currentHome,
  eventsOf,
  listOf,
  living,
  record,
  structureName,
} from './colony.ts';
import { HOUSE_CAPACITY } from './content.ts';
import { peopleAboard, shipBeds } from './home-ship.ts';
import { wordFor } from './ties.ts';
import type { ColonyState, EventCause, Person, Structure } from './types.ts';

/** Three people and two beds: `giver` moves so that a couple or a family can live together. */
export interface Swap {
  stays: Person;
  comes: Person;
  giver: Person;
  /** Where they live from now on. */
  house: number;
  /** The house in which `comes` lived, and `giver` lives now. */
  free: number;
}

/** Days that each person has worked on a building, by number of the person. */
export function daysOnSite({ spells }: Pick<Structure, 'spells'>): Map<number, number> {
  const work = new Map<number, number>();
  for (const { person, days } of spells) work.set(person, (work.get(person) ?? 0) + days);
  return work;
}

/** "her father", or "Luca's father" where it is the partner who landed with him. */
function whose(person: Person, partner: Person | undefined, old: Person): string {
  const isOwn = person.parents?.includes(old.id) ?? false;
  const her = person.female ? 'her' : 'his';
  return `${isOwn || !partner ? her : `${partner.name.split(' ')[0]}'s`} ${old.female ? 'mother' : 'father'}`;
}

/** People who belong together, in words, and whether a child or an old parent is among them. */
interface Group {
  words: string;
  people: number;
  isFamily: boolean;
}

/** Who belongs to whom, such as "Ada Kim and her partner Luca Sato with their son Ben Kim". */
function groupsOf(state: ColonyState, moved: readonly Person[]): Group[] {
  const told = new Set<Person>();
  // An old parent comes after the child they landed with.
  const isOld = (person: Person): number =>
    moved.some((one) => person.children.includes(one.id) && ageYears(state, one) >= 18) ? 1 : 0;
  const inOrder = [...moved].sort((a, b) => isOld(a) - isOld(b));
  return inOrder.flatMap((person) => {
    if (told.has(person)) return [];
    told.add(person);
    const partner = moved.find(({ id }) => id === person.partner && !told.has(state.people[id]!));
    if (partner) told.add(partner);
    const children = moved.filter(
      (child) =>
        !told.has(child) &&
        ageYears(state, child) < 18 &&
        (person.children.includes(child.id) || partner?.children.includes(child.id)),
    );
    for (const child of children) told.add(child);
    const old = moved.find(
      (one) =>
        !told.has(one) &&
        isOld(one) === 1 &&
        (person.parents?.includes(one.id) || partner?.parents?.includes(one.id)),
    );
    if (old) told.add(old);
    const her = person.female ? 'her' : 'his';
    const their = partner ? 'their' : her;
    const word = children.length > 1 ? 'children' : children[0]?.female ? 'daughter' : 'son';
    const words = [
      `${person.name}${partner ? ` and ${her} partner ${partner.name}` : ''}`,
      children.length > 0
        ? ` with ${their} ${word} ${listOf(children.map(({ name }) => name))}`
        : '',
      old
        ? `${children.length > 0 ? ', and' : ' with'} ${whose(person, partner, old)} ${old.name}`
        : '',
    ].join('');
    const people = 1 + (partner ? 1 : 0) + children.length + (old ? 1 : 0);
    return [{ words, people, isFamily: children.length > 0 || old !== undefined }];
  });
}

const moves = (people: number): string => (people === 1 ? 'moves' : 'move');

/**
 * Who moves where, in one sentence or more. Behind a list of children, every other name would sound
 * like one more child, so whoever comes along with a family has a sentence of their own.
 */
function whoMoves(state: ColonyState, moved: readonly Person[], where: string): string {
  const groups = groupsOf(state, moved);
  const [family, ...families] = groups.filter(({ isFamily }) => isFamily);
  const others = groups.filter(({ isFamily }) => !isFamily);
  const [first, second] = others;
  const people = others.reduce((sum, one) => sum + one.people, 0);
  const names =
    second && others.length === 2 && people > 2
      ? `${first!.words}, and ${second.words}`
      : listOf(others.map(({ words }) => words));
  if (!family) return `${names} ${moves(people)} ${where}`;
  return [
    `${family.words} move ${where}`,
    ...families.map(({ words }) => `${words} move in with them.`),
    ...(first ? [`${names} ${moves(people)} in with them.`] : []),
  ].join(' ');
}

/** Why it was the turn of these people, as a sentence. */
function whyThem(state: ColonyState, house: Structure, moved: readonly Person[]): string {
  const lives = moved
    .flatMap(({ partner }) => (partner === null ? [] : [state.people[partner]!]))
    .find((one) => currentHome(one) === house.id && one.homes.at(-1)!.day < state.clock.day);
  if (lives) return `${lives.name} already lives there, and they are a couple.`;
  const work = daysOnSite(house);
  const workOf = ({ id }: Person): number => work.get(id) ?? 0;
  const best = [...moved].sort((a, b) => workOf(b) - workOf(a))[0]!;
  const days = Math.round(workOf(best));
  const worked = `${best.name} worked on the house for ${countOf(days, 'day')}`;
  if (days >= 1 && peopleAboard(state).every((other) => workOf(other) <= workOf(best)))
    return `${worked}, longer than anybody else who still slept aboard.`;
  // The council never breaks up a family, so a small gap waits for somebody without one.
  if (days >= 1) return `${worked}. Whoever worked longer needs room for two or more.`;
  return `Nobody who still slept aboard had worked on the house. ${best.name} was tired of the ship and went first.`;
}

/** Whoever leaves another house on the same day to live with those who come from the ship. */
function comingAlong(state: ColonyState, house: Structure, moved: readonly Person[]): Person[] {
  const theirs = new Set(
    moved.flatMap(({ partner, children, parents, bornHere }) => [
      partner,
      ...children,
      // Whoever landed with their parents is followed by them.
      ...(bornHere ? [] : (parents ?? [])),
    ]),
  );
  return living(state).filter(({ id, homes }) => {
    const [before, now] = homes.slice(-2);
    return (
      theirs.has(id) &&
      now?.house === house.id &&
      now.day === state.clock.day &&
      before !== undefined &&
      before.house !== null
    );
  });
}

/**
 * Writes down who has left the ship for a house, and why it was their turn. `closed` is the event
 * that ended the nights aboard, when nobody had a choice.
 */
export function tellOfMove(
  state: ColonyState,
  house: Structure,
  moved: readonly Person[],
  closed: number | null,
): void {
  const isNew = house.builtDay === state.clock.day;
  const built = isNew
    ? eventsOf(state, 'built').findLast(({ structures }) => structures.includes(house.id))
    : undefined;
  const aboard = peopleAboard(state).length;
  const there = living(state).filter((person) => currentHome(person) === house.id).length;
  const causes: EventCause[] =
    closed !== null
      ? [
          { event: closed },
          {
            fact: `${countOf(there, 'person lives', 'people live')} there now, in a house for ${HOUSE_CAPACITY}.`,
          },
        ]
      : [
          ...(built ? [{ event: built.id }] : []),
          { fact: `${isNew ? '' : 'A bed was free. '}${whyThem(state, house, moved)}` },
          ...(aboard > 0
            ? [{ fact: `${countOf(aboard, 'person still sleeps', 'people still sleep')} aboard.` }]
            : []),
        ];
  const along = comingAlong(state, house, moved);
  const [first] = along;
  const others = first
    ? `, and ${listOf(along.map(({ name }) => name))} ${along.length === 1 ? 'comes' : 'come'} from ${structureName(state.structures[first.homes.at(-2)!.house!]!)} to live there too`
    : '';
  const from = closed !== null || shipBeds(state) > 0 ? 'from the ship ' : '';
  record(state, {
    kind: 'moved',
    weight: eventsOf(state, 'moved').length === 0 ? 2 : 0,
    text: whoMoves(state, moved, `${from}into ${structureName(house)}${others}.`),
    causes,
    people: [...moved, ...along].map(({ id }) => id),
    structures: [house.id],
  });
}

const firstOf = ({ name }: Person): string => name.split(' ')[0]!;
const their = ({ female }: Person): string => (female ? 'her' : 'his');

/**
 * What `other` is to somebody, such as "daughter of Ada Kim", also through a partner: a child whom
 * the partner has brought is no relative of theirs in the record.
 */
function tieTo(state: ColonyState, person: Person, other: Person): string {
  const word = wordFor(person, other);
  if (word) return `${word} of ${person.name}`;
  const partner = person.partner === null ? undefined : state.people[person.partner];
  const through = partner ? wordFor(partner, other) : '';
  return through ? `${through} of ${partner!.name}` : `relative of ${person.name}`;
}

/** "They are a couple.", or whose child it is. */
function whyTogether(state: ColonyState, { stays, comes }: Swap): string {
  const word = wordFor(stays, comes);
  if (word === 'partner') return 'They are a couple.';
  if (word) return `${firstOf(comes)} is ${their(stays)} ${word}.`;
  const partner = stays.partner === null ? undefined : state.people[stays.partner];
  const through = partner ? wordFor(partner, comes) : '';
  return through
    ? `${firstOf(comes)} is the ${through} of ${their(stays)} partner ${firstOf(partner!)}.`
    : 'They are one family.';
}

/** "Luca and his children Nadia and Hiro move in with his partner Zofia." */
function tellOfFamily(swaps: readonly Swap[]): string {
  const { stays } = swaps[0]!;
  const comers = swaps.map(({ comes }) => comes);
  const childrenOf = ({ children }: Person): Person[] =>
    comers.filter(({ id }) => children.includes(id));
  const lead =
    comers.find(({ id }) => id === stays.partner) ??
    comers.find((one) => childrenOf(one).length > 0);
  if (!lead) {
    const [tie, ...ties] = [...new Set(comers.map((one) => wordFor(one, stays)))];
    const whom = tie && ties.length === 0 ? `their ${tie} ${firstOf(stays)}` : stays.name;
    return `${listOf(comers.map(firstOf))} move in with ${whom}.`;
  }
  const children = childrenOf(lead);
  const word = children.length > 1 ? 'children' : children[0]?.female ? 'daughter' : 'son';
  const old = comers.filter(({ id }) => lead.parents?.includes(id));
  const who = [
    firstOf(lead),
    ...old.map((one) => `${their(lead)} ${wordFor(lead, one)} ${firstOf(one)}`),
    ...(children.length > 0 ? [`${their(lead)} ${word} ${listOf(children.map(firstOf))}`] : []),
  ];
  const tie = wordFor(lead, stays);
  const whom = tie ? `${their(lead)} ${tie} ${firstOf(stays)}` : stays.name;
  const others = comers.filter(
    (one) => one !== lead && !children.includes(one) && !old.includes(one),
  );
  return [
    `${listOf(who)} ${moves(who.length + children.length)} in with ${whom}.`,
    ...(others.length > 0
      ? [`${listOf(others.map(firstOf))} ${moves(others.length)} in as well.`]
      : []),
  ].join(' ');
}

/** Writes down that couples and families live together at last, and who made room for them. */
export function tellOfSwaps(state: ColonyState, swaps: readonly Swap[]): void {
  if (swaps.length === 0) return;
  const [first] = swaps;
  const at = (id: number): string => structureName(state.structures[id]!);
  const areCouples = swaps.every(({ stays, comes }) => stays.partner === comes.id);
  const houses = [...new Set(swaps.map(({ house }) => house))];
  const alone = (swap: Swap): string =>
    `${swap.comes.name} moves into ${at(swap.house)} to ${swap.stays.name}. ${whyTogether(state, swap)}`;
  record(state, {
    kind: 'moved',
    weight: 0,
    text:
      swaps.length === 1
        ? alone(first!)
        : areCouples
          ? `${countOf(swaps.length, 'couple')} who lived apart move together.`
          : houses
              .map((house) => swaps.filter((swap) => swap.house === house))
              .map((here) => (here.length === 1 ? alone(here[0]!) : tellOfFamily(here)))
              .join(' '),
    causes: swaps.slice(0, 4).map(({ stays, comes, giver, house, free }) => ({
      fact:
        swaps.length === 1
          ? `Nobody had a free bed, so ${giver.name} went to ${at(free)} and gave them this one.`
          : `${giver.name} left a bed in ${at(house)} to ${comes.name}, the ${tieTo(state, stays, comes)}, and went to ${at(free)}.`,
    })),
    people: swaps.flatMap(({ stays, comes, giver }) => [stays.id, comes.id, giver.id]),
    structures: [...new Set(swaps.flatMap(({ house, free }) => [house, free]))],
  });
}

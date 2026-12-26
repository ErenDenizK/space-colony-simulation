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
import type { ColonyState, EventCause, Person, Structure } from './types.ts';

/** Three people and two beds: `giver` moves so that a couple can live together. */
export interface Swap {
  stays: Person;
  comes: Person;
  giver: Person;
  /** The house of the couple from now on. */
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

/** Names with who belongs to whom, such as "Ada Kim and her partner Luca Sato, and Mei Khan". */
function household(state: ColonyState, moved: readonly Person[]): string {
  const told = new Set<Person>();
  const groups = moved.flatMap((person) => {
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
    const her = person.female ? 'her' : 'his';
    const their = partner ? 'their' : her;
    const word = children.length > 1 ? 'children' : children[0]?.female ? 'daughter' : 'son';
    return [
      [
        `${person.name}${partner ? ` and ${her} partner ${partner.name}` : ''}`,
        children.length > 0
          ? ` with ${their} ${word} ${listOf(children.map(({ name }) => name))}`
          : '',
      ].join(''),
    ];
  });
  return listOf(groups);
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
  const theirs = new Set(moved.flatMap(({ partner, children }) => [partner, ...children]));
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
    text: `${household(state, moved)} ${moved.length === 1 ? 'moves' : 'move'} ${from}into ${structureName(house)}${others}.`,
    causes,
    people: [...moved, ...along].map(({ id }) => id),
    structures: [house.id],
  });
}

/** Writes down that couples live together at last, and who made room for them. */
export function tellOfSwaps(state: ColonyState, swaps: readonly Swap[]): void {
  if (swaps.length === 0) return;
  const [first] = swaps;
  const at = (id: number): string => structureName(state.structures[id]!);
  record(state, {
    kind: 'moved',
    weight: 0,
    text:
      swaps.length === 1
        ? `${first!.comes.name} moves into ${at(first!.house)} to ${first!.stays.name}. They are a couple.`
        : `${countOf(swaps.length, 'couple')} who lived apart move together.`,
    causes: swaps.slice(0, 4).map(({ stays, comes, giver, house, free }) => ({
      fact:
        swaps.length === 1
          ? `Nobody had a free bed, so ${giver.name} went to ${at(free)} and gave them this one.`
          : `${giver.name} left a bed in ${at(house)} to ${comes.name}, the partner of ${stays.name}, and went to ${at(free)}.`,
    })),
    people: swaps.flatMap(({ stays, comes, giver }) => [stays.id, comes.id, giver.id]),
    structures: [...new Set(swaps.flatMap(({ house, free }) => [house, free]))],
  });
}

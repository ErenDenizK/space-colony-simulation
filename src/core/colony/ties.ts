/**
 * Who matters to whom.
 *
 * Families are in the record of every person. Friends and quarrels are lists of their own, with
 * the day on which each began and ended, so that any past day can be asked.
 */

import { type ColonyState, type Friendship, type Person, type Quarrel } from './types.ts';

export type Relation = 'partner' | 'child' | 'parent' | 'sibling' | 'friend';

/** One person who matters to another. */
export interface Tie {
  /** The other person. */
  person: number;
  relation: Relation;
  /** How much they matter, from 0 to 1. */
  strength: number;
  /** Day from which on they have known each other this way. */
  since: number;
  /** False while the two do not speak to each other. */
  speaking: boolean;
  /** For friends: what they had in common when it began. */
  friendship: Friendship | null;
}

/**
 * How much a relative matters (invented, the order included). Friends have a strength of their
 * own.
 */
export const KIN_STRENGTH: Record<Exclude<Relation, 'friend'>, number> = {
  partner: 1,
  child: 0.9,
  parent: 0.6,
  sibling: 0.4,
};

function isHere(person: Person, day: number): boolean {
  return (
    person.arrivedDay <= day &&
    person.bornDay <= day &&
    (person.end === null || person.end.day > day)
  );
}

/** The quarrel between two people on a day, or null while they speak. */
export function quarrelOf(
  state: ColonyState,
  a: number,
  b: number,
  day = state.clock.day,
): Quarrel | null {
  for (const id of state.people[a]!.quarrels) {
    const quarrel = state.ties.quarrels[id]!;
    if (quarrel.a !== b && quarrel.b !== b) continue;
    if (quarrel.since <= day && (quarrel.until === null || quarrel.until > day)) return quarrel;
  }
  return null;
}

/** Calls back for everyone who matters to a person on a day and is here on it. */
function eachTie(
  state: ColonyState,
  person: Person,
  day: number,
  visit: (
    other: Person,
    relation: Relation,
    strength: number,
    since: number,
    friendship: Friendship | null,
  ) => void,
): void {
  const { people } = state;
  for (const { id, from, until } of person.partners) {
    const other = people[id]!;
    if (from <= day && (until === null || until > day) && isHere(other, day))
      visit(other, 'partner', KIN_STRENGTH.partner, from, null);
  }
  for (const id of person.children) {
    const child = people[id]!;
    if (isHere(child, day)) visit(child, 'child', KIN_STRENGTH.child, child.bornDay, null);
  }
  if (person.parents) {
    for (const id of person.parents) {
      const parent = people[id]!;
      if (isHere(parent, day)) visit(parent, 'parent', KIN_STRENGTH.parent, person.bornDay, null);
    }
    // Those who share both parents are found through the first one, the others through each.
    const [one = [], two = []] = person.parents.map((id) => people[id]!.children);
    for (const id of one) {
      const other = people[id]!;
      if (id !== person.id && isHere(other, day))
        visit(
          other,
          'sibling',
          KIN_STRENGTH.sibling,
          Math.max(person.bornDay, other.bornDay),
          null,
        );
    }
    for (const id of two) {
      const other = people[id]!;
      if (id !== person.id && !one.includes(id) && isHere(other, day))
        visit(
          other,
          'sibling',
          KIN_STRENGTH.sibling,
          Math.max(person.bornDay, other.bornDay),
          null,
        );
    }
  }
  for (const id of person.friends) {
    const friendship = state.ties.friendships[id]!;
    if (friendship.from > day || (friendship.until !== null && friendship.until <= day)) continue;
    const other = people[friendship.a === person.id ? friendship.b : friendship.a]!;
    if (isHere(other, day))
      visit(other, 'friend', friendship.strength, friendship.from, friendship);
  }
}

/**
 * Everyone who matters to a person on a day, the closest first. Works for every day of a run,
 * also long after it. Empty for whoever has nobody, or is not here on that day.
 */
export function tiesOf(state: ColonyState, id: number, day = state.clock.day): Tie[] {
  const person = state.people[id];
  if (!person || !isHere(person, day)) return [];
  const ties: Tie[] = [];
  eachTie(state, person, day, (other, relation, strength, since, friendship) => {
    if (ties.some((tie) => tie.person === other.id)) return;
    const speaking = quarrelOf(state, id, other.id, day) === null;
    ties.push({ person: other.id, relation, strength, since, speaking, friendship });
  });
  return ties.sort((a, b) => b.strength - a.strength || a.person - b.person);
}

/** Whether a grown-up has nobody left here: no family, and no friend that they speak to. */
export function isAlone(state: ColonyState, person: Person, day = state.clock.day): boolean {
  // Nearly everybody has somebody, and that is quickly seen.
  if (person.quarrels.length === 0 && day === state.clock.day) {
    if (person.partner !== null) return false;
    if (person.children.some((id) => state.people[id]!.end === null)) return false;
  }
  let company = false;
  eachTie(state, person, day, (other) => {
    if (!company && quarrelOf(state, person.id, other.id, day) === null) company = true;
  });
  return !company;
}

/** What somebody is to a person, in one word: "mother", "friend". Empty for strangers. */
export function wordFor(person: Person, other: Person): string {
  if (person.partners.some(({ id }) => id === other.id)) return 'partner';
  if (person.children.includes(other.id)) return other.female ? 'daughter' : 'son';
  if (person.parents?.includes(other.id)) return other.female ? 'mother' : 'father';
  if (person.parents && other.parents?.some((id) => person.parents!.includes(id)))
    return other.female ? 'sister' : 'brother';
  return person.friends.some((id) => other.friends.includes(id)) ? 'friend' : '';
}

/** Somebody with what they were to a person, such as "her brother Musa Silva". */
export function named(person: Person, other: Person): string {
  const word = wordFor(person, other);
  return word ? `${person.female ? 'her' : 'his'} ${word} ${other.name}` : other.name;
}

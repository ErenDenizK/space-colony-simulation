/**
 * The one person whom a visitor gets to know, and the sentence about them that moves away from
 * them as the years pass: from their family, to the few who came with them, to how many of the
 * town still knew them.
 */

import { listOf } from '../core/colony/colony.ts';
import { DAYS_PER_YEAR, type ColonyState, type Person } from '../core/colony/types.ts';
import { sleepsAboard } from './building-words.ts';

/** Years in which somebody is told with their family, in a town and in a small village. */
const FAMILY_YEARS = 8;
const VILLAGE_YEARS = 25;
/** Up to this many people, everyone knows everyone by name. */
const VILLAGE = 60;
/** Years in which a death, or a flight home, is still news. */
const NEWS_YEARS = 3;
/** Children below this age do not remember somebody who is gone, as in `systems/rules.ts`. */
const MEMORY_YEARS = 5;
/** Letters that the line at the window has room for. */
const ROOM = 64;
/** Whoever is younger than this lands as somebody's child. */
const GROWN_UP_YEARS = 18;

/**
 * The youngest of those who land, and where families land, the youngest parent of a child aboard: a
 * small child would leave nothing to tell for years. It is known on the first day, so it gives
 * nothing away: this person may lead the town one day, or die in the first year.
 */
export function known(state: ColonyState): Person | null {
  let youngest: Person | null = null;
  let isParent = false;
  for (const person of state.people) {
    if (!isFounder(person)) continue;
    const hasChild = person.children.some((id) => isLandedChild(state.people[id]!));
    if (isParent && !hasChild) continue;
    if (hasChild === isParent && person.bornDay <= (youngest?.bornDay ?? -Infinity)) continue;
    youngest = person;
    isParent = hasChild;
  }
  return youngest;
}

/** Whether somebody walked down the first ramp as a child, and not as the grown child of another. */
function isLandedChild(person: Person): boolean {
  return isFounder(person) && person.bornDay > -GROWN_UP_YEARS * DAYS_PER_YEAR;
}

export function isFounder({ arrivedDay, bornHere }: Person): boolean {
  return arrivedDay <= 0 && !bornHere;
}

/** Everyone who came with the first ship, whatever became of them. */
export function foundersOf(state: ColonyState): Person[] {
  return state.people.filter(isFounder);
}

const first = (person: Person): string => person.name.split(' ')[0]!;

/** Whether somebody lives here on a day. Whoever is born here arrives with their birth. */
export const isHere = ({ arrivedDay, end }: Person, day: number): boolean =>
  arrivedDay <= day && (end === null || end.day > day);

/**
 * The one whose window the way down leads to on a day: whom the visitor met last, or else the one
 * whom everybody gets to know. Null while that person is not born, has not landed, or is gone.
 */
export function hostOn(state: ColonyState, met: number | null, day: number): number | null {
  const person = state.people[met ?? -1] ?? known(state);
  return person && isHere(person, day) ? person.id : null;
}

const homeOn = ({ homes }: Person, day: number): number | null =>
  homes.findLast((home) => home.day <= day)?.house ?? null;

const childWord = ({ female }: Person): string => (female ? 'daughter' : 'son');
const parentWord = ({ female }: Person): string => (female ? 'mother' : 'father');

const her = ({ female }: Person): string => (female ? 'her' : 'his');

/** "her son Luca", or "their 2 children" for a couple. More names would take too much room. */
function childrenOf(person: Person, children: readonly Person[], mate?: Person): string | null {
  const [child] = children;
  if (!child) return null;
  const areTheirs = mate && children.every(({ parents }) => parents?.includes(mate.id));
  const whose = areTheirs ? 'their' : her(person);
  if (children.length > 1) return `${whose} ${children.length} children`;
  return `${whose} ${childWord(child)} ${first(child)}`;
}

/** "her parents Ada and Luca", or "his mother Ada". */
function parentsOf(person: Person, parents: readonly Person[]): string | null {
  const [parent] = parents;
  if (!parent) return null;
  return parents.length > 1
    ? `${her(person)} parents ${parents.map(first).join(' and ')}`
    : `${her(person)} ${parentWord(parent)} ${first(parent)}`;
}

/** Who walked down the first ramp with somebody. Whoever has a family of their own came with that. */
function companyOf(state: ColonyState, person: Person): { mate?: Person; others: Person[] } {
  const people = (ids: readonly number[]): Person[] =>
    ids.map((id) => state.people[id]!).filter(isFounder);
  const [mate] = people(person.partners.filter(({ from }) => from < 0).map(({ id }) => id));
  const children = people(person.children);
  if (mate) return { mate, others: children };
  return { others: children.length > 0 ? children : people(person.parents ?? []) };
}

/**
 * Whom somebody landed with, such as "his partner Mei and their 2 children", or null for whoever
 * came alone. All of them are told, whatever became of them.
 */
export function cameWith(state: ColonyState, person: Person): string | null {
  if (!isFounder(person)) return null;
  const { mate, others } = companyOf(state, person);
  const isChild = others.some(({ id }) => person.children.includes(id));
  const words = [
    mate && `${her(person)} partner ${first(mate)}`,
    isChild ? childrenOf(person, others, mate) : parentsOf(person, others),
  ].filter((part) => part);
  return words.length > 0 ? words.join(' and ') : null;
}

/** The same for the first year, in one line, and who of them is gone by then. */
function cameAlong(state: ColonyState, person: Person, day: number): string | null {
  const along = cameWith(state, person);
  if (!along) return null;
  const { mate, others } = companyOf(state, person);
  const gone = [...(mate ? [mate] : []), ...others].filter((one) => !isHere(one, day));
  const [one] = gone;
  const haveDied = gone.every(({ end }) => end?.kind === 'died');
  const fate = (who: string): string =>
    !one ? '' : ` ${who} ${gone.length === 1 ? 'has' : 'have'} ${haveDied ? 'died' : 'gone home'}.`;
  const names = fate(listOf(gone.map(first)));
  const age = Math.floor((day - person.bornDay) / DAYS_PER_YEAR);
  // Where names are long, "Mei and their son Luca" says as well who Mei is.
  const briefly = along.replace(/^(?:her|his) partner (?=.* and )/, '');
  const atLeast = briefly.replace(/(?:their|her|his) (son|daughter) \S+$/, 'a $1');
  const inShort = `${first(person)}, ${age}, came with`;
  const lines = [
    `${person.name}, ${age}, came with ${along}.${names}`,
    `${person.name}, ${age}, came with ${briefly}.${names}`,
    `${inShort} ${briefly}.${names}`,
    `${inShort} ${atLeast}.${names}`,
    `${inShort} ${atLeast}.${fate(gone.length === 1 ? 'One' : String(gone.length))}`,
  ];
  return lines.find(({ length }) => length <= ROOM) ?? lines.at(-1)!;
}

/** Who of the closest family shares a home with somebody, in words, or who else of it is here. */
function familyOf(state: ColonyState, person: Person, day: number): string {
  const { female } = person;
  const bond = person.partners.findLast(
    ({ from, until }) => from <= day && (until === null || until > day),
  );
  const mate = bond ? state.people[bond.id]! : null;
  const children = person.children
    .map((id) => state.people[id]!)
    .filter((child) => isHere(child, day));
  const house = homeOn(person, day);
  // Everybody who sleeps aboard shares one roof.
  const isAboard = sleepsAboard(state, house, day);
  const isNear = (other: Person): boolean =>
    house === null
      ? isAboard && sleepsAboard(state, homeOn(other, day), day)
      : homeOn(other, day) === house;
  const home: string[] = [];
  const isMateHere = mate !== null && isHere(mate, day);
  if (isMateHere && isNear(mate)) home.push(first(mate));
  const near = children.filter(isNear);
  const own = childrenOf(person, near, isMateHere ? mate : undefined);
  if (own) home.push(own);
  const parents = (person.parents ?? [])
    .map((id) => state.people[id]!)
    .filter((parent) => isHere(parent, day));
  const old = home.length === 0 ? parentsOf(person, parents.filter(isNear)) : null;
  if (old) home.push(old);
  if (home.length > 0) return ` and lives with ${home.join(' and ')}.`;
  // Couples move together only when a house has room for both.
  if (isMateHere) return `. ${female ? 'Her' : 'His'} partner ${first(mate)} lives here too.`;
  const [grown] = children;
  if (grown && children.length === 1)
    return `. ${female ? 'Her' : 'His'} ${childWord(grown)} ${first(grown)} lives here too.`;
  if (grown) return `. ${children.length} children of ${female ? 'hers' : 'his'} live here too.`;
  const [parent] = parents;
  if (parent)
    return `. ${female ? 'Her' : 'His'} ${parentWord(parent)} ${first(parent)} lives here too.`;
  return state.people.some((other) => other !== person && isHere(other, day))
    ? ' and has no family here.'
    : ' and lives here alone.';
}

/** Living descendants of somebody. */
function heirsOf(state: ColonyState, { children }: Person, day: number): number {
  const line = new Set<number>();
  const open = [...children];
  while (open.length > 0) {
    const id = open.pop()!;
    if (line.has(id)) continue;
    line.add(id);
    open.push(...state.people[id]!.children);
  }
  return [...line].filter((id) => isHere(state.people[id]!, day)).length;
}

/** What is left of somebody in the town once they are gone. */
function memoryOf(
  state: ColonyState,
  person: Person,
  here: readonly Person[],
  day: number,
  before: number,
): string {
  const { female } = person;
  const end = person.end!;
  const year = Math.floor(end.day / DAYS_PER_YEAR);
  const when = year === 0 ? 'the first year' : `year ${year}`;
  const fate = `${first(person)} ${end.kind === 'left' ? 'went home' : 'died'} in ${when}.`;
  // Nobody is left who could remember, but whoever got to know them wants to hear the end.
  if (here.length === 0) return fate;
  const her = female ? 'her' : 'him';
  const people = here.length;
  const knew = here.filter(
    ({ arrivedDay, bornDay }) =>
      arrivedDay <= end.day && bornDay <= end.day - MEMORY_YEARS * DAYS_PER_YEAR,
  ).length;
  if (knew === 0) {
    const heirs = heirsOf(state, person, day);
    const line =
      heirs === 0
        ? ''
        : heirs === people
          ? ` Everyone descends from ${her}.`
          : ` ${heirs === 1 ? 'One descends' : `${heirs} descend`} from ${her}.`;
    return `Nobody here has met ${first(person)}.${line}`;
  }
  const isNews = end.day > before || day - end.day < NEWS_YEARS * DAYS_PER_YEAR;
  const whom = isNews ? her : first(person);
  const count =
    people === 1
      ? `The last one here knew ${whom}.`
      : knew === people
        ? `Everyone here knew ${whom}.`
        : `Of ${people} people, ${knew === 1 ? 'one' : knew} knew ${whom}.`;
  if (!isNews) return count;
  return `${fate} ${count}`;
}

/**
 * One or two sentences about somebody on a day. `before` is the last day of which the reader was
 * told, so that nobody is gone without a word.
 */
export function knownLine(
  state: ColonyState,
  person: Person,
  day: number,
  before = Infinity,
): string {
  const here = state.people.filter((other) => isHere(other, day));
  if (!isHere(person, day)) return memoryOf(state, person, here, day, before);
  const age = Math.floor((day - person.bornDay) / DAYS_PER_YEAR);
  const hasFamily =
    person.partners.some(({ from }) => from <= day) ||
    person.children.some((id) => state.people[id]!.bornDay <= day);
  const along = day < DAYS_PER_YEAR ? cameAlong(state, person, day) : null;
  if (along) return along;
  if (day < DAYS_PER_YEAR && !hasFamily)
    return `The youngest of the ${foundersOf(state).length} who came is ${person.name}.`;
  const familyYears = here.length <= VILLAGE ? VILLAGE_YEARS : FAMILY_YEARS;
  if (day < familyYears * DAYS_PER_YEAR)
    return `${first(person)} is ${age}${familyOf(state, person, day)}`;
  const founders = here.filter(isFounder).length;
  return founders === 1
    ? `${first(person)}, ${age}, is the last here from the first ship.`
    : `${first(person)}, ${age}, is one of ${founders} here from the first ship.`;
}

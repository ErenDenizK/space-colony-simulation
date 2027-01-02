/**
 * Who lives where.
 *
 * A home stays in a family. People move only for a reason that anyone could see:
 * their house breaks or is given up, two people marry, a grown child takes an
 * empty house, a house is too full, or a parent's house passes to a child.
 *
 * Where families landed, three things are looked after that a crew without children never needed: a
 * child does not leave the ship without its parents, whole households find a place first, and
 * others make room for them. Where a work crew landed, everything stays as it was, because a rule
 * that moves one bed gives every old colony another story.
 */

import { ageYears, currentHome, living, standing, structuresOf } from '../colony.ts';
import { shipBeds } from '../home-ship.ts';
import { daysOnSite, tellOfMove, tellOfSwaps, type Swap } from '../moving.ts';
import { HOUSE_CAPACITY, HOUSE_CROWDED } from '../content.ts';
import { partyOf } from '../settlers.ts';
import {
  DAYS_PER_YEAR,
  type ColonyContext,
  type ColonyState,
  type Person,
  type Structure,
} from '../types.ts';

/** Below this age, children live with their parents. */
const GROWN_UP = 18;
/** From this age, a grown child takes an empty house when there is one (invented). */
export const OWN_PLACE = 21;
/**
 * A family holds out this long in a broken house before it lodges elsewhere (invented).
 * Most breakdowns are a pump or a door, and are mended within a month.
 */
const PATIENCE_DAYS = 60;
/** Marks a structure that nobody can live in now. */
const NO_HOUSE = -1_000_000;

/** The houses that can take someone in, and how many live in each house. */
interface Town {
  state: ColonyState;
  /** Whether people landed here with their parents and children. */
  hasFamilies: boolean;
  houses: readonly Structure[];
  /** By structure number. A list is much faster to read than a map. */
  load: Int32Array;
  /** Who has left the ship in this step, and for which house. */
  leftShip: Map<number, Person[]>;
  /** Who has given up a bed in this step so that a couple or a family can live together. */
  swaps: Swap[];
}

/**
 * Gives everybody a place to sleep. `closed` is the event that ended the nights aboard, when the
 * beds there are gone in this very step.
 */
export function assignHomes(context: ColonyContext, closed: number | null = null): void {
  const { state } = context;
  const people = living(state);
  const houses = structuresOf(state, 'house');
  const load = new Int32Array(state.structures.length).fill(NO_HOUSE);
  // A house that has just broken down still shelters its own, and takes in nobody else.
  for (const house of standing(state, 'house')) {
    const broke = house.status === 'broken' ? (house.timeline.at(-1)?.day ?? 0) : null;
    if (broke === null || state.clock.day - broke < PATIENCE_DAYS) load[house.id] = 0;
  }
  const hasFamilies = partyOf(context.experiment.colony) === 'families';
  const town: Town = { state, hasFamilies, houses, load, leftShip: new Map(), swaps: [] };

  let claimed = false;
  for (const person of people) {
    const home = currentHome(person);
    if (home !== null) {
      if (load[home] !== NO_HOUSE) load[home]! += 1;
      // Whoever has to leave a broken house means to come back.
      else if (person.claim === null && state.structures[home]!.status === 'broken') {
        person.claim = home;
      }
    }
    if (person.claim !== null) {
      if (state.structures[person.claim]!.status === 'ruined') person.claim = null;
      else claimed = true;
    }
  }
  if (claimed) comeBack(town, people);
  passOn(town);
  moveOut(town, people);
  placeHomeless(town, people);
  // On the last day aboard, everybody takes what there is. Families find each other later.
  if (state.clock.step % 3 === 0 && closed === null) {
    const households = householdsOf(town, people);
    joinFamilies(town, households);
    relieveCrowding(town, households);
    leaveParents(town, households);
  }
  for (const [house, moved] of town.leftShip)
    tellOfMove(state, state.structures[house]!, moved, closed);
  tellOfSwaps(state, town.swaps);
}

/** Whether somebody brought an old parent along: they landed grown up, and with a parent. */
function broughtParent({ bornHere, bornDay, parents }: Person): boolean {
  return !bornHere && parents !== null && bornDay <= -GROWN_UP * DAYS_PER_YEAR;
}

/**
 * Someone, their partner, and the children who still need them. An old parent who landed with one
 * of the two lives with them, until the house is full or somebody new comes into the old one's life.
 */
function householdOf(state: ColonyState, person: Person): Person[] {
  if (!person.bornHere && person.partner === null)
    for (const id of person.children) {
      const child = state.people[id]!;
      if (child.end !== null || !broughtParent(child)) continue;
      const household = householdOf(state, child);
      if (household.includes(person)) return household;
    }
  const household = coreOf(state, person);
  for (const { parents } of household.filter(broughtParent))
    for (const id of parents!) {
      const parent = state.people[id]!;
      const isFree = parent.end === null && parent.partner === null;
      if (isFree && household.length < HOUSE_CAPACITY) household.push(parent);
    }
  return household;
}

/** Someone, their partner, and the children who still need them. */
function coreOf(state: ColonyState, person: Person): Person[] {
  const partner = person.partner === null ? undefined : state.people[person.partner];
  const together = partner && partner.end === null ? partner : undefined;
  if (!together && person.children.length === 0) return [person];
  const household = together ? [person, together] : [person];
  const children = together ? [...person.children, ...together.children] : person.children;
  for (const id of children) {
    const child = state.people[id]!;
    if (child.end !== null || ageYears(state, child) >= GROWN_UP) continue;
    if (!household.includes(child)) household.push(child);
  }
  return household;
}

function livesIn(town: Town, person: Person, house: number): void {
  const before = currentHome(person);
  if (before === house) return;
  if (before !== null && town.load[before] !== NO_HOUSE) town.load[before]! -= 1;
  town.load[house]! += 1;
  // Newborns are carried home, and nobody writes that down.
  if (person.homes.length > 0 && before === null && town.state.ship)
    town.leftShip.set(house, [...(town.leftShip.get(house) ?? []), person]);
  person.homes.push({ day: town.state.clock.day, house });
}

/** How many of a household live in a house now. */
function here(household: readonly Person[], house: number): number {
  let count = 0;
  for (const member of household) if (currentHome(member) === house) count += 1;
  return count;
}

function emptyHouse(town: Town): number | undefined {
  return town.houses.find((house) => town.load[house.id] === 0)?.id;
}

/** The first house that can take this many more. Filling in order keeps a small colony close. */
function houseWithRoom(town: Town, people: number, limit = HOUSE_CAPACITY): number | undefined {
  return town.houses.find((house) => town.load[house.id]! + people <= limit)?.id;
}

/**
 * The house with the most room for this many more. Whoever moves by choice looks for
 * space, so that the next child does not push them on again.
 */
function roomiestHouse(town: Town, people: number): number | undefined {
  let best: number | undefined;
  let least = HOUSE_CAPACITY - people;
  for (const house of town.houses) {
    const load = town.load[house.id]!;
    // An empty house cannot be beaten, and takes a family of any size.
    if (load === 0) return house.id;
    if (load > least) continue;
    best = house.id;
    least = load - 1;
  }
  return best;
}

/** Whether somebody is a child with a living parent, and moves when the parent does. */
function goesWithParents(state: ColonyState, person: Person): boolean {
  return (
    ageYears(state, person) < GROWN_UP &&
    (person.parents ?? []).some((id) => state.people[id]!.end === null)
  );
}

/** A repaired house goes back to those who had to leave it, before anyone else moves in. */
function comeBack(town: Town, people: readonly Person[]): void {
  const { state } = town;
  for (const person of people) {
    const { claim } = person;
    if (claim === null || state.structures[claim]!.status !== 'working') continue;
    // Children go where their parents go.
    if (goesWithParents(state, person)) continue;
    for (const member of householdOf(state, person)) {
      livesIn(town, member, claim);
      member.claim = null;
    }
  }
  for (const person of people) {
    if (person.claim !== null && state.structures[person.claim]!.status === 'working') {
      person.claim = null;
    }
  }
}

/** The house that someone holds: the one they live in, or wait to go back to. */
function houseOf(person: Person): number | null {
  return person.claim ?? currentHome(person);
}

/**
 * When the last adult of a household is gone, a grown child without a house of
 * its own gets it. Otherwise it is free for anyone.
 */
function passOn(town: Town): void {
  const { state, load } = town;
  for (const gone of state.people) {
    if (gone.end?.day !== state.clock.day || gone.children.length === 0) continue;
    const house = houseOf(gone);
    if (house === null || state.structures[house]!.status === 'ruined') continue;
    const partner = gone.partner === null ? undefined : state.people[gone.partner];
    if (partner && partner.end === null && houseOf(partner) === house) continue;
    // A lodger leaves nothing behind: the house stays with those who were there before.
    const since = gone.homes.at(-1)!.day;
    const older = living(state).some(
      (other) =>
        houseOf(other) === house &&
        ageYears(state, other) >= GROWN_UP &&
        other.homes.at(-1)!.day < since,
    );
    if (older) continue;
    const grown = gone.children
      .map((id) => state.people[id]!)
      .filter((child) => child.end === null && ageYears(state, child) >= GROWN_UP);
    if (grown.some((child) => houseOf(child) === house)) continue;
    for (const child of grown) {
      if (child.claim !== null) continue;
      const household = householdOf(state, child);
      const home = currentHome(child);
      // A house that no other household shares is a house of their own.
      if (home !== null && load[home] !== NO_HOUSE && load[home] === here(household, home))
        continue;
      if (load[house] === NO_HOUSE) {
        for (const member of household) member.claim = house;
      } else {
        const others = load[house]! - here(household, house);
        if (others > 0 && others + household.length > HOUSE_CAPACITY) continue;
        for (const member of household) livesIn(town, member, house);
      }
      break;
    }
  }
}

/**
 * While people sleep in the ship, a house goes to those who worked on it longest, with whoever
 * belongs to them, also from another house. When nobody who is left aboard worked on it, whoever
 * finds life in the ship hardest goes first. Later on, a free bed goes to the next of them.
 */
function moveOut(town: Town, people: readonly Person[]): void {
  const { state, load } = town;
  if (shipBeds(state) === 0) return;
  const isAboard = (person: Person): boolean => currentHome(person) === null;
  for (const house of town.houses) {
    if (load[house.id] === NO_HOUSE || load[house.id]! >= HOUSE_CAPACITY) continue;
    const aboard = people.filter(isAboard);
    if (aboard.length === 0) return;
    const work = daysOnSite(house);
    aboard.sort(
      (a, b) => (work.get(b.id) ?? 0) - (work.get(a.id) ?? 0) || a.morale - b.morale || a.id - b.id,
    );
    for (const person of aboard) {
      // A partner or a parent may have been quicker.
      if (!isAboard(person)) continue;
      if (town.hasFamilies && goesWithParents(state, person)) continue;
      const household = householdOf(state, person);
      const coming = household.filter((member) => currentHome(member) !== house.id);
      // A family with more people than beds takes an empty house, or it would never get one.
      const fits =
        load[house.id]! + coming.length <= HOUSE_CAPACITY ||
        (town.hasFamilies && load[house.id] === 0);
      if (!fits) continue;
      for (const member of coming) livesIn(town, member, house.id);
    }
  }
}

/** The living partner and parents of somebody. */
function relativesOf(state: ColonyState, { partner, parents }: Person): Person[] {
  return [partner, ...(parents ?? [])]
    .filter((id) => id !== null)
    .map((id) => state.people[id]!)
    .filter(({ end }) => end === null);
}

function hasRelativeInHouse(state: ColonyState, person: Person): boolean {
  return relativesOf(state, person).some((relative) => currentHome(relative) !== null);
}

/**
 * Those who have a partner or a parent in a house come first, then families that stay together,
 * and at last those who can go anywhere.
 */
function familiesFirst(state: ColonyState, people: readonly Person[]): Person[] {
  const rank = (person: Person): number => {
    if (hasRelativeInHouse(state, person)) return 0;
    return relativesOf(state, person).length > 0 || person.children.length > 0 ? 1 : 2;
  };
  return [...people].sort((a, b) => rank(a) - rank(b));
}

/**
 * Those who have a partner or a parent in a house come first, then whole households, the largest
 * first, because few houses have room for five. Single people find a corner anywhere.
 */
function largestFirst(
  state: ColonyState,
  people: readonly Person[],
  isHomeless: (person: Person) => boolean,
): Person[] {
  const sizes = new Map(
    people
      .filter(isHomeless)
      .map((person) => [person, householdOf(state, person).filter(isHomeless).length]),
  );
  const isGrown = (person: Person): number => (goesWithParents(state, person) ? 0 : 1);
  return people
    .filter(isHomeless)
    .sort(
      (a, b) =>
        Number(hasRelativeInHouse(state, b)) - Number(hasRelativeInHouse(state, a)) ||
        isGrown(b) - isGrown(a) ||
        sizes.get(b)! - sizes.get(a)!,
    );
}

/** The house in which the fewest people live, however many these are. */
function emptiestHouse(town: Town): number | undefined {
  let best: number | undefined;
  for (const { id } of town.houses)
    if (best === undefined || town.load[id]! < town.load[best]!) best = id;
  return best;
}

/** Newborns, newcomers, and those whose house is gone find a bed. */
function placeHomeless(town: Town, people: readonly Person[]): void {
  const { state, load } = town;
  // As long as there is a bunk for everybody, nobody squeezes in with strangers.
  const hasBunks = shipBeds(state) > 0;
  const homeless = (person: Person): boolean => {
    const home = currentHome(person);
    return home === null || load[home] === NO_HOUSE;
  };
  const parentOf = ({ parents }: Person): Person | undefined => {
    const all = (parents ?? []).map((id) => state.people[id]!);
    // Somebody who lost one parent still has the other, and goes where that one has a bed.
    const alive = all.filter(({ end }) => end === null);
    return town.hasFamilies ? (alive.find((one) => !homeless(one)) ?? alive[0]) : all[0];
  };
  const turns = town.hasFamilies
    ? largestFirst(state, people, homeless)
    : state.ship
      ? familiesFirst(state, people)
      : people;
  for (const person of turns) {
    if (!homeless(person)) continue;
    const partner = person.partner === null ? null : state.people[person.partner];
    const parent = parentOf(person);
    const isNewborn = person.homes.length === 0 && person.bornHere;
    const family = [partner, ageYears(state, person) < 20 ? parent : null]
      .filter((relative) => relative && relative.end === null)
      .map((relative) => (relative ? currentHome(relative) : null))
      .find((house) => {
        if (house === null || load[house] === NO_HOUSE) return false;
        // Nobody leaves a newborn alone in the ship, however full the house is.
        if (isNewborn && state.ship) return true;
        // Families keep every child: it squeezes in with its parent, and all move on together.
        if (town.hasFamilies && goesWithParents(state, person)) return true;
        if (state.ship && !hasBunks) return load[house]! < HOUSE_CROWDED;
        return load[house]! < (hasBunks ? HOUSE_CAPACITY : HOUSE_CROWDED - 1);
      });
    if (typeof family === 'number') {
      livesIn(town, person, family);
      continue;
    }
    if (hasBunks) {
      if (currentHome(person) !== null || person.homes.length === 0)
        person.homes.push({ day: state.clock.day, house: null });
      continue;
    }
    // A family that lost its house stays together where it can.
    const household = householdOf(state, person).filter(homeless);
    const together = (limit: number): number | undefined =>
      household.length > 1 ? houseWithRoom(town, household.length, limit) : undefined;
    const shared =
      together(HOUSE_CAPACITY) ??
      (state.ship ? together(HOUSE_CROWDED) : undefined) ??
      // Rather on the floor together for a month than each child with other strangers.
      (town.hasFamilies && household.length > 2 ? emptiestHouse(town) : undefined);
    if (shared !== undefined) {
      for (const member of household) livesIn(town, member, shared);
      continue;
    }
    const bed =
      houseWithRoom(town, 1) ??
      houseWithRoom(town, 1, HOUSE_CROWDED) ??
      // Where the ship was the only other place, people sleep on the floor of a house.
      (state.ship ? emptiestHouse(town) : undefined);
    if (bed !== undefined) livesIn(town, person, bed);
    else if (currentHome(person) !== null || person.homes.length === 0) {
      person.homes.push({ day: state.clock.day, house: null });
    }
  }
}

function householdsOf(town: Town, people: readonly Person[]): Person[][] {
  const { state } = town;
  const seen = new Uint8Array(state.people.length);
  const households: Person[][] = [];
  for (const person of people) {
    if (seen[person.id] || ageYears(state, person) < GROWN_UP) continue;
    const household = householdOf(state, person).filter((member) => !seen[member.id]);
    for (const member of household) seen[member.id] = 1;
    households.push(household);
  }
  return households;
}

/** The house that all of a household share, or null while they live apart. */
function sharedHouse(household: readonly Person[]): number | null {
  const first = currentHome(household[0]!);
  return household.every((member) => currentHome(member) === first) ? first : null;
}

/** Couples who found each other, and children who got separated, come under one roof. */
function joinFamilies(town: Town, households: readonly Person[][]): void {
  const { load } = town;
  for (const household of households) {
    if (household.length === 1 || sharedHouse(household) !== null) continue;
    const own: number[] = [];
    for (const member of household) {
      const home = currentHome(member);
      if (home !== null && load[home] !== NO_HOUSE && !own.includes(home)) own.push(home);
    }
    const others = (house: number): number => load[house]! - here(household, house);
    const fits = (house: number, limit = HOUSE_CAPACITY): boolean =>
      others(house) === 0 || others(house) + household.length <= limit;
    // Where most of them already live, then a house to themselves, then one with room.
    // Two people who found each other squeeze in for a while, if they must.
    const next =
      own.find((house) => here(household, house) > 1 && fits(house)) ??
      own.find((house) => others(house) === 0) ??
      emptyHouse(town) ??
      own.find((house) => fits(house)) ??
      roomiestHouse(town, household.length) ??
      own.find((house) => fits(house, HOUSE_CAPACITY + 1));
    if (next === undefined) {
      if (town.state.ship && household.length === 2) swapBeds(town, household);
      else if (town.hasFamilies) makeRoom(town, household);
      continue;
    }
    for (const member of household) {
      livesIn(town, member, next);
      // A new home by choice ends the wish to go back.
      member.claim = null;
    }
  }
}

/**
 * Where no house has room for a couple that lives apart, somebody without a family gives one of
 * them a bed and takes the free one. That fills no house more than before.
 */
function swapBeds(town: Town, household: readonly Person[]): void {
  const { load } = town;
  const [one, other] = household as [Person, Person];
  for (const [stays, comes] of [
    [one, other],
    [other, one],
  ] as const) {
    const [house, free] = [currentHome(stays), currentHome(comes)];
    if (house === null || free === null) continue;
    if (load[house] === NO_HOUSE || load[free] === NO_HOUSE) continue;
    const [giver] = giversIn(town, house, [stays]);
    if (!giver) continue;
    swap(town, { stays, comes, giver, house, free });
    return;
  }
}

/**
 * Who can leave a house without leaving anybody of their own, whoever has moved least so far
 * first, and of these the one who came last.
 */
function giversIn({ state }: Town, house: number, family: readonly Person[]): Person[] {
  return living(state)
    .filter(
      (person) =>
        currentHome(person) === house &&
        !family.includes(person) &&
        person.homes.at(-1)!.day < state.clock.day &&
        ageYears(state, person) >= GROWN_UP &&
        householdOf(state, person).length === 1 &&
        !(person.parents ?? []).some((id) => currentHome(state.people[id]!) === house),
    )
    .sort(
      (a, b) =>
        a.homes.length - b.homes.length || b.homes.at(-1)!.day - a.homes.at(-1)!.day || a.id - b.id,
    );
}

function swap(town: Town, change: Swap): void {
  const { comes, giver, house, free } = change;
  livesIn(town, giver, free);
  livesIn(town, comes, house);
  // A new home by choice ends the wish to go back.
  giver.claim = null;
  comes.claim = null;
  town.swaps.push(change);
}

/**
 * The same for a family that is spread over houses. They come together where the most people of the
 * house can go, and children whose parent is there come first. Nobody is taken away from a partner or
 * a parent beside them: those of the family who share that house move together, or not at all.
 */
function makeRoom(town: Town, household: readonly Person[]): void {
  const { state, load } = town;
  const isGrown = (one: Person): boolean => ageYears(state, one) >= GROWN_UP;
  const membersIn = (house: number): Person[] =>
    household.filter((one) => currentHome(one) === house);
  const hasParentIn = ({ parents }: Person, house: number): boolean =>
    (parents ?? []).some((id) => membersIn(house).some((one) => one.id === id));
  const homes = [...new Set(household.map(currentHome))].filter(
    (house): house is number => house !== null && load[house] !== NO_HOUSE,
  );
  const places = homes
    .filter((house) => membersIn(house).some(isGrown))
    .map((house) => {
      const groups = homes
        .filter((home) => home !== house)
        .flatMap((home) => {
          const members = membersIn(home);
          const isSettled = members.some(
            (one) =>
              members.some(({ id }) => id === one.partner) ||
              (!isGrown(one) && hasParentIn(one, home)),
          );
          return isSettled ? [members] : members.map((one) => [one]);
        });
      return { house, groups, givers: giversIn(town, house, household) };
    });
  const missing = ({ groups, givers }: (typeof places)[number]): number =>
    Math.max(0, groups.flat().length - givers.length);
  places.sort(
    (a, b) =>
      missing(a) - missing(b) ||
      a.groups.flat().length - b.groups.flat().length ||
      a.house - b.house,
  );
  for (const { house, groups, givers } of places) {
    const comers: Person[] = [];
    // A child who sleeps apart from every parent is brought to one, and to nobody else.
    const isLoneChild = ([one, other]: readonly Person[]): boolean => !other && !isGrown(one!);
    const rank = (group: readonly Person[]): number =>
      !isLoneChild(group) ? 1 : hasParentIn(group[0]!, house) ? 0 : 2;
    groups.sort((a, b) => rank(a) - rank(b) || a[0]!.id - b[0]!.id);
    for (const group of groups) {
      if (comers.length + group.length > givers.length) continue;
      const parents = group[0]!.parents ?? [];
      if (rank(group) === 2 && !comers.some(({ id }) => parents.includes(id))) continue;
      comers.push(...group);
    }
    if (comers.length === 0) continue;
    const there = membersIn(house);
    comers.forEach((comes, i) => {
      const stays =
        there.find(({ id }) => (comes.parents ?? []).includes(id)) ??
        there.find(({ id }) => comes.partner === id) ??
        there.find(isGrown)!;
      swap(town, { stays, comes, giver: givers[i]!, house, free: currentHome(comes)! });
    });
    return;
  }
}

/**
 * Households leave a crowded house while another can take them. Lodgers who wait
 * for their own house go first, then single people, then whoever came last.
 */
function relieveCrowding(town: Town, households: readonly Person[][]): void {
  const { state, load } = town;
  const waiting = households.flatMap((household) => {
    const house = sharedHouse(household);
    if (house === null || load[house]! <= HOUSE_CAPACITY) return [];
    const adults = household.filter((member) => ageYears(state, member) >= GROWN_UP);
    return [
      {
        household,
        house,
        stays: household[0]!.claim === null ? 1 : 0,
        family: household.length === 1 ? 0 : 1,
        since: Math.min(...adults.map((adult) => adult.homes.at(-1)!.day)),
      },
    ];
  });
  waiting.sort(
    (a, b) =>
      a.stays - b.stays ||
      a.family - b.family ||
      b.since - a.since ||
      b.household[0]!.id - a.household[0]!.id,
  );
  if (town.hasFamilies)
    // Single people find a corner anywhere, but a family of five only in an empty house.
    for (const { household, house } of [...waiting].sort(
      (a, b) => b.household.length - a.household.length,
    )) {
      if (load[house]! <= HOUSE_CROWDED || load[house] === household.length) continue;
      const empty = household.length > 1 ? emptyHouse(town) : undefined;
      if (empty === undefined) break;
      for (const member of household) livesIn(town, member, empty);
    }
  for (const { household, house } of waiting) {
    // Whoever has just moved is no longer there, and a family alone in its house would only be as crowded in another.
    if (currentHome(household[0]!) !== house) continue;
    if (load[house]! <= HOUSE_CAPACITY || load[house] === household.length) continue;
    const next =
      roomiestHouse(town, household.length) ??
      // Nobody stays on the floor while there is a corner to squeeze into somewhere else.
      (state.ship && load[house]! > HOUSE_CROWDED
        ? houseWithRoom(town, household.length, HOUSE_CROWDED)
        : undefined);
    if (next === undefined) continue;
    for (const member of household) livesIn(town, member, next);
  }
}

/** Grown children who still live with a parent take a house that stands empty. */
function leaveParents(town: Town, households: readonly Person[][]): void {
  const { state } = town;
  for (const household of households) {
    const house = sharedHouse(household);
    if (house === null || household[0]!.claim !== null) continue;
    const grown = household.some(
      (member) =>
        ageYears(state, member) >= OWN_PLACE &&
        (member.parents ?? []).some((id) => {
          const parent = state.people[id]!;
          return (
            parent.end === null && currentHome(parent) === house && !household.includes(parent)
          );
        }),
    );
    if (!grown) continue;
    const next = emptyHouse(town);
    if (next === undefined) return;
    for (const member of household) livesIn(town, member, next);
  }
}

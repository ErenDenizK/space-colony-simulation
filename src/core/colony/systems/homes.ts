/**
 * Who lives where.
 *
 * A home stays in a family. People move only for a reason that anyone could see:
 * their house breaks or is given up, two people marry, a grown child takes an
 * empty house, a house is too full, or a parent's house passes to a child.
 */

import { ageYears, currentHome, living, standing, structuresOf } from '../colony.ts';
import { shipBeds } from '../home-ship.ts';
import { daysOnSite, tellOfMove, tellOfSwaps, type Swap } from '../moving.ts';
import { HOUSE_CAPACITY, HOUSE_CROWDED } from '../content.ts';
import type { ColonyContext, ColonyState, Person, Structure } from '../types.ts';

/** Below this age, children live with their parents. */
const GROWN_UP = 18;
/** From this age, a grown child takes an empty house when there is one (invented). */
const OWN_PLACE = 21;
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
  houses: readonly Structure[];
  /** By structure number. A list is much faster to read than a map. */
  load: Int32Array;
  /** Who has left the ship in this step, and for which house. */
  leftShip: Map<number, Person[]>;
  /** Who has given up a bed in this step so that a couple can live together. */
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
  const town: Town = { state, houses, load, leftShip: new Map(), swaps: [] };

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

/** Someone, their partner, and the children who still need them. */
function householdOf(state: ColonyState, person: Person): Person[] {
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

/** A repaired house goes back to those who had to leave it, before anyone else moves in. */
function comeBack(town: Town, people: readonly Person[]): void {
  const { state } = town;
  for (const person of people) {
    const { claim } = person;
    if (claim === null || state.structures[claim]!.status !== 'working') continue;
    // Children go where their parents go.
    const follows =
      ageYears(state, person) < GROWN_UP &&
      (person.parents ?? []).some((id) => state.people[id]!.end === null);
    if (follows) continue;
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
      const household = householdOf(state, person);
      const coming = household.filter((member) => currentHome(member) !== house.id);
      const fits = (group: readonly Person[]): boolean =>
        load[house.id]! + group.length <= HOUSE_CAPACITY;
      if (!fits(coming)) continue;
      for (const member of coming) livesIn(town, member, house.id);
    }
  }
}

/**
 * Those who have a partner or a parent in a house come first, then families that stay together,
 * and at last those who can go anywhere.
 */
function familiesFirst(state: ColonyState, people: readonly Person[]): Person[] {
  const rank = (person: Person): number => {
    const family = [person.partner, ...(person.parents ?? [])].filter((id) => id !== null);
    const relatives = family.map((id) => state.people[id]!).filter(({ end }) => end === null);
    if (relatives.some((relative) => currentHome(relative) !== null)) return 0;
    return relatives.length > 0 || person.children.length > 0 ? 1 : 2;
  };
  return [...people].sort((a, b) => rank(a) - rank(b));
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
  for (const person of state.ship ? familiesFirst(state, people) : people) {
    if (!homeless(person)) continue;
    const partner = person.partner === null ? null : state.people[person.partner];
    const parent = person.parents ? state.people[person.parents[0]] : null;
    const isNewborn = person.homes.length === 0 && person.bornHere;
    const family = [partner, ageYears(state, person) < 20 ? parent : null]
      .filter((relative) => relative && relative.end === null)
      .map((relative) => (relative ? currentHome(relative) : null))
      .find((house) => {
        if (house === null || load[house] === NO_HOUSE) return false;
        // Nobody leaves a newborn alone in the ship, however full the house is.
        if (isNewborn && state.ship) return true;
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
    const shared = together(HOUSE_CAPACITY) ?? (state.ship ? together(HOUSE_CROWDED) : undefined);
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
      if (town.state.ship) swapBeds(town, household);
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
  const { state, load } = town;
  if (household.length !== 2) return;
  const [one, other] = household as [Person, Person];
  for (const [stays, comes] of [
    [one, other],
    [other, one],
  ] as const) {
    const [house, free] = [currentHome(stays), currentHome(comes)];
    if (house === null || free === null) continue;
    if (load[house] === NO_HOUSE || load[free] === NO_HOUSE) continue;
    const givers = living(state).filter(
      (person) =>
        currentHome(person) === house &&
        person.id !== stays.id &&
        person.homes.at(-1)!.day < state.clock.day &&
        ageYears(state, person) >= GROWN_UP &&
        householdOf(state, person).length === 1 &&
        !(person.parents ?? []).some((id) => currentHome(state.people[id]!) === house),
    );
    // Whoever has moved least so far, and of these the one who came last.
    const [giver] = givers.sort(
      (a, b) =>
        a.homes.length - b.homes.length || b.homes.at(-1)!.day - a.homes.at(-1)!.day || a.id - b.id,
    );
    if (!giver) continue;
    livesIn(town, giver, free);
    livesIn(town, comes, house);
    // A new home by choice ends the wish to go back.
    giver.claim = null;
    comes.claim = null;
    town.swaps.push({ stays, comes, giver, house, free });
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
  for (const { household, house } of waiting) {
    // A family alone in its house would only be as crowded in another.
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

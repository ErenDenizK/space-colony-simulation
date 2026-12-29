/** Friends, grief, and quarrels: what people mean to each other, and what a death leaves behind. */

import { clamp } from '../../math.ts';
import {
  ageYears,
  currentHome,
  eventsOf,
  fate,
  living,
  luck,
  luckOfEach,
  record,
} from '../colony.ts';
import { isAlone, quarrelOf, tiesOf, wordFor, type Tie } from '../ties.ts';
import {
  DAYS_PER_YEAR,
  STEP_DAYS,
  type ColonyContext,
  type ColonyEvent,
  type ColonyState,
  type ColonySystem,
  type EventCause,
  type Ground,
  type Occupation,
  type Person,
} from '../types.ts';

/** Friendships begin four times a year. */
const MEETING_STEPS = 9;
/** Chance per quarter that somebody who has room for a friend finds one (invented). */
const MEETING_CHANCE = 0.2;
/** Below this age, children have playmates, but the record does not follow them. */
const FIRST_FRIENDS_YEARS = 6;
const GROWN_UP = 16;
const PLAYMATE_DAYS = 3 * DAYS_PER_YEAR;

/**
 * What one death takes from the morale of all others together. It falls first on those who were
 * close to the dead, and what is left of it on everybody. The sum is the same as before anyone
 * had friends, so that ties move grief and do not add to it (invented).
 */
const GRIEF_OF_A_DEATH = 2.2;
/** What a partner feels, the most that one loss can take. Weaker ties take their share. */
const GRIEF_OF_A_PARTNER = 0.55;
/** Whoever goes home is missed too, but is alive (invented). */
const PARTING = 0.5;
/** Grief fades to a third in this time. A friend is missed for about four years (measured). */
const GRIEF_DAYS = 420;
const DEEPEST_GRIEF = 0.55;

/** Chance that the closest of the dead blames somebody (invented). */
const BLAME_CHANCE = 0.25;
/** Chance that a friend of both sides stops seeing one of them (invented). */
const SIDES_CHANCE = 0.35;
/** Chance per quarter that two people speak again without a reason (invented). */
const PEACE_CHANCE = 0.012;
/** The same at a grave that both of them stand at (invented). */
const GRAVE_CHANCE = 0.5;

function livesAlone(person: Person): boolean {
  return person.alone.at(-1)?.until === null;
}

function friendsHere(state: ColonyState, person: Person): number {
  let count = 0;
  for (const id of person.friends) {
    const { a, b, until } = state.ties.friendships[id]!;
    if (until === null && state.people[a === person.id ? b : a]!.end === null) count += 1;
  }
  return count;
}

function befriend(
  context: ColonyContext,
  one: Person,
  other: Person,
  ground: Ground,
  strength: number,
): void {
  const { state } = context;
  const { friendships } = state.ties;
  const [a, b] = one.id < other.id ? [one.id, other.id] : [other.id, one.id];
  one.friends.push(friendships.length);
  other.friends.push(friendships.length);
  friendships.push({ a, b, ground, strength, from: state.clock.day, until: null });
}

function areStrangers(state: ColonyState, a: Person, b: Person): boolean {
  if (a.id === b.id || a.partner === b.id) return false;
  if (a.children.includes(b.id) || b.children.includes(a.id)) return false;
  if (a.parents && b.parents && a.parents.some((id) => b.parents!.includes(id))) return false;
  for (const id of a.friends) {
    const tie = state.ties.friendships[id]!;
    if (tie.a === b.id || tie.b === b.id) return false;
  }
  return quarrelOf(state, a.id, b.id) === null;
}

/** How many friends somebody looks for, for life: one to five, on top of the family. */
function roomForFriends(context: ColonyContext, person: Person): number {
  return fate(context.experiment, 'friends', person.id).integer(1, 5);
}

/** Those who landed together have trained together, and know each other from the first day. */
function welcomeShip(context: ColonyContext, people: readonly Person[]): void {
  const { state } = context;
  const { day } = state.clock;
  const came = people.filter(
    (person) =>
      !person.bornHere &&
      (person.arrivedDay === day || (day === STEP_DAYS && person.arrivedDay === 0)),
  );
  if (came.length < 2) return;
  const grown = came.filter((person) => ageYears(state, person) >= GROWN_UP);
  const isPlaymate = (person: Person, other: Person): boolean =>
    other !== person &&
    ageYears(state, other) >= FIRST_FRIENDS_YEARS &&
    ageYears(state, other) < GROWN_UP &&
    Math.abs(other.bornDay - person.bornDay) <= PLAYMATE_DAYS;
  for (const person of came) {
    const age = ageYears(state, person);
    if (age < FIRST_FRIENDS_YEARS) continue;
    const near = age >= GROWN_UP ? grown : came.filter((other) => isPlaymate(person, other));
    if (near.length === 0) continue;
    const random = luck(context, 'crew-friends', person.id);
    // One old friend among the newcomers, and two or three in the first crew.
    const known = day === STEP_DAYS ? roomForFriends(context, person) - 1 : 1;
    for (let i = friendsHere(state, person); i < known; i += 1) {
      const other = random.pick(near);
      if (areStrangers(state, person, other) && friendsHere(state, other) < 5)
        befriend(context, person, other, 'ship', random.between(0.3, 0.6));
    }
  }
}

function groupBy<K>(
  people: readonly Person[],
  key: (person: Person) => K | null,
): Map<K, Person[]> {
  const groups = new Map<K, Person[]>();
  for (const person of people) {
    const of = key(person);
    if (of === null) continue;
    const group = groups.get(of);
    if (group) group.push(person);
    else groups.set(of, [person]);
  }
  return groups;
}

/** People become friends with those they already spend their days with. */
function meet(context: ColonyContext, people: readonly Person[]): void {
  const { state } = context;
  const old = people.filter((person) => ageYears(state, person) >= FIRST_FRIENDS_YEARS);
  const houses = groupBy(old, currentHome);
  const trades = groupBy<Occupation>(old, (person) => person.occupation);
  const pupils = old.filter((person) => person.occupation === null);
  const chances = luckOfEach(context, 'friendship');
  for (const person of old) {
    const random = chances(person.id);
    if (!random.chance(MEETING_CHANCE)) continue;
    if (friendsHere(state, person) >= roomForFriends(context, person)) continue;
    const child = person.occupation === null;
    const home = currentHome(person);
    const atHome = home !== null && random.chance(0.35);
    const group = atHome ? houses.get(home)! : child ? pupils : trades.get(person.occupation!)!;
    const other = random.pick(group);
    if (!areStrangers(state, person, other)) continue;
    if (friendsHere(state, other) > roomForFriends(context, other)) continue;
    if (child !== (other.occupation === null)) continue;
    if (child && Math.abs(other.bornDay - person.bornDay) > PLAYMATE_DAYS) continue;
    const ground = atHome ? 'house' : child ? 'childhood' : 'work';
    befriend(context, person, other, ground, random.between(0.25, 0.6));
  }
}

/** Whoever learns a trade learns it from somebody. */
function findTeacher(context: ColonyContext, people: readonly Person[]): void {
  const { state } = context;
  for (const person of people) {
    if (person.occupation === null) continue;
    const age = state.clock.day - person.bornDay - GROWN_UP * DAYS_PER_YEAR;
    if (age < 0 || age >= STEP_DAYS) continue;
    const masters = people.filter(
      (other) =>
        other.occupation === person.occupation &&
        ageYears(state, other) >= 25 &&
        areStrangers(state, person, other),
    );
    if (masters.length === 0) continue;
    const random = luck(context, 'teacher', person.id);
    const [one, two] = [random.pick(masters), random.pick(masters)];
    befriend(
      context,
      person,
      one.skill > two.skill ? one : two,
      'teaching',
      random.between(0.3, 0.6),
    );
  }
}

const firstName = (person: Person): string => person.name.split(' ')[0]!;

/** Somebody with what they were to a person, such as "her brother Musa Silva". */
function named(person: Person, other: Person): string {
  const word = wordFor(person, other);
  return word ? `${person.female ? 'her' : 'his'} ${word} ${other.name}` : other.name;
}

/** In a small place everybody hears of it. */
function newsWeight(state: ColonyState): 0 | 1 {
  return living(state).length < 150 ? 1 : 0;
}

/** The one whom the closest of the dead blame, and what they say about it. */
function findBlamed(
  context: ColonyContext,
  event: ColonyEvent,
  dead: Person,
  griever: Person,
): { person: Person; why: string } | null {
  const { state } = context;
  const random = luck(context, 'blamed', dead.id);
  const oneOf = (trade: Occupation): Person | null => {
    const group = living(state).filter(
      (other) =>
        other.occupation === trade &&
        other.id !== griever.id &&
        ageYears(state, other) >= GROWN_UP &&
        !tiesOf(state, griever.id).some(
          (tie) => tie.person === other.id && tie.relation !== 'friend',
        ),
    );
    return group.length > 0 ? random.pick(group) : null;
  };
  // Whoever let the rule go that would have saved the dead.
  for (const cause of event.causes) {
    const behind = 'event' in cause ? state.log[cause.event]! : null;
    if (behind?.kind !== 'rule' || behind.people.length === 0) continue;
    const person = state.people[behind.people[0]!]!;
    if (person.end === null && person.id !== griever.id)
      return { person, why: 'who had let the old rule go' };
  }
  switch (dead.end!.cause) {
    case 'accident': {
      const person = dead.occupation && oneOf(dead.occupation);
      return person ? { person, why: `who was beside ${firstName(dead)} that day` } : null;
    }
    case 'illness': {
      // The log may have named who looks after the dead since the day they fell ill.
      const named = event.causes
        .map((cause) => ('event' in cause ? state.log[cause.event]! : null))
        .find((cause) => cause?.kind === 'illness')?.people[1];
      const isNear = tiesOf(state, griever.id).some(
        ({ person: id, relation }) => id === named && relation !== 'friend',
      );
      const nurse = named === undefined ? null : state.people[named]!;
      const person = !nurse
        ? oneOf('medic')
        : nurse.end || nurse.id === griever.id || isNear
          ? null
          : nurse;
      return person ? { person, why: `who had cared for ${firstName(dead)}` } : null;
    }
    case 'decompression':
    case 'fire': {
      const person = oneOf('engineer');
      return person ? { person, why: 'who had looked after those walls' } : null;
    }
    case 'hunger':
    case 'thirst':
    case 'cold':
    case 'suffocation': {
      const { leader } = state.society.council;
      const person = leader === null ? null : state.people[leader]!;
      if (!person || person.end || person.id === griever.id) return null;
      return { person, why: 'who leads the council' };
    }
    default:
      return null;
  }
}

function fallOut(
  context: ColonyContext,
  event: ColonyEvent,
  dead: Person,
  close: readonly Tie[],
): void {
  const { state } = context;
  const nearest = close
    .map((tie) => ({ tie, person: state.people[tie.person]! }))
    .find(({ person }) => person.end === null && ageYears(state, person) >= GROWN_UP);
  if (!nearest || nearest.tie.strength < 0.4 || !nearest.tie.speaking) return;
  if (!luck(context, 'blame', dead.id).chance(BLAME_CHANCE)) return;
  const griever = nearest.person;
  const blamed = findBlamed(context, event, dead, griever);
  if (!blamed || quarrelOf(state, griever.id, blamed.person.id)) return;
  const { person, why } = blamed;
  const { quarrels, friendships } = state.ties;
  const entry = record(state, {
    kind: 'tie',
    weight: newsWeight(state),
    text: `${griever.name}, the ${wordFor(dead, griever)} of ${dead.name}, no longer speaks to ${person.name}, ${why}.`,
    causes: [{ event: event.id }],
    people: [griever.id, person.id],
  });
  griever.quarrels.push(quarrels.length);
  person.quarrels.push(quarrels.length);
  quarrels.push({
    a: griever.id,
    b: person.id,
    since: state.clock.day,
    until: null,
    event: entry,
    over: dead.id,
  });
  // Friends of both have to choose, and keep the one who matters more to them.
  for (const mine of griever.friends) {
    const one = friendships[mine]!;
    if (one.until !== null) continue;
    const both = one.a === griever.id ? one.b : one.a;
    const other = person.friends
      .map((id) => friendships[id]!)
      .find((tie) => tie.until === null && (tie.a === both || tie.b === both));
    if (!other || !luck(context, 'sides', both).chance(SIDES_CHANCE)) continue;
    (one.strength < other.strength ? one : other).until = state.clock.day;
  }
}

/** Two who stand at the same grave may speak again. */
function meetAtGrave(
  context: ColonyContext,
  dead: Person,
  close: readonly Tie[],
  event: number,
): void {
  const { state } = context;
  const here = new Set(close.map((tie) => tie.person));
  for (const { person: id } of close) {
    for (const number of state.people[id]!.quarrels) {
      const quarrel = state.ties.quarrels[number]!;
      const other = quarrel.a === id ? quarrel.b : quarrel.a;
      if (quarrel.until !== null || quarrel.a !== id || !here.has(other)) continue;
      if (state.people[id]!.end || state.people[other]!.end) continue;
      if (!luck(context, 'grave', number).chance(GRAVE_CHANCE)) continue;
      quarrel.until = state.clock.day;
      const years = Math.floor((state.clock.day - quarrel.since) / DAYS_PER_YEAR);
      record(state, {
        kind: 'tie',
        weight: newsWeight(state),
        text: `At the grave of ${dead.name}, ${state.people[quarrel.a]!.name} and ${state.people[other]!.name} speak again${years > 1 ? `, after ${years} years` : ''}.`,
        causes: [{ event }, { event: quarrel.event }],
        people: [quarrel.a, quarrel.b],
      });
    }
  }
}

function mourn(context: ColonyContext, event: ColonyEvent): void {
  const { state } = context;
  const died = event.kind === 'death';
  let given = 0;
  const bereaved = new Map<Person, Person>();
  const losses = event.people.map((id) => ({
    gone: state.people[id]!,
    close: tiesOf(state, id, state.clock.day - 1),
  }));
  for (const { gone, close } of losses) {
    for (const { person: id, strength } of close) {
      const person = state.people[id]!;
      if (person.end) continue;
      const share = strength * GRIEF_OF_A_PARTNER * (died ? 1 : PARTING);
      given += Math.min(share, DEEPEST_GRIEF - person.grief);
      if (person.misses === null || share >= person.grief) person.misses = gone.id;
      person.grief = Math.min(DEEPEST_GRIEF, person.grief + share);
      bereaved.set(person, gone);
    }
  }
  if (died) state.ties.common += Math.max(0, GRIEF_OF_A_DEATH * losses.length - given);
  const alone = [...bereaved].filter(
    ([person]) =>
      !livesAlone(person) &&
      ageYears(state, person) >= FIRST_FRIENDS_YEARS &&
      isAlone(state, person),
  );
  for (const [person] of alone) person.alone.push({ since: state.clock.day, until: null });
  const [only] = alone;
  if (only) {
    const [person, gone] = only;
    const names = alone.map(([one]) => `${one.name}, ${Math.floor(ageYears(state, one))}`);
    record(state, {
      kind: 'tie',
      weight: newsWeight(state),
      text:
        alone.length === 1
          ? `Since ${named(person, gone)} ${died ? 'died' : 'left'}, ${names[0]}, has nobody here.`
          : `${names.length} people have nobody here any more: ${names.slice(0, 3).join('; ')}${names.length > 3 ? '; and others' : ''}.`,
      causes: [{ event: event.id }],
      people: alone.map(([one]) => one.id),
    });
  }
  if (!died) return;
  const first = losses[0]!;
  meetAtGrave(context, first.gone, first.close, event.id);
  fallOut(context, event, first.gone, first.close);
}

function settle(context: ColonyContext): void {
  const { state } = context;
  state.ties.quarrels.forEach((quarrel, id) => {
    if (quarrel.until !== null) return;
    if (state.people[quarrel.a]!.end || state.people[quarrel.b]!.end) return;
    if (luck(context, 'peace', id).chance(PEACE_CHANCE)) quarrel.until = state.clock.day;
  });
}

export const tiesSystem: ColonySystem = {
  id: 'ties',
  purpose: 'Follows who becomes a friend of whom, who mourns, and who does not speak to whom.',
  reads: ['clock', 'society'],
  writes: ['ties', 'people', 'log'],
  step(context) {
    const { state } = context;
    const people = living(state);
    const fade = 1 - STEP_DAYS / GRIEF_DAYS;
    state.ties.common *= fade;
    for (const person of people) {
      if (person.grief === 0) continue;
      person.grief *= fade;
      if (person.grief > 0.01) continue;
      person.grief = 0;
      person.misses = null;
    }
    // Everyone who has gone today is in the last lines of the log.
    const news: ColonyEvent[] = [];
    for (let i = state.log.length - 1; i >= 0 && state.log[i]!.day === state.clock.day; i -= 1) {
      const event = state.log[i]!;
      if (event.kind === 'death' || event.kind === 'departure') news.unshift(event);
    }
    for (const event of news) mourn(context, event);
    welcomeShip(context, people);
    findTeacher(context, people);
    if (state.clock.step % MEETING_STEPS !== 0) return;
    settle(context);
    meet(context, people);
    for (const person of people) {
      const alone = isAlone(state, person);
      if (alone === livesAlone(person)) continue;
      if (alone) person.alone.push({ since: state.clock.day, until: null });
      else person.alone.at(-1)!.until = state.clock.day;
    }
  },
};

/** What the losses of the last years take from somebody's morale now. */
export function griefOf(state: ColonyState, person: Person, people: number): number {
  return clamp(person.grief + state.ties.common / people, 0, DEEPEST_GRIEF);
}

/** Half a year, for which the loss of a partner weighs the most. */
const FIRST_MONTHS = 183;

/**
 * How much likelier a natural death is without the others, from 0. After the loss of a partner,
 * the risk is 41% higher for half a year and 14% afterward (measured). Whoever has few people
 * around them dies half as often again (measured, as odds, on Earth).
 */
export function lonelyRisk(state: ColonyState, person: Person): number {
  if (livesAlone(person)) return 0.5;
  if (person.partner !== null) return 0;
  const last = person.partners.at(-1);
  if (last?.end !== 'died') return 0;
  return state.clock.day - last.until! < FIRST_MONTHS ? 0.41 : 0.14;
}

/** The death or departure that left somebody without the one they had. */
export function lossOf(state: ColonyState, person: Person): EventCause[] {
  const partner = person.partners.at(-1);
  const id = partner?.end ? partner.id : person.misses;
  const end = id === null ? null : state.people[id]!.end;
  return end ? [{ event: end.event }] : [];
}

/** Below this morale somebody thinks of the ship. Friends move the line. */
const LEAVING_MORALE = 0.38;
/** The same for somebody without anyone to consider. */
const LEAVING_ALONE = 0.33;
/** How far those who stay, or those who go, can move it (invented). */
const PULL = 0.1;
/** Somebody who went home still pulls for this long. */
const PULL_DAYS = 4 * DAYS_PER_YEAR;

interface Pull {
  /** From -1, where everybody close stays, to 1, where they go. */
  sum: number;
  strongest: Person | null;
}

function pullOn(state: ColonyState, party: readonly Person[], going: ReadonlySet<number>): Pull {
  const { day } = state.clock;
  let sum = 0;
  let most = 0;
  let strongest: Person | null = null;
  const inside = new Set(party.map((person) => person.id));
  const add = (other: Person, weight: number): void => {
    sum += weight;
    if (Math.abs(weight) <= most) return;
    most = Math.abs(weight);
    strongest = other;
  };
  for (const person of party) {
    if (person.occupation === null) continue;
    for (const { person: id, strength, speaking } of tiesOf(state, person.id)) {
      if (speaking && !inside.has(id)) add(state.people[id]!, going.has(id) ? strength : -strength);
    }
    for (const id of person.friends) {
      const { a, b, until, strength } = state.ties.friendships[id]!;
      const other = state.people[a === person.id ? b : a]!;
      if (until !== null || other.end?.kind !== 'left') continue;
      const share = 1 - (day - other.end.day) / PULL_DAYS;
      if (share > 0) add(other, strength * share);
    }
  }
  return { sum: clamp(sum, -1, 1), strongest };
}

/** The families that take the next ship. Each looks at whom the others would leave behind. */
export function whoGoes(context: ColonyContext, parties: readonly Person[][]): Person[][] {
  const { state } = context;
  const tempted = parties
    .map((party) => ({
      party,
      morale: Math.min(
        1,
        ...party.filter((one) => one.occupation !== null).map((one) => one.morale),
      ),
    }))
    .filter(({ morale }) => morale < LEAVING_MORALE + PULL);
  let going = new Set<number>();
  let chosen: Person[][] = [];
  for (let round = 0; round < 4; round += 1) {
    const now = tempted.filter(
      ({ party, morale }) => morale < LEAVING_MORALE + PULL * pullOn(state, party, going).sum,
    );
    chosen = now.map(({ party }) => party);
    const next = new Set(chosen.flatMap((party) => party.map((person) => person.id)));
    if (next.size === going.size) break;
    going = next;
  }
  return chosen;
}

/** More people than this on one ship leave for a reason that they share. */
const A_FEW = 4;

/**
 * Whoever would have gone before there were friends, and stays because of one of them. Tells of
 * one at most, the one who had the most reason to go.
 */
export function tellWhoStays(
  context: ColonyContext,
  parties: readonly Person[][],
  leavers: readonly Person[],
  ship: number,
): void {
  const { state } = context;
  const going = new Set(leavers.map((person) => person.id));
  let best: Person | null = null;
  for (const party of parties) {
    if (party.some((person) => going.has(person.id))) continue;
    for (const person of party)
      if (person.occupation !== null && person.morale < (best?.morale ?? LEAVING_ALONE))
        best = person;
  }
  if (!best) return;
  const friend = tiesOf(state, best.id).find(
    ({ person, speaking }) =>
      speaking && person !== best.partner && state.people[person]!.occupation !== null,
  );
  if (!friend) return;
  const other = state.people[friend.person]!;
  record(state, {
    kind: 'tie',
    weight: newsWeight(state),
    text: `${best.name} could go home on this ship, and stays with ${named(best, other)}.`,
    causes: [{ event: ship }],
    people: [best.id, other.id],
  });
}

/** Why the first of a group goes home, with a name, a reason, and how many go along. */
export function whyTheFirstGoes(
  state: ColonyState,
  leavers: readonly Person[],
): { text: string; causes: EventCause[] } | null {
  const grown = leavers.filter((person) => person.occupation !== null);
  if (grown.length === 0) return null;
  const { day } = state.clock;
  const first = grown.reduce((best, person) => (person.morale < best.morale ? person : best));
  const others = leavers.length - 1;
  const along =
    others === 0 ? '' : `, and ${others === 1 ? 'one other goes' : `${others} others go`} along`;
  const ago = (then: number): string => {
    const years = Math.round((day - then) / DAYS_PER_YEAR);
    return years < 1 ? 'months' : years === 1 ? 'a year' : `${years} years`;
  };
  // A crowd does not leave over one death. Something else is wrong then.
  const [short] = Object.values(state.shortages).sort((a, b) => b.depth - a.depth);
  const wrong = leavers.length > A_FEW && short ? [{ event: short.event }] : [];
  const missed = first.misses === null ? null : state.people[first.misses]!;
  if (missed?.end && first.grief > 0.05) {
    const { kind, event } = missed.end;
    return {
      text: `${first.name} goes home, ${ago(missed.end.day)} after ${named(first, missed)} ${kind === 'died' ? 'died' : 'left'}${along}.`,
      causes: [...wrong, { event }],
    };
  }
  return { text: `${first.name} goes home${along}.`, causes: wrong };
}

const EXODUS_DAYS = 10 * DAYS_PER_YEAR;
/** Share of the people whose departure empties a place. */
const EXODUS_SHARE = 0.2;

/** Where more went home than died, and that emptied the place: the ship that took the most. */
export function exodus(state: ColonyState): EventCause[] {
  const recent = (kind: 'departure' | 'death'): ColonyEvent[] =>
    eventsOf(state, kind).filter((event) => state.clock.day - event.day < EXODUS_DAYS);
  const count = (events: readonly ColonyEvent[]): number =>
    events.reduce((sum, event) => sum + event.people.length, 0);
  const departures = recent('departure');
  const gone = count(departures);
  if (gone < EXODUS_SHARE * (gone + living(state).length) || gone < count(recent('death')))
    return [];
  const most = departures.reduce((best, event) =>
    event.people.length > best.people.length ? event : best,
  );
  return [{ event: most.id }];
}

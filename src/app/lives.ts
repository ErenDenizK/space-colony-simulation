/**
 * Finds the few lives in a record that are worth an evening.
 *
 * A thousand people may live and die in one colony, and most of their lives resemble each other.
 * Nothing is invented here: rare facts that the record holds are looked for in every life, and
 * those with the rarest ones are offered.
 */

import { countOf, listOf, spokenAge, structureName } from '../core/colony/colony.ts';
import {
  DAYS_PER_YEAR,
  type ColonyEvent,
  type ColonyState,
  type DeathCause,
  type Person,
} from '../core/colony/types.ts';
import { clamp } from '../core/math.ts';
import type { Beat } from './beats.ts';
import { sharesOf, sleepsAboard } from './building-words.ts';
import { cameWith, known } from './known.ts';
import { ageAt, HOW_ONE_DIES } from './people.ts';

/** One thing that happened to somebody. */
interface Fact {
  readonly day: number;
  /** A sentence for the day itself. */
  readonly text: string;
  /** A few words that make someone want to know more, such as "an orphan at nine". */
  readonly hook?: string;
  /** How rare it is, from 0 for what happens to everyone. */
  readonly value: number;
  /** Facts of one kind are worth telling only once among the lives that are offered. */
  readonly kind: string;
}

export interface Life {
  readonly person: number;
  readonly name: string;
  /** Two or three rare facts in one line. */
  readonly hook: string;
  /** Days on which it begins and ends in this place. */
  readonly from: number;
  readonly until: number;
  readonly moments: readonly Beat[];
}

/** Causes that nobody would call the common end of a life. */
const VIOLENT: ReadonlySet<DeathCause> = new Set<DeathCause>([
  'accident',
  'decompression',
  'hunger',
  'thirst',
  'cold',
  'suffocation',
  'radiation',
  'the fall of the platform',
]);
/** Age up to which the loss of a parent marks a childhood. */
const CHILDHOOD_YEARS = 16;
/** Years in one house that are worth telling. */
const ONE_HOUSE_YEARS = 45;
/** Years in this place that a life needs, to be worth following. */
const LEAST_YEARS = 18;

/** Years of silence between two people that are worth telling. */
const SILENT_YEARS = 12;
/** Years without anybody close that are worth telling. */
const LONELY_YEARS = 3;

const first = (person: Person): string => person.name.split(' ')[0]!;

const yearsOn = ({ bornDay }: Person, day: number): number => (day - bornDay) / DAYS_PER_YEAR;
const ageOn = (person: Person, day: number): number => Math.floor(yearsOn(person, day));

function homeOn(person: Person, day: number): number | null {
  return person.homes.findLast((home) => home.day <= day)?.house ?? null;
}

const SMALL = ['no', 'one', 'two', 'three', 'four', 'five', 'six', 'seven', 'eight', 'nine'];
const inWords = (count: number): string => SMALL[count] ?? String(count);

/** What only the whole record can tell, gathered once for all lives. */
interface Record {
  state: ColonyState;
  /** The last day of the record, or the day of the end. */
  now: number;
  firstborn: Person | null;
  /** The founder who outlived the others, and the day from which on nobody else was left. */
  lastFounder: { person: Person; since: number } | null;
  /** The one who was still there when everyone else was gone. */
  lastOfAll: Person | null;
  elections: Map<number, ColonyEvent[]>;
  /** People who died in a house behind a broken wall, by day and house. */
  breaches: Map<string, Person[]>;
}

function read(state: ColonyState): Record {
  const now = state.outcome?.day ?? state.clock.day;
  const elections = new Map<number, ColonyEvent[]>();
  for (const event of state.log) {
    const [leader] = event.people;
    if (event.kind !== 'election' || leader === undefined) continue;
    elections.set(leader, [...(elections.get(leader) ?? []), event]);
  }
  const breaches = new Map<string, Person[]>();
  for (const person of state.people) {
    if (person.end?.cause !== 'decompression') continue;
    const house = homeOn(person, person.end.day - 1);
    if (house === null) continue;
    const key = `${house} ${person.end.day}`;
    breaches.set(key, [...(breaches.get(key) ?? []), person]);
  }
  const founders = state.people
    .filter(({ arrivedDay, bornHere }) => arrivedDay <= 0 && !bornHere)
    .sort((a, b) => (a.end?.day ?? Infinity) - (b.end?.day ?? Infinity));
  const [before, lastOne] = founders.slice(-2);
  const alone = before?.end && lastOne && (lastOne.end?.day ?? now) - before.end.day > 400;
  const died = state.outcome?.kind === 'died-out';
  const last = died ? state.people.filter(({ end }) => end?.day === now) : [];
  return {
    state,
    now,
    firstborn: state.people.find((person) => person.bornHere) ?? null,
    lastFounder: alone ? { person: lastOne, since: before.end!.day } : null,
    lastOfAll: last.length === 1 ? last[0]! : null,
    elections,
    breaches,
  };
}

/** How somebody died, in words that fit behind "died". */
function howItEnded(cause: DeathCause | null | undefined): string {
  return cause ? ` ${HOW_ONE_DIES[cause]}` : '';
}

const childWord = (child: Person): string => (child.female ? 'daughter' : 'son');
const parentWord = (parent: Person): string => (parent.female ? 'mother' : 'father');

/** What the dead were to somebody, so that a list of names says whom it is about. */
function related(person: Person, other: Person): string {
  const name = first(other);
  if (person.parents?.includes(other.id)) return `${name}, the ${parentWord(other)},`;
  if (person.children.includes(other.id)) return `${name}, the ${childWord(other)},`;
  if (person.partner === other.id || other.partner === person.id) return `${name}, the partner,`;
  return name;
}

/** The days that somebody spends in this place. */
function spanOf({ now }: Record, person: Person): { from: number; until: number } {
  return {
    from: Math.max(0, person.bornHere ? person.bornDay : person.arrivedDay),
    until: person.end?.day ?? now,
  };
}

/** What marks one life, the first thing first. */
function factsOf(record: Record, person: Person): Fact[] {
  const { state, firstborn, lastFounder, lastOfAll } = record;
  const facts: Fact[] = [];
  const { from, until } = spanOf(record, person);
  const add = (kind: string, value: number, day: number, text: string, hook?: string): void => {
    if (day <= until) facts.push({ kind, value, day, text, ...(hook ? { hook } : {}) });
  };
  const people = (ids: readonly number[]): Person[] =>
    ids.map((id) => state.people[id]).filter((one) => one !== undefined);

  // The night on which the wall of one's own house broke
  let night: number | null = null;
  for (const [key, dead] of record.breaches) {
    const [house, day] = key.split(' ').map(Number) as [number, number];
    if (day <= person.arrivedDay || day >= until || homeOn(person, day - 1) !== house) continue;
    night = day;
    const number = state.structures[house]?.number;
    const names = dead.map((other) => related(person, other)).sort((a, b) => b.length - a.length);
    // What somebody was to them stands between commas: "Ada, the mother,".
    const last = names.pop()!;
    const others = names.length > 1 ? names.map((name) => name.replace(/,?$/, ',')) : names;
    const gone = [...others, ...(names.length > 0 ? ['and'] : []), last].join(' ');
    add(
      'the wall',
      4,
      day,
      `The wall of House ${number} breaks. ${gone} ${dead.length === 1 ? 'dies' : 'die'}, and ${first(person)} lives.`,
      `who lived when the wall of House ${number} broke`,
    );
    break;
  }

  // The beginning
  const parents = people(person.parents ?? []);
  const along = cameWith(state, person);
  if (person === firstborn)
    add(
      'firstborn',
      5,
      person.bornDay,
      `${first(person)} is the first child of this world.`,
      'the first child of this world',
    );
  else if (person.bornHere)
    add(
      'born',
      0,
      person.bornDay,
      `${first(person)} is born${parents.length === 2 ? `, the child of ${first(parents[0]!)} and ${first(parents[1]!)}` : ''}.`,
    );
  else
    add(
      'arrived',
      0,
      Math.max(0, person.arrivedDay),
      `${first(person)}, ${ageOn(person, person.arrivedDay)}, steps off ${person.arrivedDay <= 0 ? 'the first ship' : 'a ship'}${along ? ` with ${along}` : ''}.`,
    );

  // Losses in childhood
  const lost = parents
    .filter(({ end }) => end?.kind === 'died' && ageOn(person, end.day) < CHILDHOOD_YEARS)
    .filter(({ end }) => end!.day >= person.bornDay)
    .sort((a, b) => a.end!.day - b.end!.day);
  const [one] = lost;
  // Whoever landed with one parent has only that one to lose.
  const last = lost.length === parents.length ? lost.at(-1) : undefined;
  if (one && one !== last && one.end!.day !== last?.end!.day) {
    const violent = VIOLENT.has(one.end!.cause!);
    add(
      'lost a parent',
      violent ? 2 : 1,
      one.end!.day,
      `${first(one)}, the ${parentWord(one)}, dies${howItEnded(one.end!.cause)}. ${first(person)} is ${spokenAge(yearsOn(person, one.end!.day))}.`,
    );
  }
  if (last) {
    const { day, cause } = last.end!;
    const age = ageOn(person, day);
    const both = one !== last && one!.end!.day === day;
    const when = age < 1 ? 'before the first birthday' : null;
    const isOrphan = `${first(person)} is an orphan ${when ?? `at ${age}`}.`;
    add(
      'orphan',
      4,
      day,
      day === night
        ? isOrphan // Who died that night has just been told.
        : both
          ? `Both parents die on one day${howItEnded(cause)}. ${first(person)} is ${spokenAge(yearsOn(person, day))}.`
          : `${first(last)}, the ${parentWord(last)}, dies${howItEnded(cause)}. ${isOrphan}`,
      `an orphan ${when ?? `at ${inWords(age)}`}`,
    );
  }

  // A family of one's own
  const children = people(person.children).sort((a, b) => a.bornDay - b.bornDay);
  const [eldest] = children;
  // Whoever landed with them did not see them born here.
  if (eldest?.bornHere)
    add(
      'parent',
      0.2,
      eldest.bornDay,
      children.length === 1
        ? `${first(eldest)} is born, a ${childWord(eldest)} and the only child.`
        : `${first(eldest)} is born, a ${childWord(eldest)} and the first of ${inWords(children.length)} children.`,
    );
  const buried = children
    .filter(({ end }) => end?.kind === 'died' && end.day <= until)
    .sort((a, b) => a.end!.day - b.end!.day);
  // Children who die of one thing within a year are told in one breath.
  const griefs: Person[][] = [];
  for (const child of buried) {
    const last = griefs.at(-1)?.at(-1);
    const { day, cause } = child.end!;
    if (last && last.end!.cause === cause && day - last.end!.day < DAYS_PER_YEAR)
      griefs.at(-1)!.push(child);
    else griefs.push([child]);
  }
  for (const grief of griefs) {
    const { day, cause } = grief[0]!.end!;
    const last = grief === griefs.at(-1) && buried.length > 1;
    const all = buried.length === children.length;
    const howMany = !all
      ? `${inWords(buried.length)} of ${inWords(children.length)}`
      : buried.length === 2
        ? 'both'
        : `all ${inWords(children.length)}`;
    add(
      last ? 'buried children' : 'buried a child',
      1.2 * grief.length,
      day,
      grief.length === 1
        ? `${first(grief[0]!)}, the ${childWord(grief[0]!)}, dies${howItEnded(cause)}, ${ageAt(grief[0]!, day)}.`
        : `${listOf(grief.map((child) => `${first(child)}, ${spokenAge(yearsOn(child, child.end!.day))}`))}: ${inWords(grief.length)} children die${howItEnded(cause)}.`,
      last ? `who outlived ${howMany} children` : undefined,
    );
  }

  // Homes
  // Whoever slept in the ship until there was a house begins with that house.
  const cameFromShip = sleepsAboard(state, person.homes[0]?.house ?? null, from);
  const home = cameFromShip ? person.homes.find(({ house }) => house !== null) : person.homes[0];
  const settled = person.homes.every(({ house }) => house === null || house === home?.house);
  const since = cameFromShip && home ? home.day : from;
  if (home && home.house !== null && settled && until - since > ONE_HOUSE_YEARS * DAYS_PER_YEAR) {
    const number = state.structures[home.house]?.number;
    const day = since + ONE_HOUSE_YEARS * DAYS_PER_YEAR;
    const elsewhere = cameFromShip ? 'in no other house' : 'nowhere else';
    const text = `${first(person)} has lived in House ${number} for ${ONE_HOUSE_YEARS} years, and ${elsewhere}.`;
    add(
      'one house',
      1.6,
      day,
      text,
      `who never lived ${cameFromShip ? 'in any house' : 'anywhere'} but House ${number}`,
    );
  }

  if (cameFromShip && home && home.house !== null) {
    const house = state.structures[home.house]!;
    const isFirst = house.kind === 'house' && house.number === 1 && home.day - house.doneDay < 10;
    add(
      'out of the ship',
      isFirst ? 1.5 : 0.2,
      home.day,
      `${first(person)} moves from the ship into ${structureName(house)}.`,
      isFirst ? 'one of the first who slept in a house here' : undefined,
    );
  }

  // What they built with their own hands, while the town began
  const shares = sharesOf(state, person.id, until);
  const isDone = ({ site }: (typeof shares)[number]): boolean => 'doneDay' in site;
  const led = shares.filter((share) => share.isLead && isDone(share));
  if (led.length > 0) {
    const { site, last } = led[0]!;
    add(
      'led a site',
      site.number === 1 ? 2 : 1,
      last,
      `${structureName(site)} is finished. ${first(person)} has led the work.`,
      led.length > 2
        ? `who led the work on ${inWords(led.length)} buildings`
        : `who led the work on ${structureName(site)}`,
    );
  }
  const longest = shares
    .filter((share) => !share.isLead && share.isLongest && isDone(share))
    .sort((a, b) => b.days - a.days)[0];
  if (longest)
    add(
      'worked longest',
      0.8,
      longest.last,
      `${structureName(longest.site)} is finished. Nobody has worked on it longer than ${first(person)}: ${countOf(longest.days, 'day')}.`,
    );

  const widowed = person.partners.filter(
    ({ id, until: day, end }) => end === 'died' && state.people[id]!.end?.day === day,
  );
  for (const bond of person.partners) {
    const partner = state.people[bond.id]!;
    // In a town that stood on the first day, people came as couples as far as anybody knows, and
    // families were couples long before.
    if (bond.from > from + (state.ship ? 0 : DAYS_PER_YEAR))
      add('together', 0.2, bond.from, `${first(person)} and ${first(partner)} are a couple now.`);
    const i = widowed.indexOf(bond);
    // Those who die on one day leave nobody behind.
    if (i < 0 || bond.until! >= until) continue;
    add(
      i === 0 ? 'widowed' : 'widowed again',
      i === 0 ? 0.8 : 3,
      bond.until!,
      `${first(partner)} dies${howItEnded(partner.end!.cause)}. ${first(person)} is ${i === 0 ? 'alone' : 'alone again'}, at ${ageOn(person, bond.until!)}.`,
      i > 0 && i === widowed.length - 1
        ? `widowed ${i === 1 ? 'twice' : `${inWords(i + 1)} times`}`
        : undefined,
    );
  }

  // Those they did not speak to, and the years without anybody
  for (const id of person.quarrels) {
    const { a, b, since, until: peace, over } = state.ties.quarrels[id]!;
    const other = state.people[a === person.id ? b : a]!;
    const ended = Math.min(until, other.end?.day ?? Infinity, peace ?? Infinity);
    const years = Math.floor((ended - since) / DAYS_PER_YEAR);
    const dead = state.people[over]!;
    const rare = years >= SILENT_YEARS;
    add(
      'silence',
      rare ? 2.5 : 1,
      since,
      a === person.id
        ? `${first(person)} no longer speaks to ${first(other)}, since ${first(dead)} died.`
        : `${first(other)} no longer speaks to ${first(person)}, since ${first(dead)} died.`,
      rare
        ? `who did not speak with ${first(other)} for ${years} years${ended === peace ? '' : ', to the end'}`
        : undefined,
    );
    if (peace !== null && peace === ended)
      add('peace', 1.5, peace, `${first(person)} and ${first(other)} speak again.`);
  }
  for (const { since, until: over } of person.alone) {
    const years = Math.floor((Math.min(until, over ?? Infinity) - since) / DAYS_PER_YEAR);
    if (years < LONELY_YEARS) continue;
    add(
      'nobody left',
      2.5,
      since,
      `Nobody whom ${first(person)} was close to lives here any more.`,
      `who had nobody for ${years} years`,
    );
    break;
  }

  // What the town remembers
  const [election] = record.elections.get(person.id) ?? [];
  if (election) {
    const again = parents.some(({ id }) => record.elections.has(id));
    const age = ageOn(person, election.day);
    add(
      'leader',
      again ? 5 : 2.5,
      election.day,
      `${first(person)} is chosen to lead the council, at ${age}${again ? ', as a parent was before' : ''}.`,
      again ? 'who led the council as a parent had' : 'who led the council',
    );
  }
  if (person === lastFounder?.person)
    add(
      'last founder',
      4.5,
      lastFounder.since,
      `Of those who came with the first ship, ${first(person)} is the last.`,
      'the last who had come with the first ship',
    );

  // The end
  if (person.end) {
    const { end } = person;
    const age = ageOn(person, end.day);
    if (person === lastOfAll)
      add(
        'last of all',
        6,
        end.day,
        `${first(person)} is the last. Then nobody is left.`,
        'the last of all',
      );
    else if (end.kind === 'left')
      add(
        'left',
        1,
        end.day,
        `${first(person)} boards a ship and leaves, ${ageAt(person, end.day)}.`,
      );
    else
      add(
        'died',
        age >= 90 ? 1.5 : 0,
        end.day,
        `${first(person)} dies${howItEnded(end.cause)}, ${ageAt(person, end.day)}.`,
        age >= 90 ? `who lived to ${age}` : undefined,
      );
  }
  // Whoever died that night has been named already.
  return facts
    .filter(({ day, kind, hook }) => day !== night || kind === 'the wall' || hook)
    .sort((a, b) => a.day - b.day);
}

function hookOf(facts: readonly Fact[]): string {
  const best = facts
    .filter(({ hook }) => hook !== undefined)
    .sort((a, b) => b.value - a.value)
    .slice(0, 2)
    .sort((a, b) => a.day - b.day)
    .map(({ hook }) => hook!);
  return best.join(', ');
}

/** The lives that hold the rarest facts, as different from each other as possible. */
export function findLives(state: ColonyState, count = 3): Life[] {
  const record = read(state);
  const all = state.people
    .map((person) => {
      const { from, until } = spanOf(record, person);
      if (until - from < LEAST_YEARS * DAYS_PER_YEAR) return null;
      const facts = factsOf(record, person);
      const value = facts.reduce((sum, fact) => sum + fact.value, 0);
      return { person, facts, value, from, until, kinds: facts.filter((one) => one.hook) };
    })
    .filter((life) => life !== null && life.kinds.length > 0) as {
    person: Person;
    facts: Fact[];
    kinds: Fact[];
    value: number;
    from: number;
    until: number;
  }[];
  const chosen: typeof all = [];
  while (chosen.length < count) {
    let best: (typeof all)[number] | null = null;
    let most = 2;
    for (const life of all) {
      if (chosen.includes(life)) continue;
      let value = life.value;
      for (const other of chosen) {
        for (const { kind, value: weight } of life.kinds)
          if (other.kinds.some((one) => one.kind === kind)) value -= weight * 0.8;
        // Lives in different times show more of the town.
        const shared = Math.min(life.until, other.until) - Math.max(life.from, other.from);
        value -= 2 * clamp(shared / (life.until - life.from), 0, 1);
      }
      if (value > most) {
        most = value;
        best = life;
      }
    }
    if (!best) break;
    chosen.push(best);
  }
  const lives = chosen.map(({ person, facts }) => tell(record, person, facts));
  // The visitor has already met one of them at the window, so that life can always be followed.
  const met = known(state);
  if (met && !lives.some(({ person }) => person === met.id))
    lives.splice(count - 1, 1, { ...lifeOf(state, met), hook: hookOfTheMet(state, met) });
  return lives;
}

/** Why somebody was at the window on the first day. */
function hookOfTheMet(state: ColonyState, met: Person): string {
  const along = cameWith(state, met);
  return along ? `who came with ${along}` : 'the youngest of the first ship';
}

/** The life of anyone, however ordinary. */
export function lifeOf(state: ColonyState, person: Person): Life {
  const record = read(state);
  return tell(record, person, factsOf(record, person));
}

function tell(record: Record, person: Person, facts: readonly Fact[]): Life {
  return {
    person: person.id,
    name: person.name,
    hook: hookOf(facts),
    ...spanOf(record, person),
    moments: facts.map(({ day, text, value }) => ({
      day,
      event: null,
      text,
      after: '',
      weight: value >= 4 ? 2 : 1,
      span: 30,
    })),
  };
}

/** What somebody leaves behind, in one or two sentences. */
export function whatRemains(state: ColonyState, person: Person): string {
  const heirs = new Set<number>();
  const open = [...person.children];
  while (open.length > 0) {
    const id = open.pop()!;
    if (heirs.has(id)) continue;
    heirs.add(id);
    open.push(...(state.people[id]?.children ?? []));
  }
  const living = [...heirs].filter((id) => state.people[id]?.end === null).length;
  if (heirs.size === 0) return `${first(person)} had no children.`;
  if (living === 0) return `None of ${first(person)}’s descendants live here now.`;
  return `${countOf(living, 'person', 'people')} who ${living === 1 ? 'lives' : 'live'} here now ${living === 1 ? 'descends' : 'descend'} from ${first(person)}.`;
}

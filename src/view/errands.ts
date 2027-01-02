/**
 * Who is outside, where they go, and why.
 *
 * Everything here is read from the finished run, so any day has the same errands, whether a visitor
 * plays forward, plays back, or jumps. Who has a reason to go is in the record. That somebody is on
 * the way at this very hour is how the picture reads it, as it does for the lamps in the rooms.
 */

import { inBedOn, tradeOn } from '../core/colony/colony.ts';
import { crewOn, openSites } from '../core/colony/sites.ts';
import type { Stone } from '../core/colony/stones.ts';
import { quarrelOf, tiesOf, type Tie } from '../core/colony/ties.ts';
import {
  DAYS_PER_YEAR,
  type ColonyState,
  type Occupation,
  type Person,
  type Structure,
  type StructureKind,
} from '../core/colony/types.ts';
import { RandomStream } from '../core/random.ts';
import { isEvening } from './bench.ts';
import { choiceOf } from './choice.ts';
import {
  circlesOf,
  enoughOf,
  isEveningOf,
  meetingAt,
  stillIn,
  type Circle,
  type CirclesOn,
} from './circles.ts';
import { isByHand } from './by-hand.ts';
import { BOARDING_DAYS } from './pad.ts';
import { gameAt, playingOf, type Playing, type PlayingOn } from './play.ts';

import { GROWN } from './stance.ts';
import { inGroups } from './together.ts';
import { isTimeOf, visitsOf, type VisitsOn } from './visits.ts';
import { ABOARD, awakeAtHome, habitOf, statusAt } from './windows.ts';

export { ABOARD };

/** Reasons to go out. Whoever has several follows the first one. */
export const ERRANDS = [
  'new stone',
  'old stone',
  'from the ship',
  'to the ship',
  'move in',
  'repair',
  'newborn',
  'build',
  'carry',
  'play',
  'school',
  'together',
  'visit',
  'square',
  'work',
] as const;
/** `home` is no reason to go out, but the way back from anywhere. */
export type ErrandKind = (typeof ERRANDS)[number] | 'home';

/** The hour of which `canSpare` asks for the circles of a day: a large page stands still there. */
const EVENING = 0.77;

/** These are rare, so the picture never leaves one out. */
export const RARE: ReadonlySet<ErrandKind> = new Set<ErrandKind>([
  'new stone',
  'old stone',
  'from the ship',
  'to the ship',
  'move in',
  'repair',
  'newborn',
]);

/**
 * Where an errand leads: to a structure, to the stone of somebody, to the plot on which people build,
 * to a circle, to children who play, or to a place of the town. The hold is that of the ship, at the foot of its ramp.
 */
export type Goal =
  | { readonly structure: number }
  | { readonly stone: number }
  | { readonly site: number }
  | { readonly circle: Circle }
  | { readonly play: Playing }
  | { readonly place: 'pad' | 'square' | 'hold' | 'yard' | 'shelves' };

export interface Errand {
  readonly kind: ErrandKind;
  /** Whoever has the reason comes first. The others come along. */
  readonly people: readonly number[];
  /** The house that they come from and go back to, or `ABOARD`. */
  readonly home: number;
  readonly to: Goal;
  /** Where they fetch what they carry. They go back and forth between it and the goal. */
  readonly from?: Goal;
  /** Whom it is about: the dead, the newborn, or whoever is visited. */
  readonly about?: number;
  /**
   * All who come to a circle this time, or play now. Its other members are ill, needed elsewhere, or
   * have gone home from the game.
   */
  readonly comers?: readonly number[];
  /** The structure in which they are before it, if that is not their home. */
  readonly leaves?: number;
  /** The hour at which it is over, as a share of the day. Whoever cannot be there before it stays. */
  readonly until?: number;
  /** Set for those who come back from it when they are first seen. They go home once. */
  readonly isReturn?: true;
}

/** A circle that could meet now, and those of its members who can come. */
export interface Coming {
  readonly circle: Circle;
  readonly people: readonly number[];
}
/** Tells which circles meet, of all that could. `homes` tells who lives in which house. */
export type Choose = (
  coming: readonly Coming[],
  circles: readonly Circle[],
  homes: ReadonlyMap<number, number>,
) => ReadonlySet<Circle>;

/** Somebody without an errand. */
export interface Idle {
  readonly person: number;
  readonly ageYears: number;
  /** Those who do not speak with them on that day. Nobody is put into one group with them. */
  readonly apart: readonly number[];
}

/** What a day holds for those who go out. */
export interface Outings {
  readonly errands: readonly Errand[];
  /** By house, those without an errand who are old enough to walk outside. */
  readonly idle: ReadonlyMap<number, readonly Idle[]>;
  /** Where everybody sleeps who is here and has a bed: a house, or `ABOARD`. */
  readonly homes: ReadonlyMap<number, number>;
  /** People who are here. */
  readonly living: number;
  /** All circles of the day, whatever the hour is, so that each keeps its place beside the others. */
  readonly circles?: readonly Circle[] | undefined;
  /** The same for the groups of children who play, or no group where nobody plays on this day. */
  readonly playing?: readonly Playing[] | undefined;
}

/** Age from which a child goes to school and comes along, in years. */
const WALKS_ALONG = 6;
/** Below this age, a parent brings a child to school, in years. */
const BROUGHT = 9;
/** Days after a stone is set in which the family goes there. */
const NEW_STONE_DAYS = 40;
/** Days after the day of a death, in each later year. */
const REMEMBERED_DAYS = 10;
/** Days after a landing in which newcomers walk from the ship. */
const SHIP_DAYS = 20;
const NEWBORN_DAYS = 20;
/** How much the dead have to have meant to those who come in later years. */
const CLOSE = 0.5;
/** Most people who walk together. */
export const MOST_TOGETHER = 3;
/** In a storm, in an outbreak, or below the rays of a giant, this share is lower, and no child plays. */
const PLAYS_FROM = 0.95;
/** Shares of people who are on their way to work, by whether their work is outside (invented). */
const OUTDOOR_WAYS = 0.42;
const INDOOR_WAYS = 0.12;
/** Hours of the day shift at a site, and between which somebody still keeps watch there. */
const SHIFT = { from: 0.27, to: 0.8, watch: [0.2, 0.95] } as const;
/** Most whom the picture shows at one site and at all of them, and with crates before the hold. */
const AT_SITE = 4;
const AT_SITES = 12;
const AT_HOLD = 4;
/** Those who work through the night at a house, by a lamp. */
const BY_NIGHT = 2;
/** Most who look at a plot before work begins there. */
const MEASURES = 2;
const OUTDOOR_TRADES: ReadonlySet<Occupation> = new Set<Occupation>([
  'builder',
  'miner',
  'engineer',
]);

/** Where each trade works. The first kind that stands counts. */
export const WORKPLACES: Record<Occupation, readonly StructureKind[]> = {
  grower: ['greenhouse'],
  medic: ['clinic'],
  teacher: ['school'],
  miner: ['water-plant', 'foundry'],
  engineer: [
    'workshop',
    'reactor',
    'battery-bank',
    'oxygen-plant',
    'heat-well',
    'solar-field',
    'wind-turbine',
  ],
  builder: ['workshop', 'foundry', 'electronics-works'],
};

const within = (hour: number, from: number, to: number): boolean => hour > from && hour < to;

const ways = new Map<number, number>();
/** How seldom somebody is on the way to work, from 0 to 1. It never changes. */
function luckOutside(person: number): number {
  let luck = ways.get(person);
  if (luck === undefined) ways.set(person, (luck = new RandomStream('outside', person).uniform()));
  return luck;
}

/** Days since something that happens again on the same day of every later year. */
const sinceDayOfYear = (days: number): number => days % DAYS_PER_YEAR;

/** Nobody goes out in a storm without need. Tells who still does. */
const daresAt =
  (outdoors: number) =>
  ({ id }: Person): boolean =>
    outdoors >= 1 || (id * 0.618034) % 1 < outdoors;

/** Everybody who is here on a day, and where they live. */
class Here {
  readonly people: Person[] = [];
  readonly houses = new Map<number, Person[]>();
  readonly working = new Map<StructureKind, number[]>();
  readonly broken: Structure[] = [];
  readonly homes = new Map<number, number>();
  private readonly busy = new Set<number>();

  private readonly state: ColonyState;
  readonly day: number;
  readonly clock: number | null;
  private readonly stayIn: ReadonlySet<number>;
  private readonly inBed: ReadonlySet<number>;
  /** Those who are neither at home nor on an errand, such as whoever sits on the bench. */
  private readonly elsewhere: ReadonlySet<number>;

  constructor(
    state: ColonyState,
    day: number,
    clock: number | null,
    stayIn: ReadonlySet<number>,
    elsewhere: ReadonlySet<number>,
  ) {
    this.elsewhere = elsewhere;
    this.state = state;
    this.day = day;
    this.clock = clock;
    this.stayIn = stayIn;
    this.inBed = inBedOn(state, day);
    for (const person of state.people) {
      if (person.arrivedDay > day || person.bornDay > day) continue;
      if (person.end && person.end.day <= day) continue;
      const asleep = person.homes.findLast((home) => home.day <= day)?.house ?? null;
      const house = asleep ?? (state.ship && state.ship.aboard > 0 ? ABOARD : null);
      this.people.push(person);
      if (house === null) continue;
      this.homes.set(person.id, house);
      const others = this.houses.get(house);
      if (others) others.push(person);
      else this.houses.set(house, [person]);
    }
    for (const structure of state.structures) {
      const status = statusAt(structure, day);
      if (status === 'broken') this.broken.push(structure);
      if (status !== 'working') continue;
      const others = this.working.get(structure.kind);
      if (others) others.push(structure.id);
      else this.working.set(structure.kind, [structure.id]);
    }
  }

  person(id: number): Person {
    return this.state.people[id]!;
  }
  isHere(id: number): boolean {
    const { arrivedDay, bornDay, end } = this.person(id);
    return arrivedDay <= this.day && bornDay <= this.day && (!end || end.day > this.day);
  }
  homeOf({ id }: Person): number | undefined {
    return this.homes.get(id);
  }
  age({ bornDay }: Person): number {
    return (this.day - bornDay) / DAYS_PER_YEAR;
  }
  /** The hour by which somebody lives. Without a star, that is the shift that they keep. */
  hour({ id }: Person): number {
    if (this.clock !== null) return this.clock;
    const { shift } = habitOf(id);
    return shift < 0.34 ? 0.33 : shift < 0.68 ? 0.74 : 0.5;
  }
  isFree({ id }: Person): boolean {
    const isIn = this.stayIn.has(id) || this.inBed.has(id);
    return !this.busy.has(id) && !isIn && this.homes.has(id);
  }
  /** Whether somebody can be visited: at home, awake, well, and without an errand of their own. */
  isIn({ id }: Person): boolean {
    const isAway = this.busy.has(id) || this.elsewhere.has(id) || !this.homes.has(id);
    return (
      !isAway && !this.inBed.has(id) && awakeAtHome({ person: id, followed: false }, this.clock)
    );
  }
  isOut({ id }: Person): boolean {
    return !awakeAtHome({ person: id, followed: false }, this.clock);
  }
  /** Whether two people speak with each other. Strangers do. */
  readonly speak = (one: Person, other: Person): boolean =>
    quarrelOf(this.state, one.id, other.id, this.day) === null;
  /** Everybody with whom somebody has a quarrel. */
  apartFrom({ id, quarrels }: Person): number[] {
    return quarrels.flatMap((number) => {
      const { a, b, since, until } = this.state.ties.quarrels[number]!;
      return since <= this.day && (until === null || until > this.day) ? [a === id ? b : a] : [];
    });
  }
  /** Where the people of a house go who have a trade, or null if no such place is in use. */
  workplaceOf(trade: Occupation, home: number): number | null {
    const places = WORKPLACES[trade].map((kind) => this.working.get(kind)).find(Boolean);
    return places ? choiceOf(home, places) : null;
  }
  take(people: readonly Person[]): number[] {
    for (const { id } of people) this.busy.add(id);
    return people.map(({ id }) => id);
  }
  partnerOf(person: Person): Person | null {
    const bond = person.partners.find(
      ({ from, until }) => from <= this.day && (until === null || until > this.day),
    );
    return bond && this.isHere(bond.id) ? this.person(bond.id) : null;
  }
}

/** What the picture knows and the record does not. */
export interface Around {
  readonly elsewhere?: ReadonlySet<number>;
  readonly hasGround?: (playing: Playing) => boolean;
}

/** Finds the errands of any day of one run. */
export class ErrandRecord {
  /** The stones, the first one first. */
  private readonly stones: readonly Stone[];

  private readonly state: ColonyState;
  /** By the dead, who mattered to them on their last day. */
  private readonly mourners = new Map<number, Tie[]>();
  private readonly circlesOn: CirclesOn;
  /** The circles of one day, for whoever wants to sit on the bench. */
  private inCircles: { key: string; circles: readonly Circle[] } = { key: '', circles: [] };
  private readonly visitsOn: VisitsOn;
  private readonly playingOn: PlayingOn;

  constructor(
    state: ColonyState,
    stones: readonly Stone[],
    circlesOn: CirclesOn = circlesOf(state),
    playingOn: PlayingOn = playingOf(state),
  ) {
    this.state = state;
    this.stones = stones;
    this.circlesOn = circlesOn;
    this.visitsOn = visitsOf(state);
    this.playingOn = playingOn;
  }

  /** Those who were close to somebody at the end and spoke with them, the closest first. */
  private mournersOf(dead: Person): Tie[] {
    let ties = this.mourners.get(dead.id);
    if (!ties) {
      ties = tiesOf(this.state, dead.id, dead.end!.day - 1).filter(({ speaking }) => speaking);
      this.mourners.set(dead.id, ties);
    }
    return ties;
  }

  /**
   * Everybody who is out on a day, the rarest reasons first. `outdoors` is the share of usual ways
   * that people do not put off, and whoever is in `stayIn` is at home, as the sick are. Whoever is
   * in a circle that `choose` leaves out has the usual errands of the day. Those `elsewhere` are out
   * without an errand, so nobody visits them. No child plays where `hasGround` knows no room for it.
   */
  on(
    day: number,
    clock: number | null,
    outdoors = 1,
    stayIn: ReadonlySet<number> = new Set(),
    choose: Choose = (coming) => new Set(coming.map(({ circle }) => circle)),
    { elsewhere = new Set(), hasGround = () => true }: Around = {},
  ): Outings {
    const here = new Here(this.state, day, clock, stayIn, elsewhere);
    let playing: readonly Playing[] = [];
    const errands: Errand[] = [];
    const dares = daresAt(outdoors);
    const besideGap = outdoors > 0 ? this.besideGap(here, dares) : new Set<number>();
    this.toStones(here, errands, ({ id }) => !besideGap.has(id));
    this.withShips(here, errands);
    this.toRepairs(here, errands);
    this.toNewborns(here, errands);
    if (outdoors > 0) {
      this.toSites(here, errands);
      if (outdoors >= PLAYS_FROM) playing = this.toPlay(here, errands, hasGround);
      this.toSchool(here, errands, dares);
      this.toCircles(here, errands, dares, choose);
      if (besideGap.size > 0) this.toStones(here, errands, ({ id }) => besideGap.has(id));
      this.toVisits(here, errands, dares);
      this.inTheEvening(here, errands, dares);
      this.toWork(here, errands, dares);
    }
    const idle = new Map<number, Idle[]>();
    for (const [house, people] of here.houses) {
      const free = people.filter(
        (person) => here.isFree(person) && here.age(person) >= WALKS_ALONG,
      );
      // Whoever is not at home anyway comes first.
      free.sort((a, b) => Number(here.isOut(b)) - Number(here.isOut(a)));
      if (free.length > 0)
        idle.set(
          house,
          free.map((person) => ({
            ...{ person: person.id, ageYears: here.age(person) },
            apart: here.apartFrom(person),
          })),
        );
    }
    const circles = this.circlesOn(day, clock);
    return { errands, idle, homes: here.homes, living: here.people.length, circles, playing };
  }

  /**
   * Those of a house whom their work still keeps away from it in the evening, each on the way back.
   * By their habits, they are not at home at this hour, and the record holds their trade. Whoever is
   * `busy` has another reason to be somewhere. Where no star tells the hour, a shift may end at any
   * time.
   */
  backFromWork(
    day: number,
    clock: number | null,
    outdoors: number,
    house: number,
    busy: ReadonlySet<number>,
  ): Errand[] {
    if (outdoors <= 0 || !isEvening(clock)) return [];
    const here = new Here(this.state, day, clock, busy, new Set());
    const dares = daresAt(outdoors);
    return (here.houses.get(house) ?? []).flatMap((person): Errand[] => {
      const occupation = tradeOn(person, day);
      if (!occupation || here.age(person) < GROWN || !here.isFree(person)) return [];
      if (!here.isOut(person) || !dares(person)) return [];
      const to = here.workplaceOf(occupation, house);
      if (to === null) return [];
      return [
        { kind: 'work', people: [person.id], home: house, to: { structure: to }, isReturn: true },
      ];
    });
  }

  /**
   * Family and friends of the dead in the weeks after the burial, and on the day of every later year
   * the one who was closest to them of all who are still here.
   */
  private toStones(here: Here, errands: Errand[], isAsked: (person: Person) => boolean): void {
    const { day } = here;
    for (let i = this.stones.length - 1; i >= 0; i -= 1) {
      const { person: id, day: setDay } = this.stones[i]!;
      if (setDay > day) continue;
      const dead = here.person(id);
      const since = day - dead.end!.day;
      const isNew = day - setDay < NEW_STONE_DAYS;
      if (!isNew && !(since > 300 && sinceDayOfYear(since) < REMEMBERED_DAYS)) continue;
      const left = this.mournersOf(dead).filter(({ person }) => here.isHere(person));
      const [closest] = left;
      const come = isNew ? left : closest && closest.strength >= CLOSE ? [closest] : [];
      const groups = new Map<number, Person[]>();
      for (const { person: other } of come) {
        const person = here.person(other);
        if (!isAsked(person) || !here.isFree(person) || here.age(person) < WALKS_ALONG) continue;
        if (!within(here.hour(person), 0.4, 0.9)) continue;
        const home = here.homeOf(person)!;
        groups.set(home, [...(groups.get(home) ?? []), person]);
      }
      for (const [home, family] of groups) {
        const leader = family.find((person) => here.age(person) >= GROWN);
        if (!leader) continue;
        const others = family.filter((person) => person !== leader);
        const [group] = inGroups([leader, ...others], MOST_TOGETHER, here.speak);
        errands.push({
          kind: isNew ? 'new stone' : 'old stone',
          people: here.take(group!),
          home,
          to: { stone: id },
          about: id,
        });
      }
    }
  }

  private withShips(here: Here, errands: Errand[]): void {
    const { day } = here;
    const groups = new Map<string, { kind: ErrandKind; home: number; people: Person[] }>();
    for (const person of here.people) {
      if (!here.isFree(person)) continue;
      const { arrivedDay, bornHere, end } = person;
      const came = !bornHere && arrivedDay > 0 && day - arrivedDay < SHIP_DAYS;
      const goes = end?.kind === 'left' && end.day - day <= BOARDING_DAYS;
      if (!came && !goes) continue;
      const home = here.homeOf(person)!;
      const key = `${came} ${home}`;
      const group = groups.get(key) ?? {
        kind: came ? 'from the ship' : 'to the ship',
        home,
        people: [],
      };
      if (here.age(person) >= GROWN) group.people.unshift(person);
      else if (here.age(person) >= WALKS_ALONG) group.people.push(person);
      groups.set(key, group);
    }
    for (const { kind, home, people } of groups.values())
      for (const some of inGroups(people, MOST_TOGETHER, here.speak)) {
        if (here.age(some[0]!) < GROWN) continue;
        errands.push({ kind, people: here.take(some), home, to: { place: 'pad' } });
      }
  }

  /** An engineer for each broken thing, from the day on which there is something to mend it with. */
  private toRepairs(here: Here, errands: Errand[]): void {
    const { day } = here;
    const inPairs = this.state.rules.some(
      ({ kind, since, until }) =>
        kind === 'never-alone' && since <= day && (until === null || until > day),
    );
    for (const structure of here.broken) {
      const { workFrom } = structure.timeline.findLast((change) => change.day <= day)!;
      if (workFrom === undefined || workFrom > day) continue;
      const engineers = here.people.filter(
        (person) =>
          tradeOn(person, day) === 'engineer' &&
          here.isFree(person) &&
          here.age(person) >= GROWN &&
          within(here.hour(person), 0.28, 0.95),
      );
      const [crew] = inGroups(engineers, inPairs ? 2 : 1, here.speak);
      if (!crew) return;
      const [first] = crew as [Person];
      errands.push({
        kind: 'repair',
        people: here.take(crew),
        home: here.homeOf(first)!,
        to: { structure: structure.id },
      });
    }
  }

  private toNewborns(here: Here, errands: Errand[]): void {
    for (const child of here.people) {
      if (!child.bornHere || here.day - child.bornDay >= NEWBORN_DAYS) continue;
      const house = here.homeOf(child);
      if (house === undefined) continue;
      const medic = here.people.find(
        (person) =>
          tradeOn(person, here.day) === 'medic' &&
          here.isFree(person) &&
          here.age(person) >= GROWN &&
          here.homeOf(person) !== house &&
          within(here.hour(person), 0.3, 0.8),
      );
      if (!medic) return;
      errands.push({
        kind: 'newborn',
        people: here.take([medic]),
        home: here.homeOf(medic)!,
        to: { structure: house },
        about: child.id,
      });
    }
  }

  /**
   * While a town is young, most work is outside. Whoever has a turn at a site goes there. Until the
   * building begins, all of them carry, and later one of them goes on fetching panels from the yard.
   * As long as something is left in the hold, others bring it out. By night, one keeps watch.
   */
  private toSites(here: Here, errands: Errand[]): void {
    const { day } = here;
    const { ship } = this.state;
    if (!ship) return;
    const isUp = (person: Person): boolean =>
      here.isFree(person) && here.age(person) >= GROWN && within(here.hour(person), ...SHIFT.watch);
    const isDay = (person: Person): boolean => within(here.hour(person), SHIFT.from, SHIFT.to);
    /** Those who have a turn by day, or one of the others. */
    const shiftOf = (people: readonly Person[], most: number): Person[] => {
      const up = people.filter(isUp);
      const working = up.filter(isDay).slice(0, most);
      return working.length > 0 ? working : up.slice(0, 1);
    };

    const left = ship.days.findLast((one) => one.day <= day)?.holdTonnes ?? ship.hold / 1_000;
    if (left > 0) {
      const turns = crewOn({ spells: ship.unloading }, day).map((id) => here.person(id));
      // The record names them when a step is over. Until then, it is whoever has no turn elsewhere.
      const busy = new Set(openSites(this.state, day).flatMap((site) => crewOn(site, day)));
      const others = here.people.filter(({ id }) => !busy.has(id));
      shiftOf(turns.length > 0 ? turns : others, AT_HOLD).forEach((person, i) =>
        errands.push({
          kind: 'carry',
          people: here.take([person]),
          home: here.homeOf(person)!,
          from: { place: 'hold' },
          // Panels go to the yard, and one load in four is food and tools.
          to: { place: i % 4 === 1 ? 'shelves' : 'yard' },
        }),
      );
    }

    let shown = 0;
    for (const site of openSites(this.state, day)) {
      const { plot, begunDay, spells } = site;
      const isBegun = begunDay !== null && begunDay <= day;
      const turns = crewOn(site, day);
      // Before the first turn, those who will have it look at the ground between the stakes.
      const isMeasured = !isBegun && turns.length === 0;
      const next = isMeasured
        ? spells.filter(({ from }) => from > day).map(({ person }) => person)
        : turns;
      const people = next.map((id) => here.person(id));
      const most = isMeasured ? MEASURES : Math.min(AT_SITE, AT_SITES - shown);
      // Families wait for a house, and for air and food, so work goes on by lamplight while the ship is
      // their home.
      const isUrgent = isByHand(this.state, site) && ship.aboard > 0 && !isMeasured;
      const isByNight = isUrgent && !people.some((person) => isDay(person) && isUp(person));
      const crew = isByNight
        ? people
            .filter((person) => here.isFree(person) && here.age(person) >= GROWN)
            .slice(0, Math.min(BY_NIGHT, most))
        : shiftOf(people, most);
      shown += crew.length;
      const carriers = crew.length < 2 || isMeasured || isByNight ? 0 : isBegun ? 1 : crew.length;
      const builders = new Map<number, Person[]>();
      crew.forEach((person, i) => {
        const home = here.homeOf(person)!;
        if (i < carriers) {
          const from = { place: 'yard' } as const;
          errands.push({
            kind: 'carry',
            people: here.take([person]),
            home,
            from,
            to: { site: plot },
          });
        } else if (isByHand(this.state, site))
          // Everybody has work of their own there. See `works.ts`.
          errands.push({ kind: 'build', people: here.take([person]), home, to: { site: plot } });
        else builders.set(home, [...(builders.get(home) ?? []), person]);
      });
      for (const [home, people] of builders)
        for (const some of inGroups(people, MOST_TOGETHER, here.speak))
          errands.push({ kind: 'build', people: here.take(some), home, to: { site: plot } });
    }
  }

  /**
   * Children who play stay in the school until all of them come out, and go home before it is dark.
   * Whoever was at home already comes from there. Each runs about alone, so each has an errand.
   * Returns all groups that have ground, whatever the hour is. If one were missing once it is over,
   * the next one would move to its ground in the middle of a game.
   */
  private toPlay(
    here: Here,
    errands: Errand[],
    hasGround: (playing: Playing) => boolean,
  ): readonly Playing[] {
    const groups = this.playingOn(here.day).filter(hasGround);
    for (const playing of groups) {
      const { members, school } = playing;
      const able = members.filter((id) => here.isHere(id) && here.isFree(here.person(id)));
      const game = gameAt(playing, able, here.day, here.clock);
      if (!game) continue;
      const { does, children } = game;
      for (const id of children) {
        const person = here.person(id);
        const isAtSchool = here.isOut(person);
        const home = here.homeOf(person)!;
        here.take([person]);
        if (does === 'plays')
          errands.push({
            ...{ kind: 'play', people: [id], home, to: { play: playing }, comers: children },
            ...(isAtSchool && { leaves: school }),
          });
      }
    }
    return groups;
  }

  /** Brothers and sisters go together, and a parent brings the small ones. */
  private toSchool(here: Here, errands: Errand[], dares: (person: Person) => boolean): void {
    const schools = here.working.get('school');
    if (!schools) return;
    for (const [home, family] of here.houses) {
      const pupils = family.filter((person) => {
        const age = here.age(person);
        if (age < WALKS_ALONG || age >= GROWN || !here.isFree(person) || !dares(person))
          return false;
        const hour = here.hour(person);
        return within(hour, 0.3, 0.37) || within(hour, 0.56, 0.64);
      });
      while (pupils.length > 0) {
        const child = pupils.shift()!;
        const siblings = pupils.filter((other) => other.parents?.[0] === child.parents?.[0]);
        // The small ones first, who are not to go alone.
        const together = [child, ...siblings].sort((a, b) => here.age(a) - here.age(b));
        const small = together.find((one) => here.age(one) < BROUGHT);
        const parent = small?.parents
          ?.filter((id) => here.isHere(id))
          .map((id) => here.person(id))
          .find((one) => here.isFree(one) && here.homeOf(one) === home && here.speak(one, small));
        const all = [...(parent ? [parent] : []), ...together];
        const group = inGroups(all, MOST_TOGETHER, here.speak)[0]!;
        for (const one of group) if (pupils.includes(one)) pupils.splice(pupils.indexOf(one), 1);
        errands.push({
          kind: 'school',
          people: here.take(group),
          home,
          to: { structure: choiceOf(home, schools) },
        });
      }
    }
  }

  /**
   * Whether every circle of an evening is still enough people if some sit on the bench instead. It
   * is asked for every picture, so one answer holds for a whole day. A longer time would be wrong: a
   * gap closes and people grow up on any day, also within a step of the record.
   */
  canSpare(day: number, clock: number | null): (people: readonly number[]) => boolean {
    const whole = Math.floor(day);
    const key = `${whole} ${clock === null}`;
    if (this.inCircles.key !== key)
      this.inCircles = { key, circles: this.circlesOn(whole, clock === null ? null : EVENING) };
    const { circles } = this.inCircles;
    return (people) =>
      circles.every((circle) => {
        const left = stillIn(circle).filter((id) => !people.includes(id));
        return left.length >= enoughOf(circle) || left.length === stillIn(circle).length;
      });
  }

  /** Those of a circle who could come to it now. */
  private comersOf(
    here: Here,
    circle: Circle,
    dares: (person: Person) => boolean,
  ): readonly number[] {
    return stillIn(circle).filter((id) => {
      const person = here.person(id);
      return here.isHere(id) && here.isFree(person) && dares(person);
    });
  }

  /** The circles of the day that are together now, if enough of each can come. */
  private meetingNow(here: Here, dares: (person: Person) => boolean): readonly Circle[] {
    return meetingAt(
      this.circlesOn(here.day, here.clock),
      here.day,
      here.clock,
      (circle) => this.comersOf(here, circle, dares).length >= enoughOf(circle),
    );
  }

  /**
   * Those whose circle meets now although somebody is missing in it. For weeks, their friends go to
   * the stone of whoever has died. They do so before the evening, or else nobody would come.
   */
  private besideGap(here: Here, dares: (person: Person) => boolean): ReadonlySet<number> {
    const circles = this.meetingNow(here, dares).filter(({ missing = [] }) => missing.length > 0);
    return new Set(circles.flatMap(stillIn));
  }

  /**
   * Everybody of a circle comes from their own home while it is together, and those of one house come
   * with each other. Whoever is needed elsewhere leaves their place empty. If too few are left, the
   * others stay at home as well.
   */
  private toCircles(
    here: Here,
    errands: Errand[],
    dares: (person: Person) => boolean,
    choose: Choose,
  ): void {
    const circles = this.circlesOn(here.day, here.clock);
    const coming = this.meetingNow(here, dares).map((circle): Coming => ({
      circle,
      people: this.comersOf(here, circle, dares),
    }));
    if (coming.length === 0) return;
    const chosen = choose(coming, circles, here.homes);
    for (const { circle, people: comers } of coming) {
      if (!chosen.has(circle)) continue;
      const { members, at } = circle;
      // Only those who stand side by side walk together, or they would have to part among the others.
      const beside: { home: number; people: Person[] }[] = [];
      members.forEach((id, i) => {
        if (!comers.includes(id)) return;
        const person = here.person(id);
        const home = here.homeOf(person)!;
        const last = beside.at(-1);
        if (last && comers.includes(members[i - 1]!) && last.home === home)
          last.people.push(person);
        else beside.push({ home, people: [person] });
      });
      for (const { home, people } of beside)
        for (const some of inGroups(people, MOST_TOGETHER, here.speak)) {
          const taken = here.take(some);
          // Whoever lives where the table is has no way to go.
          if (typeof at !== 'string' && at.inside === home) continue;
          errands.push({ kind: 'together', people: taken, home, to: { circle }, comers });
        }
    }
  }

  /**
   * Those who see somebody close in another house. Whoever is visited is at home, and stays there.
   * If one of them has a circle, both wait to see whether it meets, and part no later than it does.
   */
  private toVisits(here: Here, errands: Errand[], dares: (person: Person) => boolean): void {
    const { day, clock } = here;
    if (clock !== null && !within(clock, 0.6, 0.95)) return;
    const circles = this.circlesOn(day, clock);
    for (const visit of this.visitsOn(day, clock)) {
      if (!isTimeOf(visit, day, clock)) continue;
      const all = [...visit.guests, visit.host];
      const mayMeet = circles
        .filter(({ members }) => all.some((id) => members.includes(id)))
        // Turns begin and end together, so there no circle takes anybody out of a visit.
        .every((one) => clock === null || isEveningOf(one, clock));
      if (!mayMeet || !all.every((id) => here.isHere(id))) continue;
      const guests = visit.guests.map((id) => here.person(id));
      const host = here.person(visit.host);
      const [home, house] = [here.homeOf(guests[0]!), here.homeOf(host)];
      const canGo = guests.every(
        (guest) => here.isFree(guest) && dares(guest) && here.homeOf(guest) === home,
      );
      if (!canGo || !here.isIn(host) || house === undefined || house === ABOARD || house === home)
        continue;
      here.take([host]);
      errands.push({
        ...{ kind: 'visit', people: here.take(guests), home: home! },
        ...{ to: { structure: house }, about: host.id, until: visit.hours.to },
      });
    }
  }

  /** Whoever is not at home in the evening and visits nobody walks with a partner. */
  private inTheEvening(here: Here, errands: Errand[], dares: (person: Person) => boolean): void {
    const goesOut = (person: Person): boolean =>
      here.isFree(person) &&
      here.age(person) >= GROWN &&
      within(here.hour(person), 0.68, 0.92) &&
      here.isOut(person) &&
      dares(person);
    for (const person of here.people) {
      if (!goesOut(person)) continue;
      const home = here.homeOf(person)!;
      const partner = here.partnerOf(person);
      const isMate = partner && goesOut(partner) && here.homeOf(partner) === home;
      const mate = isMate && here.speak(person, partner) ? partner : null;
      if (mate)
        errands.push({
          kind: 'square',
          people: here.take([person, mate]),
          home,
          to: { place: 'square' },
        });
    }
  }

  private toWork(here: Here, errands: Errand[], dares: (person: Person) => boolean): void {
    const groups = new Map<string, { home: number; to: number; people: Person[] }>();
    for (const person of here.people) {
      const occupation = tradeOn(person, here.day);
      if (!occupation || here.age(person) < GROWN || !here.isFree(person)) continue;
      if (!within(here.hour(person), 0.28, 0.8) || !here.isOut(person) || !dares(person)) continue;
      if (luckOutside(person.id) >= (OUTDOOR_TRADES.has(occupation) ? OUTDOOR_WAYS : INDOOR_WAYS))
        continue;
      const home = here.homeOf(person)!;
      const to = here.workplaceOf(occupation, home);
      if (to === null) continue;
      // Whoever shares a house and a trade shares the way.
      const key = `${home} ${occupation}`;
      const group = groups.get(key);
      if (group && group.people.length < 2 && here.speak(group.people[0]!, person))
        group.people.push(person);
      else groups.set(group ? `${key} ${person.id}` : key, { home, to, people: [person] });
    }
    for (const { home, to, people } of groups.values())
      errands.push({ kind: 'work', people: here.take(people), home, to: { structure: to } });
  }
}

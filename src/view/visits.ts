/**
 * Visits: who spends an evening with whom, in the home of the other.
 *
 * One visit is one visit. Whoever goes stays until it is over, so everything about it is settled for
 * the whole evening and never follows from the hour alone. Who is close to whom is in the record.
 * That they see each other on this evening is how the picture reads it.
 */

import { quarrelOf, tiesOf } from '../core/colony/ties.ts';
import { DAYS_PER_YEAR, type ColonyState, type Person } from '../core/colony/types.ts';
import { RandomStream } from '../core/random.ts';
import { choiceOf } from './choice.ts';
import { TURNS } from './circles.ts';
import { GROWN } from './stance.ts';
import { awakeAtHome, habitOf } from './windows.ts';

/** Some people of one house who see somebody in another one. */
export interface Visit {
  /** Whoever is close to the host comes first, and then a partner who comes along. */
  readonly guests: readonly number[];
  readonly host: number;
  /** From when to when, as shares of the day. */
  readonly hours: { readonly from: number; readonly to: number };
  /** Where no star tells the hour, the one of `TURNS` turns of 24 hours in which they come. */
  readonly turn: number;
}
/** All visits of a day, whatever the hour is. `clock` is null where no star tells the hour. */
export type VisitsOn = (day: number, clock: number | null) => readonly Visit[];

/** Share of those who are seldom at home and see somebody in the evening (invented). */
const VISITS = 0.35;
/** Whoever is at home less than others goes to see them, and the others are visited (invented). */
const SELDOM_HOME = 0.6;
/** Whoever is at home this much is there before the evening begins. See `awakeAtHome`. */
const HOME_EARLY = 0.18;
/** They visit one of so many who are closest to them. */
const VISITED = 3;
/** When visits begin and end, as shares of the day (invented), like the circles. */
const BEGINS = [0.66, 0.69] as const;
const ENDS = [0.84, 0.92] as const;

interface Custom extends Pick<Visit, 'hours'> {
  readonly goes: boolean;
}
const customs = new Map<number, Custom>();
/** Whether somebody goes to see others, and when. It never changes. */
function customOf(person: number): Custom {
  let custom = customs.get(person);
  if (!custom) {
    const luck = new RandomStream('visit', person);
    custom = {
      goes: luck.chance(VISITS),
      hours: { from: luck.between(...BEGINS), to: luck.between(...ENDS) },
    };
    customs.set(person, custom);
  }
  return custom;
}

/** Reads the visits of any day from who is close to whom. Each day is worked out only once. */
export function visitsOf(state: ColonyState): VisitsOn {
  let last: { day: number; hasDays: boolean; visits: readonly Visit[] } | null = null;
  return (time, clock) => {
    const day = Math.floor(time);
    const hasDays = clock !== null;
    if (last?.day !== day || last.hasDays !== hasDays)
      last = { day, hasDays, visits: readVisits(state, day, hasDays) };
    return last.visits;
  };
}

function readVisits(state: ColonyState, day: number, hasDays: boolean): Visit[] {
  const { people } = state;
  /** The house of somebody who is here and grown up, or null. */
  const houseOf = ({ arrivedDay, bornDay, end, homes }: Person): number | null =>
    arrivedDay <= day && day - bornDay >= GROWN * DAYS_PER_YEAR && (!end || end.day > day)
      ? (homes.findLast((home) => home.day <= day)?.house ?? null)
      : null;
  /**
   * Without days, only those who keep the same shift are off work together, and they take turns. That
   * is so few in a small town that all of them go, and to whoever is at home more than they are.
   */
  const isOff = ({ id }: Person): boolean => {
    const { shift } = habitOf(id);
    return hasDays || (shift > 0.34 && shift < 0.68);
  };
  const isGuest = (person: Person): boolean =>
    isOff(person) && (!hasDays || habitOf(person.id).out >= SELDOM_HOME);
  const goes = ({ id }: Person): boolean => !hasDays || customOf(id).goes;
  const mayHost = (host: Person, guest: Person): boolean =>
    hasDays
      ? !isGuest(host)
      : habitOf(host.id).out < habitOf(guest.id).out &&
        awakeAtHome({ person: host.id, followed: false }, null);

  const busy = new Set<number>();
  /** Houses that have guests. Only one room of a house is drawn, so one visit goes to each. */
  const visited = new Set<number>();
  const visits: Visit[] = [];
  for (const person of people) {
    const { id } = person;
    if (busy.has(id) || !isGuest(person) || !goes(person)) continue;
    const home = houseOf(person);
    if (home === null) continue;
    const close = tiesOf(state, id, day)
      .filter(({ person: one, speaking }) => {
        const other = people[one]!;
        const house = houseOf(other);
        const isFree = house !== null && house !== home && !visited.has(house) && !busy.has(one);
        return speaking && isFree && mayHost(other, person);
      })
      .slice(0, VISITED)
      .map((tie) => tie.person);
    if (close.length === 0) continue;
    const early = close.filter((one) => habitOf(one).out < HOME_EARLY);
    const host = choiceOf(id, early.length > 0 ? early : close);
    const bond = person.partners.find(
      ({ from, until }) => from <= day && (until === null || until > day),
    );
    const partner = bond && people[bond.id]!;
    const comesAlong =
      partner &&
      !busy.has(partner.id) &&
      isGuest(partner) &&
      houseOf(partner) === home &&
      [id, host].every((one) => !quarrelOf(state, one, partner.id, day));
    const guests = [id, ...(comesAlong ? [partner.id] : [])];
    for (const one of [...guests, host]) busy.add(one);
    visited.add(houseOf(people[host]!)!);
    // Like the circles, they are spread over the turns, so that no turn is without any for long.
    visits.push({ guests, host, hours: customOf(id).hours, turn: visits.length % TURNS });
  }
  return visits;
}

/** Whether it is the time of a visit. `day` has its fraction. */
export const isTimeOf = (
  { hours: { from, to }, turn }: Pick<Visit, 'hours' | 'turn'>,
  day: number,
  clock: number | null,
): boolean =>
  clock === null ? Math.floor(day * TURNS) % TURNS === turn : clock > from && clock < to;

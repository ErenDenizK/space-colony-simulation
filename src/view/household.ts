/**
 * Who and what can be seen in a home on a given day.
 *
 * The room is not decoration. Its things follow the work of whoever lives
 * there, its shelf follows the stores of the colony, and those who are close
 * to them stand or sit beside them.
 */

import {
  DAYS_PER_YEAR,
  type ColonyState,
  type Occupation,
  type Person,
  type Sample,
} from '../core/colony/types.ts';
import type { Stand } from './objects/manifest.ts';
import { DYES, type Pose, type Resident } from './objects/people.ts';

type Fortune = 'well' | 'short' | 'empty';

/** Days of food below which the shelves at home are half empty, and empty. */
const LEAN_FOOD_DAYS = 45;
const NO_FOOD_DAYS = 6;
/** Share of the needed power below which people put on their coats. */
const COLD_POWER = 0.72;
/** Work that needs a place of its own. */
const TASKS: Partial<Record<Pose, Stand['task']>> = { watering: 'plant', working: 'table' };
/** Most people drawn in one room. */
const COMPANY = 3;
/** The same without whoever comes first. */
export const MOST_BESIDE = COMPANY - 1;

export interface Weather {
  fortune: Fortune;
  cold: boolean;
}

/** How life at home is on a day, seen from the stores and the power of the colony. */
export function lifeAtHome(sample: Sample | undefined, inhabited: boolean): Weather {
  if (!sample) return { fortune: 'well', cold: false };
  const cold = sample.powerGeneration < sample.powerDemand * COLD_POWER;
  if (!inhabited || sample.foodDays < NO_FOOD_DAYS) return { fortune: 'empty', cold };
  return { fortune: sample.foodDays < LEAN_FOOD_DAYS || cold ? 'short' : 'well', cold };
}

/** Who shares the room: the partner first, then children, then others of the house. */
export function companyOf(
  state: ColonyState,
  person: Person,
  atHome: readonly number[],
  day: number,
): number[] {
  const rank = (id: number): number => {
    if (id === person.partner) return 0;
    const other = state.people[id]!;
    if (other.parents?.includes(person.id) || person.parents?.includes(id)) return 1;
    return 3;
  };
  return atHome
    .filter((id) => {
      if (id === person.id) return false;
      const age = (day - state.people[id]!.bornDay) / DAYS_PER_YEAR;
      return age >= 3 && rank(id) < 3;
    })
    .sort((a, b) => rank(a) - rank(b) || a - b)
    .slice(0, MOST_BESIDE);
}

/** The skin of a person, as a place in the list from pale to deep. Children take after both parents. */
export function skinOf(people: readonly Person[], id: number): number {
  const { parents } = people[id]!;
  if (!parents) return (id * 3 + (id >> 4)) % DYES[0].length;
  // An odd sum may go either way.
  const [one = 0, other = one] = parents;
  return (skinOf(people, one) + skinOf(people, other) + (id % 2)) >> 1;
}

/**
 * Who is drawn in a room in which somebody has guests: them and the host before all others.
 * Whoever the page tells of, if that is somebody else of the house, stays in front.
 */
export function withGuests(
  { host, guests }: { host: number; guests: readonly number[] },
  shown: number | null,
  family: readonly number[],
): number[] {
  const first = shown !== null && shown !== host ? [shown] : [];
  return [...new Set([...first, host, ...guests, ...family])].slice(0, COMPANY);
}

/** What someone does at home. The same person does the same thing until life changes. */
export function poseOf(
  person: Person,
  place: { first: boolean; company: boolean; tasks: readonly Stand['task'][] },
  life: Weather,
  ageYears: number,
  trade: Occupation | null,
): Pose {
  if (life.cold || life.fortune === 'empty') return 'cold';
  if (place.first && ageYears > 9 && person.id % 3 !== 1) {
    const isGreen = trade === null || trade === 'grower' || person.id % 2 === 0;
    const work: Pose[] = isGreen ? ['watering', 'working'] : ['working', 'watering'];
    const doable = work.find((pose) => place.tasks.includes(TASKS[pose]));
    if (doable) return doable;
  }
  const calm: Pose[] = place.company ? ['talking', 'cup', 'talking', 'book'] : ['book', 'cup'];
  return calm[(person.id * 5 + (place.first ? 0 : 2)) % calm.length]!;
}

/** What a host and their guests do. Nobody works or reads while somebody is there to see them. */
export const poseInCompany = (person: number, life: Weather): Pose =>
  life.cold || life.fortune === 'empty' ? 'cold' : person % 3 === 0 ? 'cup' : 'talking';

/** People closer together than this hide each other, in meters. Children stay close. */
const ELBOW_ROOM = 1.4;
const CHILD_ROOM = 0.6;

/**
 * The place in a room where someone does what they do, as its number, or -1 if none is left. That a
 * face is seen matters most, then a seat, the thing that the work needs, and a free view of all.
 */
export function placeFor(
  wish: Resident,
  stands: readonly Stand[],
  taken: readonly number[],
): number {
  const task = TASKS[wish.pose];
  const isChild = wish.build.endsWith('child');
  let best = -1;
  let least = Infinity;
  stands.forEach((stand, i) => {
    if (taken.includes(i)) return;
    const crowding = taken.map((other) => {
      const { at, low } = stands[other]!;
      const away = Math.hypot(at[0] - stand.at[0], at[2] - stand.at[2]);
      return (isChild || low ? CHILD_ROOM : ELBOW_ROOM) - away;
    });
    const miss =
      (stand.low ? (isChild ? -3 : 40) : 0) +
      (stand.seated === wish.seated ? 0 : 20) +
      (stand.task === task ? 0 : 8) +
      Math.max(0, ...crowding) * 5 +
      i * 0.1;
    if (miss < least) [best, least] = [i, miss];
  });
  return best;
}

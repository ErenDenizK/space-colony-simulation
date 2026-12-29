/**
 * Who stays at home so that somebody is there, and who has come home while the eye was at a window.
 *
 * Whoever lives behind the window goes out as everybody else does, and errands say when. Only what
 * the eye has seen there is kept here: that somebody has gone in at the door. Whoever has done so is
 * in the room from then on, and does not go out for the same thing again before the next night.
 */

import { TURNS } from './circles.ts';
import type { ErrandKind } from './errands.ts';

/** Somebody who lives in a house, as the choice of who stays there sees them. */
export interface Resident {
  readonly person: number;
  readonly isGrown: boolean;
  /** Whether they are up and in the house now. Whoever is on the way home is not in it yet. */
  readonly isIn: boolean;
  /** Whether they have a reason to go out, or have stayed in spite of one. */
  readonly goes: boolean;
  /** Which way they go if they are out for an errand, or null for everybody else. */
  readonly way: 'out' | 'home' | null;
  /** About how many seconds they need to be home from there. */
  readonly seconds: number;
}

/**
 * Who has to stay in, or to come back, so that a room does not become empty. That is nobody while
 * somebody else who is grown up is there. The first one of `residents` who can stay does. If all who
 * are grown up are out, the one who can be there first is called home, and whoever is on the way
 * already comes before others. No small child is left alone in the room.
 *
 * `before` are those who did so until now, and they go on: two people who take turns at that would
 * walk to and fro.
 */
export function keepersOf(residents: readonly Resident[], before: readonly number[]): number[] {
  const wasOne = ({ person }: Resident): boolean => before.includes(person);
  const firstOf = (from: readonly Resident[]): Resident[] =>
    [from.find(wasOne) ?? from[0]].filter((one) => one !== undefined);
  const inside = residents.filter(({ isIn }) => isIn);
  const others = inside.filter((one) => !one.goes && !wasOne(one));
  // Whoever was called home does not turn around on the way because somebody else is there now.
  const called = residents.filter((one) => one.way === 'home' && wasOne(one));
  const able = inside.filter((one) => one.goes || wasOne(one));
  const grown = able.filter(({ isGrown }) => isGrown);
  const isKept = others.some(({ isGrown }) => isGrown);
  const stay = isKept
    ? []
    : grown.length > 0
      ? firstOf(grown)
      : others.length > 0
        ? []
        : firstOf(able);
  if (isKept || grown.length > 0 || called.length > 0)
    return [...stay, ...called].map(({ person }) => person);
  const out = residents
    .filter(({ isGrown, way }) => isGrown && way !== null)
    .sort((a, b) => a.seconds - b.seconds);
  const homeward = out.filter(({ way }) => way === 'home');
  return [...stay, ...firstOf(homeward.length > 0 && !out.some(wasOne) ? homeward : out)].map(
    ({ person }) => person,
  );
}

/** Those who go there and back again, and would set out anew once they have been at home. */
const GO_AGAIN: ReadonlySet<ErrandKind> = new Set<ErrandKind>([
  'new stone',
  'old stone',
  'from the ship',
  'to the ship',
  'repair',
  'newborn',
  'build',
  'carry',
  'school',
  'square',
  'work',
]);

/** Somebody who has come in at the door: on which day, and from which errands. */
interface Arrival {
  day: number;
  readonly kinds: Set<ErrandKind>;
}

/** A moment there. Without an hour of the day, `clock` is null. */
export interface Moment {
  readonly day: number;
  readonly clock: number | null;
  readonly dayHours: number;
}

const NOBODY = { person: () => false, house: () => false };
/** After this share of a day there, it is another evening, although nobody has seen the night. */
const ANOTHER_EVENING = 0.75;

export class AtHome {
  private now: Moment | null = null;
  private readonly came = new Map<number, Arrival>();
  /** On which day somebody has come home to a house. It happens once in an evening. */
  private readonly houses = new Map<number, number>();
  /** On which day somebody was called home. They stay for the rest of the evening. */
  private readonly calls = new Map<number, number>();
  /** Changes with everything that the next plan has to know. */
  version = 0;

  /**
   * Forgets the last evening at midnight, or everything with null.
   *
   * The day and the hour do not always go together. An hour can be chosen by hand, the days of a
   * short look back pass at one hour, and on some worlds the hour never changes. Then there is no
   * night in which those who have come in could go to bed. So whoever the eye still sees at home, by
   * `isWatched`, stays there after such a day. They may only go out again, through the door.
   */
  begin(
    now: Moment | null,
    isWatched: { person(id: number): boolean; house(id: number): boolean } = NOBODY,
  ): void {
    const last = this.now;
    this.now = now;
    const isMidnight =
      last !== null &&
      now !== null &&
      last.clock !== null &&
      now.clock !== null &&
      last.clock >= 0.5 &&
      now.clock < 0.5;
    if (now === null || isMidnight) {
      if (this.came.size + this.houses.size > 0) this.version += 1;
      this.came.clear();
      this.houses.clear();
      this.calls.clear();
      return;
    }
    const evening =
      now.clock === null || now.dayHours <= 0 ? 1 / TURNS : (ANOTHER_EVENING * now.dayHours) / 24;
    const isOver = (day: number): boolean => Math.abs(now.day - day) >= evening;
    for (const [person, arrival] of this.came) {
      if (!isOver(arrival.day)) continue;
      if (!isWatched.person(person)) this.came.delete(person);
      else if (arrival.kinds.size > 0) arrival.kinds.clear();
      else continue;
      this.version += 1;
    }
    for (const [person, day] of this.calls) if (isOver(day)) this.calls.delete(person);
    for (const [house, day] of this.houses)
      if (isOver(day) && !isWatched.house(house)) {
        this.houses.delete(house);
        this.version += 1;
      }
  }

  /** Somebody goes in at their door, or is on the way there and will not turn around. */
  comes(person: number, kind: ErrandKind): void {
    const day = this.now?.day ?? 0;
    const arrival = this.came.get(person) ?? { day, kinds: new Set() };
    if (this.came.has(person) && arrival.kinds.has(kind)) return;
    arrival.day = day;
    arrival.kinds.add(kind);
    this.came.set(person, arrival);
    this.version += 1;
  }

  /** Whether somebody has come home, and so is up, whatever their habits are. */
  has(person: number): boolean {
    return this.came.has(person);
  }

  /** Somebody has to leave what they are out for, and would only set out for it again later. */
  call(person: number): void {
    if (!this.calls.has(person)) this.calls.set(person, this.now?.day ?? 0);
  }
  /** Everybody who was called home in this evening. */
  get called(): Iterable<number> {
    return this.calls.keys();
  }

  /** Those of some people who have come home, in the order in which they came. */
  among(people: readonly number[]): number[] {
    return [...this.came.keys()].filter((person) => people.includes(person));
  }

  /** Whether these people have done today what the errand is about, and are at home again. */
  isDone(people: readonly number[], kind: ErrandKind): boolean {
    return GO_AGAIN.has(kind) && people.some((person) => this.came.get(person)?.kinds.has(kind));
  }

  hadSomebody(house: number): boolean {
    return this.houses.has(house);
  }
  noteHouse(house: number): void {
    this.houses.set(house, this.now?.day ?? 0);
  }
}

/**
 * Who stays at home so that somebody is there, and who has come home while the eye was at a window.
 *
 * Whoever lives behind the window goes out as everybody else does, and errands say when. Only what
 * the eye has seen there is kept here: that somebody has gone in at the door. Whoever has done so is
 * in the room from then on, and does not go out for the same thing again before the next night.
 */

import type { ErrandKind } from './errands.ts';

/** Somebody who lives in a house, as the choice of who stays there sees them. */
export interface Resident {
  readonly person: number;
  readonly isGrown: boolean;
  /** Whether they are up and in the house now. Whoever is on the way home is not in it yet. */
  readonly isIn: boolean;
  /** Whether they have a reason to go out, or have stayed in spite of one. */
  readonly goes: boolean;
}

/**
 * Who has to stay in so that a room does not become empty, or null if somebody else is there. The
 * first one of `residents` who can stay does. `before` stayed until now, and goes on doing so: two
 * people who take turns at that would walk to and fro. No small child is left alone in the room.
 */
export function keeperOf(residents: readonly Resident[], before: number | null): number | null {
  const inside = residents.filter(({ isIn }) => isIn);
  const others = inside.filter(({ person, goes }) => !goes && person !== before);
  if (others.some(({ isGrown }) => isGrown)) return null;
  const able = inside.filter(({ person, goes }) => goes || person === before);
  const grown = able.filter(({ isGrown }) => isGrown);
  if (grown.length === 0 && others.length > 0) return null;
  const from = grown.length > 0 ? grown : able;
  return (from.find(({ person }) => person === before) ?? from[0])?.person ?? null;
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

/** Which night it is, as a number that changes at midnight or with a turn without days. */
export const nightOf = (
  day: number,
  clock: number | null,
  dayHours: number,
  turnsInDay: number,
): number =>
  // The hour and the day may be apart by half a day, so it is asked a quarter away from that.
  clock === null ? Math.floor(day * turnsInDay) : Math.floor((day * 24) / dayHours - clock + 0.25);

export class AtHome {
  private night: number | null = null;
  /** What they were out for, by person. */
  private readonly came = new Map<number, Set<ErrandKind>>();
  /** Houses to which somebody has come home in this evening. It happens once. */
  private readonly houses = new Set<number>();
  /** Changes with everything that the next plan has to know. */
  version = 0;

  /** Forgets the last evening once it is another one, or whatever was seen, with null. */
  begin(night: number | null): void {
    if (night === this.night) return;
    this.night = night;
    if (this.came.size + this.houses.size > 0) this.version += 1;
    this.came.clear();
    this.houses.clear();
  }

  /** Somebody goes in at their door, or is on the way there and will not turn around. */
  comes(person: number, kind: ErrandKind): void {
    const kinds = this.came.get(person) ?? new Set();
    if (kinds.has(kind)) return;
    this.came.set(person, kinds.add(kind));
    this.version += 1;
  }

  /** Whether somebody has come home, and so is up, whatever their habits are. */
  has(person: number): boolean {
    return this.came.has(person);
  }

  /** Whether these people have done today what the errand is about, and are at home again. */
  isDone(people: readonly number[], kind: ErrandKind): boolean {
    return GO_AGAIN.has(kind) && people.some((person) => this.came.get(person)?.has(kind));
  }

  hadSomebody(house: number): boolean {
    return this.houses.has(house);
  }
  noteHouse(house: number): void {
    this.houses.add(house);
  }
}

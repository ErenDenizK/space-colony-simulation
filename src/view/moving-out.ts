/**
 * People who leave the ship for a house of their own.
 *
 * The state says from one step of the calendar to the next that they live there now. What one sees
 * takes a while longer: they wait for the day, walk over from the ship, and go in at the door. Until
 * then, the ship is their home, so everybody has exactly one at any moment.
 */

import type { ColonyState } from '../core/colony/types.ts';
import { ABOARD, MOST_TOGETHER, type Errand } from './errands.ts';

/** Hours between which somebody sets out with all that they own, as shares of the day. */
const SETS_OUT = [0.29, 0.86] as const;

/** Where the records let somebody sleep on a day, or null without a bed. */
export function bedOf({ people, ship }: ColonyState, person: number, day: number): number | null {
  const house = people[person]!.homes.findLast((home) => home.day <= day)?.house ?? null;
  return house ?? (ship && ship.aboard > 0 ? ABOARD : null);
}

export class MovingOut {
  /** The new house of everybody who has not gone in at its door yet. */
  private readonly houses = new Map<number, number>();
  /** Those who have come out of the ship. */
  private readonly left = new Set<number>();

  /** Compares two states of a colony that follow each other. */
  follow(before: ColonyState, now: ColonyState): void {
    const [then, day] = [before.clock.day, now.clock.day];
    for (const { id, homes, end } of now.people) {
      const last = homes.at(-1);
      if (end) this.houses.delete(id);
      if (end || !last || last.house === null || last.day <= then || last.day > day) continue;
      if (before.people[id] && bedOf(before, id, then) === ABOARD) this.houses.set(id, last.house);
    }
  }

  /** Nobody has seen them go, so all of them have arrived. */
  jump(): void {
    this.houses.clear();
    this.left.clear();
  }

  isUnderWay(person: number): boolean {
    return this.houses.has(person);
  }

  /** Whether nobody has gone in at the door of a house that is new. */
  isWaiting(house: number, residents: readonly number[]): boolean {
    return residents.length > 0 && residents.every((id) => this.houses.get(id) === house);
  }

  /** Those who still sleep in the ship, or have not come out of it. */
  get aboard(): number[] {
    return [...this.houses.keys()].filter((person) => !this.left.has(person));
  }

  /** The way over from the ship, in groups that can walk together. */
  errands(clock: number | null, isReady: (house: number) => boolean): Errand[] {
    const houses = new Map<number, number[]>();
    for (const [person, house] of this.houses)
      houses.set(house, [...(houses.get(house) ?? []), person]);
    const isDay = clock === null || (clock > SETS_OUT[0] && clock < SETS_OUT[1]);
    return [...houses].flatMap(([home, people]) => {
      const setsOut = isDay || people.some((person) => this.left.has(person));
      if (!setsOut || !isReady(home)) return [];
      return Array.from({ length: Math.ceil(people.length / MOST_TOGETHER) }, (_, i): Errand => ({
        kind: 'move in',
        people: people.slice(i * MOST_TOGETHER, (i + 1) * MOST_TOGETHER),
        ...{ home, to: { structure: ABOARD } },
      }));
    });
  }

  /** Notes who has come out of the ship, and who has gone in at the new door. */
  note(outside: ReadonlySet<number>): void {
    for (const person of this.houses.keys()) {
      if (outside.has(person)) this.left.add(person);
      else if (this.left.has(person)) {
        this.houses.delete(person);
        this.left.delete(person);
      }
    }
  }
}

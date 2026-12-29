/**
 * People who leave the ship for a house of their own.
 *
 * The state says from one step of the calendar to the next that they live there now. What one sees
 * takes a while longer: they wait for the day, walk over from the ship, and go in at the door. Until
 * then, the ship is their home, so everybody has exactly one at any moment.
 */

import type { ColonyState } from '../core/colony/types.ts';
import { ABOARD, MOST_TOGETHER, type Errand } from './errands.ts';
import type { Handling } from './holding.ts';
import { BUNDLE, BUNDLE_VARIANTS } from './objects/haulage.ts';
import type { Placement } from './settlement.ts';
import { inGroups } from './together.ts';
import type { Outsider } from './traffic.ts';

/** Hours between which somebody sets out with all that they own, as shares of the day. */
const SETS_OUT = [0.29, 0.86] as const;

/** Where the records let somebody sleep on a day, or null without a bed. */
export function bedOf({ people, ship }: ColonyState, person: number, day: number): number | null {
  const house = people[person]!.homes.findLast((home) => home.day <= day)?.house ?? null;
  return house ?? (ship && ship.aboard > 0 ? ABOARD : null);
}

/** Where the middle of a bundle is before somebody: ahead of them and above the ground, in meters. */
const CARRIED = { ahead: 0.37, up: 1.02 };
/** Below this size, a child has a hand free for whoever walks beside it. */
const CARRIES_FROM = 0.7;

/** What people carry over to their new house, and what their hands do. */
export function bundlesOf(outside: readonly Outsider[]): {
  carried: Placement[];
  hands: Map<number, Handling>;
} {
  const carried: Placement[] = [];
  const hands = new Map<number, Handling>();
  for (const { errand, person, scale, x, y, z, heading } of outside) {
    if (errand?.kind !== 'move in' || scale < CARRIES_FROM) continue;
    const [sin, cos] = [Math.sin(heading), Math.cos(heading)];
    const at = (left: number, ahead: number, up: number): [number, number, number] => [
      x + (cos * left + sin * ahead) * scale,
      y + up * scale,
      z + (cos * ahead - sin * left) * scale,
    ];
    const [atX, atY, atZ] = at(0, CARRIED.ahead, CARRIED.up);
    carried.push({
      ...{ kind: 'bundle', variant: person % BUNDLE_VARIANTS, structure: null, scale },
      ...{ x: atX, y: atY, z: atZ, heading },
    });
    // One hand on each side of it, below its middle.
    const grip = (side: number): [number, number, number] =>
      at(side * (BUNDLE.width / 2 + 0.01), CARRIED.ahead - 0.02, CARRIED.up - 0.08);
    hands.set(person, { grips: { L: grip(1), R: grip(-1) }, stoop: 0 });
  }
  return { carried, hands };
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

  /**
   * The way over from the ship, in groups that can walk together. Whoever is in bed there stays until
   * they are well again.
   */
  errands(
    clock: number | null,
    isReady: (house: number) => boolean,
    speak: (one: number, other: number) => boolean,
    inBed: ReadonlySet<number>,
  ): Errand[] {
    const houses = new Map<number, number[]>();
    for (const [person, house] of this.houses)
      if (this.left.has(person) || !inBed.has(person))
        houses.set(house, [...(houses.get(house) ?? []), person]);
    const isDay = clock === null || (clock > SETS_OUT[0] && clock < SETS_OUT[1]);
    return [...houses].flatMap(([home, people]) => {
      const setsOut = isDay || people.some((person) => this.left.has(person));
      if (!setsOut || !isReady(home)) return [];
      return inGroups(people, MOST_TOGETHER, speak).map((some): Errand => ({
        kind: 'move in',
        people: some,
        home,
        to: { structure: ABOARD },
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

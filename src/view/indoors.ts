/**
 * Lets the people who can be seen in their rooms live there.
 *
 * `Household` of `objects/` says where every bone is at a moment. It follows from the time, the
 * world, and the people alone, so nothing is kept from one frame to the next.
 */

import { BONE_COUNT, BONE_NUMBERS } from '../../objects/src/body/life/figure.ts';
import { Household } from '../../objects/src/body/life/life.ts';
import type { LifeRoom } from '../../objects/src/body/life/room.ts';
import type { BodySelf } from '../../objects/src/body/traits.ts';
import { sitterOf } from '../../objects/src/objects/living/figures.ts';
import { objectModel } from './objects/catalog.ts';
import { MOTIONS, type Movement } from './objects/motions.ts';

/** Somebody in a room, in the space of the house. */
export interface Guest {
  /** Row in the settlement. */
  row: number;
  version: number;
  self: BodySelf;
  at: readonly [number, number, number];
  heading: number;
  scale: number;
}

interface Home {
  household: Household;
  bodies: { row: number; place: number; version: number }[];
}

export class Indoors {
  private homes: Home[] = [];
  private readonly numbers = new Float32Array(BONE_COUNT * BONE_NUMBERS);

  /** Who is where now. Call it when the settlement changes, not in every frame. */
  settle(rooms: readonly { room: LifeRoom; guests: readonly Guest[] }[]): void {
    this.leave();
    for (const { room, guests } of rooms) {
      const places = MOTIONS.claim(guests.length);
      if (places.length < guests.length) {
        // The rest hold still.
        MOTIONS.release(places);
        break;
      }
      const lodgers = guests.map(({ version, self, at, heading, scale }) => ({
        figure: sitterOf(version).life,
        self,
        at: [...at] as [number, number, number],
        heading,
        scale,
      }));
      this.homes.push({
        household: new Household(room, lodgers),
        bodies: guests.map(({ row, version }, i) => ({ row, version, place: places[i]! })),
      });
    }
  }

  leave(): void {
    for (const { bodies } of this.homes) MOTIONS.release(bodies.map(({ place }) => place));
    this.homes = [];
  }

  /** Poses everybody. The result goes to `Town.act`. */
  at(seconds: number): [number, Movement][] {
    return this.homes.flatMap(({ household, bodies }) =>
      bodies.map(({ row, place, version }, who): [number, Movement] => {
        household.bones(who, seconds, this.numbers);
        MOTIONS.pose(place, objectModel('person', version).joints!, this.numbers);
        return [row, { live: place }];
      }),
    );
  }
}

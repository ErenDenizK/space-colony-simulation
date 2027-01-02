/**
 * Lets the people at home change only while nobody sees them.
 *
 * Whoever looks into a window from close by would see a child turn into a woman, or somebody vanish
 * from their chair. So the lamp goes out first, the people change in the dark, and it comes on again.
 */

import type { Placement } from './settlement.ts';

/** Seconds for which a room stays as it is while years pass, so that it does not flicker. */
const HOLD_SECONDS = 3.5;
/** Seconds after the years stopped in which the colony comes to its last day. */
const STOPS_FOR = 1;
/** Light of a lamp below which nobody sees what is in a room. */
const DARK = 0.05;

/** Somebody who stands in a lit or dark room. */
export interface Inside {
  key: string;
  person: number;
  /** Number of the house. Its row may change when the town grows. */
  house: number;
  placement: Placement;
}

/** The people in one house as they are drawn. */
interface Room {
  key: string;
  people: readonly Inside[];
  since: number;
  /** Who should be here since the years stopped. They wait outside until something changes again. */
  late: string | null;
}

/** What changes about somebody without anybody noticing it: they grow. */
const looksOf = ({ key, placement: { variant, x, z } }: Inside): string =>
  `${key}/${variant}/${x.toFixed(2)}/${z.toFixed(2)}`;

export class Rooms {
  private readonly rooms = new Map<number, Room>();
  private waiting = new Set<number>();
  /** Whether people have just changed in the dark, so that a lamp has to come on again. */
  private isRelit = false;
  /** Whether a room is not as it should be, only because the eye was leaving it. */
  private isBehindhand = false;
  /** The last moment in which years passed, in the seconds of the visitor. */
  private playedAt = -Infinity;

  /** Whether the lamps of a house have to go out, because somebody waits to change places. */
  isWaiting(house: number | null): boolean {
    return house !== null && this.waiting.has(house);
  }

  /** Whether somebody is drawn in a house now, whether they should be there or not. */
  has(house: number, person: number): boolean {
    return !!this.rooms.get(house)?.people.some(({ key }) => key === `person ${person}`);
  }

  /** Lets everybody go at once, also where a lamp burns. */
  empty(): void {
    this.rooms.clear();
    this.waiting.clear();
  }

  get isSettled(): boolean {
    return this.waiting.size === 0 && !this.isRelit;
  }

  /** Whether some room has to be looked at again as soon as the eye has left. */
  get hasKept(): boolean {
    return this.isBehindhand;
  }

  /**
   * Returns who is drawn, out of `wanted`, who should be. `passed` counts the seconds of the
   * visitor, and `lightOf` tells how bright a house is just now, or null where the eye is too far
   * away for people to be drawn. With `atOnce`, everybody is there. A room that `isLeft` stays as it
   * is, lamp and all, because the visitor still has it before their eyes.
   *
   * When the years stop, whoever is drawn stays, although the hold may have kept them some years too
   * long. Somebody who stops to look at a person would otherwise see the lamp go out over them.
   */
  fit(
    wanted: readonly Inside[],
    passed: number,
    lightOf: (house: number) => number | null,
    {
      atOnce,
      playing,
      isLeft = () => false,
    }: { atOnce: boolean; playing: boolean; isLeft?: (house: number) => boolean },
  ): Inside[] {
    const waited = this.waiting;
    this.waiting = new Set();
    this.isRelit = false;
    this.isBehindhand = false;
    if (atOnce) this.rooms.clear();
    if (playing) this.playedAt = passed;
    const isStopping = !playing && passed - this.playedAt <= STOPS_FOR;
    const homes = new Map<number, Inside[]>([...this.rooms.keys()].map((house) => [house, []]));
    for (const one of wanted) homes.set(one.house, [...(homes.get(one.house) ?? []), one]);
    for (const [house, people] of homes) {
      const key = people.map(looksOf).join();
      const room = this.rooms.get(house);
      const light = lightOf(house);
      if (light === null) {
        this.rooms.delete(house);
        continue;
      }
      if (!room || room.key === key || light < DARK) {
        this.isRelit ||= waited.has(house);
        this.rooms.set(house, {
          key,
          people,
          since: room?.key === key ? room.since : passed,
          late: null,
        });
        continue;
      }
      if (playing) room.late = null;
      else if (isStopping) room.late = key;
      if (room.late === key) continue;
      if (isLeft(house)) {
        this.isBehindhand = true;
        continue;
      }
      if (!playing || passed - room.since >= HOLD_SECONDS) this.waiting.add(house);
    }
    return [...this.rooms.values()].flatMap(({ people }) => people);
  }
}

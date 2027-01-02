/**
 * Lets the people at home live: they talk and listen, drink, water, read, freeze, and get up.
 *
 * A `Household` knows what everybody in one room does at any second. Each of its people needs a live
 * place in `MOTIONS`, and there are not many, so the nearest rooms get them. All others hold still.
 * Nobody starts or stops with a jerk: a body goes over into its movement and out of it.
 */

import { Household } from '../../objects/src/body/life/life.ts';
import type { LifeFigure } from '../../objects/src/body/life/figure.ts';
import type { LifeRoom, Lodger } from '../../objects/src/body/life/room.ts';
import type { BodySelf } from '../../objects/src/body/traits.ts';
import { smoothstep } from '../core/math.ts';
import { objectModel } from './objects/catalog.ts';
import { REST } from './objects/manifest.ts';
import type { ModelJoints } from './objects/model.ts';
import { BONE_VALUES, MOTIONS, type Movement } from './objects/motions.ts';
import type { Placement } from './settlement.ts';
import sitters from './sitters.json' with { type: 'json' };

/** Most live places that one town takes. Whoever walks outside needs some as well. */
const MOST = 36;
/** Meters from the eye to a house in which people still move. Farther away, nobody sees it. */
const REACH = 70;
/** Seconds in which somebody starts to move, or comes to rest. */
const GOES_OVER = 0.8;
/** Most of it that one picture shows, in seconds, however long that took. */
const STEP = 0.1;
/** Bones of the skeleton that all figures share. */
const BONES = 31;

/** What everybody in `RESIDENTS` holds and how, as `objects/src/objects/living/figures.ts` has it. */
export const FIGURES = sitters as unknown as readonly LifeFigure[];

/** Somebody at home, as drawn. */
export interface Guest {
  /** Their row in the settlement. It may change when the town grows. */
  row: number;
  person: number;
  placement: Placement;
  self: BodySelf;
}

/** The people in one house. */
export interface Home {
  house: number;
  building: Placement;
  /** Meters from there to the eye. */
  away: number;
  guests: readonly Guest[];
  room: LifeRoom;
}

/** Somebody who moves, or will as soon as their joints are there. */
interface Body {
  place: number | null;
  /** How much of their own movement is seen, from 0 to 1. The rest is how they hold still. */
  share: number;
}

interface Room {
  /** Who is there, and where. If that changes, it happened in the dark. */
  key: string;
  home: Home;
  life: Household;
  /** What weather, hunger, and cold make of them. */
  mood: string;
  /** How they lived until that changed, and since when it has. */
  before: { life: Household; since: number } | null;
  bodies: readonly Body[];
  /** Whether others are nearer now, so that these come to rest. */
  isResting: boolean;
}

/** What changes how people hold themselves, in steps that one can see. */
const moodOf = ({ room, guests }: Home): string =>
  [
    Math.round(room.world.storm * 4),
    Math.round(room.celsius / 3),
    ...guests.map(({ self }) => `${Math.round(self.tired * 4)} ${Math.round(self.morale * 4)}`),
  ].join();

const keyOf = ({ guests }: Home): string =>
  guests
    .map(({ person, placement: { variant, x, z } }) =>
      [person, variant, x.toFixed(2), z.toFixed(2)].join(' '),
    )
    .join();

/** A whole household, in the space of its house. */
export function householdOf({ building, guests, room }: Home): Household {
  const [sin, cos] = [Math.sin(building.heading), Math.cos(building.heading)];
  return new Household(
    room,
    guests.map(({ placement: p, self }): Lodger => {
      const [x, z] = [p.x - building.x, p.z - building.z];
      return {
        figure: FIGURES[p.variant]!,
        self,
        at: [cos * x - sin * z, p.y - building.y, sin * x + cos * z],
        heading: p.heading - building.heading,
        scale: p.scale,
      };
    }),
  );
}

/** The joints of a figure, once they are there. Asks for them if nobody has. */
function jointsOf(variant: number): ModelJoints | null {
  const { joints } = objectModel('person', variant);
  joints?.request();
  return joints?.binds && joints.address !== null ? joints : null;
}

/** The people in the rooms of one town. */
export class Indoors {
  private rooms: Room[] = [];
  private seconds = 0;
  private readonly bones = new Float32Array(BONES * BONE_VALUES);
  private readonly earlier = new Float32Array(BONES * BONE_VALUES);
  /** Milliseconds that the last call of `at` took, for tools. */
  tookMs = 0;

  /** How many people move by themselves. */
  get count(): number {
    return this.rooms.reduce(
      (sum, { bodies }) => sum + bodies.filter(({ place }) => place !== null).length,
      0,
    );
  }

  get isEmpty(): boolean {
    return this.rooms.length === 0;
  }

  /**
   * Fits the rooms to who is at home. With `atOnce`, nobody has seen them yet, so everybody is in
   * the middle of what they do.
   */
  settle(homes: readonly Home[], seconds: number, atOnce: boolean): void {
    let left = MOST;
    const near = new Set(
      homes
        .filter(({ guests, away }) => guests.length > 0 && away < REACH)
        .sort((a, b) => a.away - b.away)
        .filter(({ guests }) => (left -= guests.length) >= 0),
    );
    const known = new Map(this.rooms.map((room) => [room.home.house, room]));
    this.rooms = homes.flatMap((home): Room[] => {
      const isNear = near.has(home);
      const old = known.get(home.house);
      const key = keyOf(home);
      if (old?.key !== key || (atOnce && !isNear)) {
        if (!isNear) return [];
        const bodies = home.guests.map((): Body => ({ place: null, share: atOnce ? 1 : 0 }));
        const life = householdOf(home);
        const mood = moodOf(home);
        return [{ key, home, life, mood, before: null, bodies, isResting: false }];
      }
      known.delete(home.house);
      const mood = moodOf(home);
      if (mood !== old.mood) {
        old.before = atOnce ? null : { life: old.life, since: seconds };
        old.life = householdOf(home);
        old.mood = mood;
      }
      return [Object.assign(old, { home, isResting: !isNear })];
    });
    // Only those who have left are still in this list.
    for (const room of known.values()) this.rest(room);
  }

  /** What everybody who moves does at a moment, by their row. */
  at(seconds: number): Map<number, Movement> {
    const began = performance.now();
    const passed = Math.min(STEP, Math.max(0, seconds - this.seconds));
    this.seconds = seconds;
    const moves = new Map<number, Movement>();
    for (const room of this.rooms) {
      const { home, bodies, isResting } = room;
      if (room.before && seconds - room.before.since >= GOES_OVER) room.before = null;
      home.guests.forEach(({ row, placement }, who) => {
        const body = bodies[who]!;
        const joints = jointsOf(placement.variant);
        if (!joints) return;
        body.place ??= isResting ? null : (MOTIONS.claim(1)[0] ?? null);
        if (body.place === null) return;
        const step = passed / GOES_OVER;
        body.share = Math.min(1, Math.max(0, body.share + (isResting ? -step : step)));
        MOTIONS.pose(body.place, joints, this.bonesOf(room, who, seconds));
        const kept = 1 - smoothstep(0, 1, body.share);
        moves.set(row, {
          live: body.place,
          ...(kept > 0 && { from: { name: REST, share: 0, kept } }),
        });
      });
    }
    this.rooms = this.rooms.filter((room) => {
      const isGone = room.isResting && room.bodies.every(({ share }) => share === 0);
      if (isGone) this.rest(room);
      return !isGone;
    });
    this.tookMs = performance.now() - began;
    return moves;
  }

  /** Gives all live places back. */
  dispose(): void {
    for (const room of this.rooms) this.rest(room);
    this.rooms = [];
  }

  private bonesOf({ life, before }: Room, who: number, seconds: number): Float32Array {
    const { bones, earlier } = this;
    life.bones(who, seconds, bones);
    if (!before) return bones;
    before.life.bones(who, seconds, earlier);
    const share = smoothstep(0, GOES_OVER, seconds - before.since);
    for (let i = 0; i < bones.length; i += 1)
      bones[i] = earlier[i]! + (bones[i]! - earlier[i]!) * share;
    return bones;
  }

  private rest({ bodies }: Room): void {
    for (const body of bodies) {
      if (body.place !== null) MOTIONS.release([body.place]);
      body.place = null;
    }
  }
}

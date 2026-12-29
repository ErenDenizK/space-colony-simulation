/**
 * Where circles stand outside: on ground that nobody else needs, and each member at a place of
 * their own.
 *
 * A circle of friends looks like one because it leaves everybody room to pass. So none stands on a
 * way, before a door, or close to a wall, and each keeps away from the next one.
 */

import { RandomStream } from '../core/random.ts';
import { OUTSIDE, type Circle, type Outside } from './circles.ts';
import { outOf } from './deck-layout.ts';
import type { AtRail } from './deck-ways.ts';
import { placeOfCell, RAFT_HALF } from './honeycomb.ts';
import { objectModel } from './objects/catalog.ts';
import type { ObjectKind } from './objects/catalog.ts';
import { nearestCell } from './riding.ts';
import type { Placement, SettlementPlan } from './settlement.ts';
import { apartAt, apartOnTheWay, openArc, STRANGERS, type BondOf } from './stance.ts';
import { middleOf, type Spot } from './together.ts';
import type { Stand } from './walk.ts';
import { pairOf } from './yards.ts';

/** What people walk on, or what lies so low, so far out, or so late that it is in nobody's way. */
const UNDERFOOT: ReadonlySet<ObjectKind> = new Set<ObjectKind>([
  ...(['raft', 'raft-link', 'raft-edge', 'spar-walk', 'breakwater', 'flotsam'] as const),
  ...(['name-plate', 'wreck-buoy'] as const),
]);
/** Whoever comes later walks around the others, so far behind their backs, in meters. */
const BEHIND = 1.1;
/** From that way to a wall, and to the edge of a deck, in meters. */
const FROM_WALL = 0.5;
const FROM_EDGE = 0.9;
/** From the nearest who stands there to the middle of a way that others take, in meters. */
const FROM_WAY = { land: 1.8, deck: 1.3 };
/** The same for a track on which rovers drive. */
const FROM_TRACK = 3.2;
/** Between two circles, from one who stands to the next, in meters. */
const BETWEEN = 5;
/** How far from what they meet at people look for room, and in which steps, in meters. */
const LOOKS: Record<Outside, { from: number; to: number }> = {
  door: { from: 3, to: 13 },
  square: { from: 4, to: 15 },
  yard: { from: 3, to: 13 },
  rail: { from: 0, to: 0 },
};
/** The same for children who play, from the door of the school. */
const LOOKS_TO_PLAY = { from: 3, to: 26 };
/** From the middle of their ground to the spots between which they run, in meters. */
export const PLAYGROUND = 3;
/** Spots between which they run. There are more of them than children. */
const SPOTS = 7;
const STEP = 0.8;
/** Directions in which they look for it. */
const AROUND = 20;
/** On the way around a circle, people turn after so much of it, as an angle. */
const TURNS = Math.PI / 6;
/** The ground may rise or fall by so much from one side of a circle to the other, in meters. */
const STEEP = 0.6;
/** Width of the squares in which things are looked up, in meters. */
const SQUARE = 12;

/** The ground of a circle, and where everybody stands. */
export interface Meeting {
  readonly at: Outside;
  /** Where all of them look. */
  readonly middle: Spot;
  /** From there to those who stand around it, in meters. */
  readonly radius: number;
  /** By person. */
  readonly stands: ReadonlyMap<number, Stand>;
  /** The way from the edge of its ground to the square, or to the first raft. */
  readonly away: readonly Spot[];
  /** Rows of the rafts that it needs, if it needs others than those on the way. */
  readonly rafts?: readonly number[];
}

/** Where children play: a few spots on free ground, and the way from there to the square. */
export interface Playground {
  readonly middle: Spot;
  readonly spots: readonly Spot[];
  readonly away: readonly Spot[];
}

/** What a plan has for people who stay outside. */
export interface Grounds {
  readonly plan: SettlementPlan;
  readonly height: (x: number, z: number) => number;
  /** Whether a place belongs to a building, or to a scaffold around one. */
  readonly isTaken: (at: Spot) => boolean;
  /** The way from the door of a structure to the square, and from the yard. */
  readonly pathFrom: (structure: number) => ArrayLike<number> | null;
  readonly yard: ArrayLike<number> | null;
}

/** A place that is free for a circle. */
interface Free {
  readonly middle: Spot;
  /** Direction to which the circle is open, as an angle around y. */
  readonly heading: number;
  readonly away: readonly Spot[];
  readonly rafts?: readonly number[];
}

/** A place that may be free. To find that out takes a while, so nobody asks before they need it. */
interface Candidate {
  readonly middle: Spot;
  /** What is there, or null where no circle has room. */
  readonly look: () => Free | null;
}

/** Works something out only once, when somebody first asks. */
function once<T>(find: () => T): () => T {
  let found: { value: T } | null = null;
  return () => (found ??= { value: find() }).value;
}

/** A piece of a way, and how far people who stand keep from it. */
interface Piece {
  readonly from: Spot;
  readonly to: Spot;
  readonly apart: number;
  /** Everything after it on the way to the square, or to the first raft. */
  readonly rest: readonly Spot[];
}

const metersBetween = ([ax, az]: Spot, [bx, bz]: Spot): number => Math.hypot(ax - bx, az - bz);
const spotsOf = (path: ArrayLike<number>): Spot[] =>
  Array.from({ length: path.length / 2 }, (_, i) => [path[2 * i]!, path[2 * i + 1]!]);
const around = ([x, z]: Spot, angle: number, away: number): Spot => [
  x + Math.sin(angle) * away,
  z + Math.cos(angle) * away,
];

/** The nearest place of a line from a to b. */
function nearestOn([x, z]: Spot, [ax, az]: Spot, [bx, bz]: Spot): Spot {
  const [dx, dz] = [bx - ax, bz - az];
  const share = ((x - ax) * dx + (z - az) * dz) / Math.max(1e-9, dx * dx + dz * dz);
  const by = Math.min(1, Math.max(0, share));
  return [ax + dx * by, az + dz * by];
}

/** Things by the squares of the ground that they reach into. */
class Squares<T> {
  private readonly squares = new Map<number, T[]>();

  add(thing: T, [ax, az]: Spot, [bx, bz]: Spot, reach: number): void {
    const [low, high] = [
      [Math.min(ax, bx) - reach, Math.min(az, bz) - reach],
      [Math.max(ax, bx) + reach, Math.max(az, bz) + reach],
    ].map((corner) => corner.map((at) => Math.floor(at / SQUARE))) as [number[], number[]];
    for (let i = low[0]!; i <= high[0]!; i += 1)
      for (let k = low[1]!; k <= high[1]!; k += 1) {
        const there = this.squares.get(pairOf(i, k));
        if (there) there.push(thing);
        else this.squares.set(pairOf(i, k), [thing]);
      }
  }

  at([x, z]: Spot): readonly T[] {
    return this.squares.get(pairOf(Math.floor(x / SQUARE), Math.floor(z / SQUARE))) ?? [];
  }
}
/** Nothing looks farther than this for what is near it, in meters. */
const REACH = 7;

/** Before whose door a circle meets that meets before a door. */
const houseOf = ({ host, house }: Circle, homes: ReadonlyMap<number, number>): number | null =>
  homes.get(host) ?? house ?? null;

/** The arc of a circle around the place at which all look, which is open ahead. */
export function arcOf(
  { members }: Pick<Circle, 'members'>,
  bondOf: BondOf,
): { radius: number; places: readonly { angle: number; turn: number }[] } {
  const gaps = members.slice(1).map((person, i) =>
    // Two who hardly know each other stand no farther apart than others who came together.
    Math.min(apartOnTheWay(STRANGERS), apartAt('meet', bondOf(members[i]!, person))),
  );
  const arc = openArc(gaps);
  const [first, last] = [arc[0]!, arc.at(-1)!];
  const radius =
    arc.length < 2 ? 0 : (last.right - first.right) / (Math.sin(last.turn) - Math.sin(first.turn));
  // Somebody at the back looks straight ahead, and stands half a circle away from the opening.
  return { radius, places: arc.map(({ turn }) => ({ angle: turn + Math.PI, turn })) };
}

/** Knows where the circles of one town meet. Its plan never changes, so each place is found once. */
export class Meetings {
  private readonly grounds: Grounds;
  private readonly things = new Squares<Placement>();
  private readonly ways = new Squares<Piece>();
  /** Places by what they are at and by circle, the best one first. */
  private readonly free = new Map<string, readonly Candidate[]>();
  private last: { key: string; found: ReadonlyMap<string, Meeting> } | null = null;

  constructor(grounds: Grounds) {
    this.grounds = grounds;
    const { placements, paths, fleet } = grounds.plan;
    for (const thing of placements) {
      if (UNDERFOOT.has(thing.kind)) continue;
      const { width, depth } = objectModel(thing.kind, thing.variant);
      const at = [thing.x, thing.z] as const;
      this.things.add(thing, at, at, (Math.hypot(width, depth) / 2) * thing.scale + REACH);
    }
    for (const { points, width } of paths) {
      const usual = width > 2 ? FROM_TRACK : FROM_WAY.land;
      const apart = fleet ? FROM_WAY.deck : usual;
      spotsOf(points).forEach((to, i, all) => {
        const from = all[i - 1];
        if (from) this.ways.add({ from, to, apart, rest: all.slice(i) }, from, to, REACH);
      });
    }
  }

  /**
   * Where each circle of a day stands, by its key. Those that come first choose first, so whoever
   * has met for long keeps their place when others begin to. A circle for which there is no room is
   * missing. `homes` tells who lives in which house.
   */
  on(
    circles: readonly Circle[],
    homes: ReadonlyMap<number, number>,
    bondOf: BondOf,
  ): ReadonlyMap<string, Meeting> {
    const outside = circles.flatMap((circle) =>
      typeof circle.at === 'string' ? [{ circle, at: circle.at, arc: arcOf(circle, bondOf) }] : [],
    );
    const key = outside
      .map(({ circle, at, arc }) => {
        const turns = arc.places.map(({ turn }) => turn.toFixed(4));
        return [
          circle.key,
          at,
          circle.host,
          houseOf(circle, homes),
          ...circle.members,
          arc.radius,
          ...turns,
        ].join(' ');
      })
      .join('/');
    if (this.last?.key === key) return this.last.found;
    const found = new Map<string, Meeting>();
    for (const { circle, at: wish, arc } of outside) {
      const { radius, places } = arc;
      const isApart = (middle: Spot): boolean =>
        [...found.values()].every(
          (other) => metersBetween(other.middle, middle) >= BETWEEN + other.radius + radius,
        );
      const first = OUTSIDE.indexOf(wish);
      for (const at of [...OUTSIDE.slice(first), ...OUTSIDE.slice(0, first)]) {
        const spot = this.placesAt(at, circle, radius, homes).reduce<Free | null>(
          (free, one) => free ?? (isApart(one.middle) ? one.look() : null),
          null,
        );
        if (!spot) continue;
        const { middle, heading } = spot;
        const stands = circle.members.map((person, i): [number, Stand] => {
          const { angle, turn } = places[i]!;
          const [x, z] = around(middle, heading + angle, radius);
          return [person, { x, z, heading: heading + turn }];
        });
        found.set(circle.key, { ...spot, at, radius, stands: new Map(stands) });
        break;
      }
    }
    this.last = { key, found };
    return found;
  }

  /**
   * The ground on which each group plays, by its key, near its school and off every way. It keeps
   * away from the circles, which begin before the last children are in.
   */
  toPlay(
    groups: readonly { readonly key: string; readonly school: number }[],
    circles: ReadonlyMap<string, Meeting>,
  ): ReadonlyMap<string, Playground> {
    const found = new Map<string, Playground>();
    const taken = [...circles.values()].map(({ middle, radius }) => ({ middle, radius }));
    for (const { key, school } of groups) {
      let ground: Free | null = null;
      for (const { middle, look } of this.nearSchool(school)) {
        const isApart = taken.every(
          (other) => metersBetween(other.middle, middle) >= BETWEEN + other.radius + PLAYGROUND,
        );
        ground = isApart ? look() : null;
        if (ground) break;
      }
      if (!ground) continue;
      const { middle, heading, away } = ground;
      taken.push({ middle, radius: PLAYGROUND });
      const spots = Array.from({ length: SPOTS }, (_, i) =>
        around(middle, heading + (2 * Math.PI * i) / SPOTS, PLAYGROUND),
      );
      found.set(key, { middle, spots, away });
    }
    return found;
  }

  /** Whether children have room to play near a school at all. */
  hasPlayground(school: number): boolean {
    return this.nearSchool(school).some(({ look }) => look() !== null);
  }

  private nearSchool(school: number): readonly Candidate[] {
    const key = `play ${school}`;
    let known = this.free.get(key);
    if (!known) {
      const door = this.grounds.pathFrom(school);
      const luck = new RandomStream('spot', key);
      known = door ? this.beside(LOOKS_TO_PLAY, [door[0]!, door[1]!], PLAYGROUND, luck) : [];
      this.free.set(key, known);
    }
    return known;
  }

  /** Every place that may be free before the door of a host, or at any other place of the town. */
  private placesAt(
    at: Outside,
    circle: Circle,
    radius: number,
    homes: ReadonlyMap<number, number>,
  ): readonly Candidate[] {
    const { plan, yard, pathFrom } = this.grounds;
    const wide = Math.ceil(radius * 10) / 10;
    const house = at === 'door' ? houseOf(circle, homes) : null;
    const key = `${at} ${house} ${wide} ${circle.key}`;
    const known = this.free.get(key);
    if (known) return known;
    const luck = new RandomStream('spot', circle.key);
    const from =
      at === 'door' ? (house === null ? null : pathFrom(house)) : at === 'yard' ? yard : null;
    const found =
      at === 'rail'
        ? this.alongRail(plan.rail ?? [], wide, luck)
        : at === 'square'
          ? this.beside(LOOKS[at], [0, 0], wide, luck)
          : from
            ? this.beside(LOOKS[at], [from[0]!, from[1]!], wide, luck)
            : [];
    this.free.set(key, found);
    return found;
  }

  /** Places around something, the nearest ones first. */
  private beside(
    { from, to }: { from: number; to: number },
    middle: Spot,
    radius: number,
    luck: RandomStream,
  ): Candidate[] {
    const turned = luck.uniform();
    const found: Candidate[] = [];
    for (let away = from + radius; away <= to; away += STEP)
      for (let i = 0; i < AROUND; i += 1) {
        // To the left and to the right by turns, so that no direction is better than the others.
        const angle = 2 * Math.PI * (turned + ((i % 2 ? -1 : 1) * Math.ceil(i / 2)) / AROUND);
        const spot = around(middle, angle, away);
        const look = once((): Free | null => {
          const leads = this.isFree(spot, radius) ? this.wayFrom(spot, radius) : null;
          // They leave the side open on which the town is.
          const heading = Math.atan2(-spot[0], -spot[1]);
          return leads && { middle: spot, heading, away: leads };
        });
        found.push({ middle: spot, look });
      }
    return found;
  }

  /** Free places along the rail of the outermost raft, open to the sea. */
  private alongRail(rail: readonly AtRail[], radius: number, luck: RandomStream): Candidate[] {
    const found = rail.flatMap(({ x, z, across, heading, pathFrom, rafts }): Candidate[] => {
      // As close to the rail as somebody still gets around them.
      for (let back = radius; back < radius + 4; back += 0.4) {
        const middle = around([x, z], across + Math.PI, back);
        if (!this.isFree(middle, radius)) continue;
        const [, ...rest] = spotsOf(pathFrom(...middle));
        const first = rest.findIndex((spot) => metersBetween(spot, middle) > radius + BEHIND);
        if (first < 0) continue;
        const free = { middle, heading, away: rest.slice(first), rafts };
        return [{ middle, look: () => free }];
      }
      return [];
    });
    const turned = found.length > 0 ? luck.integer(0, found.length - 1) : 0;
    return [...found.slice(turned), ...found.slice(0, turned)];
  }

  /** Whether a circle has room around a place, with the way behind the backs of those who stand. */
  private isFree(middle: Spot, radius: number): boolean {
    const { height, isTaken, plan } = this.grounds;
    const ring = radius + BEHIND;
    const edge = Array.from({ length: 12 }, (_, i) => around(middle, (i / 6) * Math.PI, ring));
    const isClear =
      this.ways
        .at(middle)
        .every(
          ({ from, to, apart }) =>
            metersBetween(nearestOn(middle, from, to), middle) >= radius + apart,
        ) && this.isOpen(middle, ring + FROM_WALL);
    if (!isClear) return false;
    if (plan.fleet) return edge.every((at) => this.isOnDeck(at));
    if ([middle, ...edge].some(isTaken)) return false;
    const heights = edge.map((at) => height(...at));
    return Math.max(...heights) - Math.min(...heights) < STEEP;
  }

  /** Whether nothing stands within some meters of a place. */
  private isOpen(at: Spot, room: number): boolean {
    return this.things.at(at).every(({ kind, variant, x, z, heading, scale }) => {
      const { width, depth } = objectModel(kind, variant);
      const [dx, dz] = [at[0] - x, at[1] - z];
      const [sin, cos] = [Math.sin(heading), Math.cos(heading)];
      const right = Math.abs(cos * dx - sin * dz) - (width / 2) * scale;
      const ahead = Math.abs(sin * dx + cos * dz) - (depth / 2) * scale;
      return Math.hypot(Math.max(0, right), Math.max(0, ahead)) >= room;
    });
  }

  private isOnDeck([x, z]: Spot): boolean {
    const { front } = this.grounds.plan;
    const raft = placeOfCell(nearestCell(x, z, front), front);
    const [dx, dz] = [x - raft.x, z - raft.z];
    const [sin, cos] = [Math.sin(front), Math.cos(front)];
    return outOf(dx * cos - dz * sin, dx * sin + dz * cos) <= RAFT_HALF - FROM_EDGE;
  }

  /** How people get away from a circle: straight to the nearest way, and along it to the square. */
  private wayFrom(middle: Spot, radius: number): Spot[] | null {
    let best: Spot[] | null = null;
    let least = Infinity;
    for (const { from, to, rest } of this.ways.at(middle)) {
      const joins = nearestOn(middle, from, to);
      const away = metersBetween(joins, middle);
      if (away >= least || !this.isStraight(middle, joins, radius)) continue;
      [best, least] = [[joins, ...rest], away];
    }
    return best;
  }

  /** Whether nothing is in between the edge of a circle and a place. */
  private isStraight(middle: Spot, to: Spot, radius: number): boolean {
    const away = metersBetween(middle, to);
    for (let gone = radius + BEHIND; gone < away; gone += 0.5) {
      const share = gone / away;
      const at: Spot = [
        middle[0] + (to[0] - middle[0]) * share,
        middle[1] + (to[1] - middle[1]) * share,
      ];
      if (!this.isOpen(at, FROM_WALL) || (this.grounds.plan.fleet && !this.isOnDeck(at)))
        return false;
    }
    return true;
  }
}

/**
 * The way from where some members of a circle stand to the square, as x and z of every corner. They
 * step back from it first and go around the others, so nobody walks through a circle.
 */
export function pathOf(
  { middle, radius, stands, away }: Meeting,
  people: readonly number[],
): number[] {
  const at = middleOf(
    people.map((person): Spot => {
      const { x, z } = stands.get(person)!;
      return [x, z];
    }),
  );
  const angleTo = ([x, z]: Spot): number => Math.atan2(x - middle[0], z - middle[1]);
  const [next] = away as [Spot];
  const goal = angleTo(next);
  // Somebody alone has nobody to go around.
  const from = radius > 0 ? angleTo(at) : goal;
  const turn = Math.atan2(Math.sin(goal - from), Math.cos(goal - from));
  const count = Math.ceil(Math.abs(turn) / TURNS);
  const ring = Array.from({ length: count + 1 }, (_, i) =>
    around(middle, from + (turn * i) / Math.max(1, count), radius + BEHIND),
  );
  return [at, ...(stands.size > 1 ? ring : []), ...away].flat();
}

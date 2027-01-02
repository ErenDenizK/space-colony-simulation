/** Where people go to on foot, and how they get there from anywhere else. */

import type { Stone } from '../core/colony/stones.ts';
import { clamp } from '../core/math.ts';
import { RandomStream } from '../core/random.ts';
import type { AtRail } from './deck-ways.ts';
import { isAmongCarts } from './carts.ts';
import type { Circle } from './circles.ts';
import { passageOf, type Passage } from './doors.ts';
import { ABOARD, type Goal } from './errands.ts';
import { ROW_METERS, SLAB_METERS } from './graves.ts';
import { Meetings, pathOf, type Meeting, type Playground } from './meeting.ts';
import type { ObjectKind } from './objects/catalog.ts';
import { CARGO_STEPS } from './objects/home-ship.ts';
import type { Playing } from './play.ts';
import type { Placement, SettlementPlan } from './settlement.ts';
import type { BondOf, Stance } from './stance.ts';
import type { Spot } from './together.ts';
import type { Stand } from './walk.ts';
import { Net, waysOf } from './ways.ts';
import { spotsOf, Yards } from './yards.ts';

export type HeightProbe = (x: number, z: number) => number;

/** One end of a way. */
export interface Place {
  /** The same for everything that happens at one spot. */
  readonly key: string;
  /** x and z of every corner of the path from here to the square. */
  readonly path: ArrayLike<number>;
  /** The same path from another spot here. Without it, the rest stays as it is. */
  readonly pathFrom?: (x: number, z: number) => ArrayLike<number>;
  /**
   * Where things stand close around a place: the steps from a spot there to the path that all others
   * take, around everything, and that path. Nobody cuts the corners of these steps.
   */
  readonly lane?: { from: (x: number, z: number) => readonly number[]; road: ArrayLike<number> };
  /** The door that they go through, or null where they stay outside. */
  readonly passage: Passage | null;
  /** Direction in which they look while they stand here, as an angle around y. */
  readonly heading: number;
  /** What people do here with each other, or `work` where nothing is told. */
  readonly stance?: Stance;
  /** The one thing that everybody here looks at, as x and z, wherever they stand. */
  readonly looksAt?: Spot;
  /** Direction across which they stand in a row, where they do not look straight ahead. */
  readonly across?: number;
  /** Meters that are free to the left and to the right of here. Without it, there is enough. */
  readonly room?: readonly [left: number, right: number];
  /** The same ahead of here and behind. Without it, all stand in one row. */
  readonly depth?: readonly [ahead: number, behind: number];
  /** The same place on another side, for whoever finds no room here. */
  readonly elsewhere?: Place;
  /** Where each person stands, by person, if everybody has a place of their own here. */
  readonly seats?: ReadonlyMap<number, Stand>;
  /** Seconds that they spend here. It is `Infinity` where they stay until their errand is over. */
  readonly staySeconds: number;
  /** Whether they stand right there for just that long, because of what they do. See `works.ts`. */
  readonly isExact?: true;
  /** Whether it is the hold of a ship. Nobody lives there, so they come out of it again. */
  readonly isHold?: true;
  /**
   * So many meters after the beginning of the way there and before its end, nobody keeps to the
   * right, because there is no room beside it.
   */
  readonly narrow?: readonly [after: number, before: number];
  /** The same for whoever leaves this place for one that does not tell. */
  readonly leaves?: number;
  /** How fast they walk there, as a share of their usual speed. Whoever pulls something is slow. */
  readonly pace?: number;
  /** Rows of the rafts that ever lie below this place. While none is there, nobody goes. */
  readonly rafts?: readonly number[];
}

/** Seconds that people spend behind a door, at a stone, at work on something, and anywhere else. */
const STAY = { inside: 60, stone: 40, work: 60, site: 80, crates: 14, rail: 90, other: 20 };
/** How long a child who plays stands at one spot, in seconds, and how fast they run to the next. */
const PLAY = { least: 0.2, most: 3, pace: 1.4 };
/** Foot and top of the stair of a ship, and a place behind its door, in the space of the ship. */
const SHIP_STAIR = [
  [1.84, 0.1, 3.7],
  [1.84, 2.5, 2],
  [1.84, 2.5, 0.2],
] as const;
/** Where people bring what comes out of a hold. */
export type Unloaded = 'yard' | 'shelves';
/** What the ways of things lead to from which people carry something away, or to which. */
const STOCKS: Partial<Record<ObjectKind, 'hold' | 'yard' | 'shelves'>> = {
  'home-ship-load': 'hold',
  panels: 'yard',
  'stores-rack': 'shelves',
};
/** Seconds that somebody is in the hold, and that they spend at a pallet with what they bring. */
const UNLOADS = { hold: 6, pallet: 7.5 };
/**
 * Ways into the hold of a ship, to where a wall or the load hides whoever takes something there. In
 * the space of its load: to the left and ahead, in meters. The first one leads behind what still
 * stands in the middle, and the second one behind the front wall, once there is room.
 */
const INTO_HOLD = {
  toe: [-1.6, 8.85],
  sill: [-2.18, 4.76],
  full: [
    [-2.18, 2.8],
    [-1.9, 1.2],
    [-0.65, 0.95],
  ],
  emptier: [
    [-2.4, 3.6],
    [-3.85, 3.58],
  ],
} as const;
/** From this version of the load on, nothing stands behind the front wall any more. */
const EMPTIER_FROM = 2;
/** From somebody who unloads to the middle of the pallet before them, in meters. */
export const PALLET_AHEAD = 0.69;
/** Carts and wagons wait and turn on this ground before the gate of a yard. See `carts.ts`. */
const CARTS_WAIT = { deep: 7.6, aside: 13 };
/** Rovers come so close to the end of a track, and so far to its side, in meters. See `rovers.ts`. */
const ROVERS = { turn: 10.5, reach: 4.1 };
/** Whoever passes a pallet keeps so far from its middle, in meters. */
const PALLET_ROOM = { along: 1, before: 0.4, beside: 0.72 };
/**
 * Pallets for what comes out of the hold, in rows beside the ways: how many, how far people stand
 * from the way, how much is free around each and beside those who pass, and how far apart they are,
 * all in meters.
 */
const PALLETS = {
  ...{
    yard: 3,
    shelves: 2,
    beside: [1.25, 2, 2.75, 3.5, 4.25, 5, 6, 7],
    free: 0.75,
    passing: 1.45,
    apart: 1.8,
    row: [0, 1, -1, 2, -2],
  },
  ...{ before: { yard: 6.9, shelves: 0.6 }, step: 0.5, most: 20 },
};
/** How far in front of a slab people stand, in meters. */
const BEFORE_STONE = 0.9;
/** A second row of people fits between the slabs, so many meters behind the first one. */
const SECOND_ROW = 0.85;
/** Free ground at the edge of the field of stones, in meters. */
const FIELD_EDGE = 3;
/** How far from the middle of the square people stop, in meters. */
const SQUARE = [4, 9] as const;
/** Two paths this close to each other are one, in meters. */
const SAME_PATH = 4.5;
/** Corners that people leave out where they go over from one path to another. */
const MOST_CUT = 3;
/**
 * Where two ways meet in a corner sharper than this, as the cosine of the turn, nobody walks to its
 * point and back. They cross over so many meters before it. Ways keep 1.65 m from every wall, so
 * nothing stands in such a corner.
 */
const SHARP = { turn: -0.3, before: 2.8 };

/**
 * On a deck, two ways may meet a few steps past the place where somebody goes over from one to the
 * other, and on land two ways may meet in a sharp corner. Where a way comes back like this within so
 * many meters of itself, they leave that part out. Ways on land keep farther from every wall than
 * that, and those on a deck have more than half as much room beside them, so nothing is in between.
 */
const SPIKE = { turn: -0.2, wide: 1.2 };

/** Knows every place of a town. The plan of a town never changes, so each is worked out once. */
export class Places {
  private readonly plan: SettlementPlan;
  private readonly height: HeightProbe;
  private readonly paths = new Map<number, { row: number; path: ArrayLike<number> }>();
  private readonly stoneOf = new Map<number, Placement>();
  private readonly field: { path: ArrayLike<number>; stones: Placement[] } | null = null;
  private readonly pad: { building: Placement; path: ArrayLike<number> } | null = null;
  /** The way from each site, by its plot, and from whatever people carry things to and from. */
  private readonly sites = new Map<number, ArrayLike<number>>();
  private readonly stocks = new Map<string, ArrayLike<number>>();
  private readonly known = new Map<string, Place | null>();
  /** The load of a ship with a hold, and the version of it that shows now. */
  private readonly load: Placement | null = null;
  private loadStep = 0;
  private pallets: Readonly<Record<Unloaded, readonly Place[]>> | null = null;
  /** Made when somebody first sets out. */
  private net: Net | null = null;
  private readonly yards: Yards | null;
  /** Made when circles first meet, or children first play. */
  private meetings: Meetings | null = null;
  /** Where the circles of the day stand, by their keys. */
  private grounds: ReadonlyMap<string, Meeting> = new Map();
  /** Where the children of the day play, by the keys of their groups. */
  private playgrounds: ReadonlyMap<string, Playground> = new Map();

  constructor(plan: SettlementPlan, stones: readonly Stone[], height: HeightProbe) {
    this.plan = plan;
    this.height = height;
    // On a raft there is only one way between two buildings, and scaffolds make room for it.
    this.yards = plan.fleet ? null : new Yards(plan.placements);
    const placed = plan.placements.filter(({ kind }) => kind === 'stone');
    placed.forEach((placement, i) => this.stoneOf.set(stones[i]?.person ?? -1, placement));
    for (const { placement: row, points } of plan.paths) {
      const building = plan.placements[row]!;
      if (building.structure !== null) this.paths.set(building.structure, { row, path: points });
      else if (building.kind === 'stone') this.field = { path: points, stones: placed };
      else if (building.kind === 'landing-pad') this.pad = { building, path: points };
      else if (building.kind === 'home-ship') this.paths.set(ABOARD, { row, path: points });
      else if (building.kind === 'stakes') this.sites.set(building.plot!, points);
      else {
        const stock = STOCKS[building.kind];
        if (stock) this.stocks.set(stock, points);
        if (stock === 'hold' && building.variant < CARGO_STEPS) this.load = building;
      }
    }
  }

  /**
   * Finds the ground of every circle of a day, and of the children who play on it. `homes` tells who
   * lives in which house. Before that, none of them has a place outside.
   */
  gather(
    circles: readonly Circle[],
    homes: ReadonlyMap<number, number>,
    bondOf: BondOf,
    playing: readonly Playing[] = [],
  ): void {
    this.grounds = this.free.on(circles, homes, bondOf);
    this.playgrounds = this.free.toPlay(playing, this.grounds);
  }

  private get free(): Meetings {
    return (this.meetings ??= new Meetings({
      ...{ plan: this.plan, height: this.height },
      isTaken: (at) => this.isTaken(at),
      pathFrom: (structure) => this.paths.get(structure)?.path ?? null,
      yard: this.stocks.get('yard') ?? null,
    }));
  }

  /** Whether there is room for children to play near their school. */
  hasGround({ school }: Playing): boolean {
    return this.free.hasPlayground(school);
  }

  /** Whether a place belongs to a building, to a scaffold around one, or to the carts of the yard. */
  isTaken(at: Spot): boolean {
    const { gate } = this.plan;
    return (this.yards?.holds(at) ?? false) || (!!gate && isAmongCarts(gate, at));
  }

  /** Every place at which somebody of a circle stands on this day, whether they are there or not. */
  get seats(): readonly Stand[] {
    const inCircles = [...this.grounds.values()].flatMap(({ stands }) => [...stands.values()]);
    const atPlay = [...this.playgrounds.values()].flatMap(({ spots }) =>
      spots.map(([x, z]): Stand => ({ x, z, heading: 0 })),
    );
    return [...inCircles, ...atPlay];
  }

  /** One of the spots between which children run. Each begins at another one. */
  private atPlay({ key, members }: Playing, child: number): Place | null {
    const ground = this.playgrounds.get(key);
    return ground ? this.spotToPlay(key, ground, members.indexOf(child), PLAY.least) : null;
  }

  private spotToPlay(
    key: string,
    { middle, spots, away }: Playground,
    nth: number,
    staySeconds: number,
  ): Place {
    const [x, z] = spots[nth % spots.length]!;
    return {
      key: `play ${key} ${nth} at ${middle.map((one) => one.toFixed(1)).join(' ')}`,
      ...{ path: [x, z, ...away.flat()], passage: null, isExact: true, staySeconds },
      heading: Math.atan2(middle[0] - x, middle[1] - z),
    };
  }

  /**
   * Where a child runs next, from the spot at which they are. Nobody else is at that spot or on the
   * way there, as `isTaken` tells by its key. `luck` is that of this child at this moment.
   */
  playOn(
    { key }: Playing,
    at: Place,
    isTaken: (key: string) => boolean,
    luck: RandomStream,
  ): Place | null {
    const ground = this.playgrounds.get(key);
    if (!ground) return null;
    const next = ground.spots
      .map((_, nth) => this.spotToPlay(key, ground, nth, luck.between(PLAY.least, PLAY.most)))
      .filter((place) => place.key !== at.key && !isTaken(place.key));
    const place = next[luck.integer(0, next.length - 1)];
    // Nobody keeps to the right on open ground.
    return place ? { ...place, pace: PLAY.pace, narrow: [Infinity, 0] } : null;
  }

  /** The place of some members of a circle, who come together. */
  private ofCircle(circle: Circle, people: readonly number[]): Place | null {
    const { at, key, members } = circle;
    if (typeof at !== 'string') {
      const place = this.of({ structure: at.inside }, people[0]!);
      return place?.passage ? { ...place, staySeconds: Infinity } : null;
    }
    const ground = this.grounds.get(key);
    if (!ground) return null;
    const { middle, stands, rafts } = ground;
    const path = pathOf(ground, people);
    return {
      // If the circle moves or its people change, everybody gets another place in it.
      key: `circle ${key}: ${members.join(' ')} at ${middle.map((one) => one.toFixed(1)).join(' ')}`,
      ...{ path, passage: null, stance: 'meet', seats: stands, staySeconds: Infinity },
      heading: Math.atan2(middle[0] - path[0]!, middle[1] - path[1]!),
      ...(rafts && { rafts }),
    };
  }

  /** The place of a goal for some people who go there together. `mends` is set for whoever works on a building from outside. */
  of(
    goal: Goal,
    person: number,
    mends = false,
    people: readonly number[] = [person],
  ): Place | null {
    if ('circle' in goal) return this.ofCircle(goal.circle, people);
    if ('play' in goal) return this.atPlay(goal.play, person);
    // At sea, the evening and the dead lead to the same place: the rail before the open water.
    if (this.plan.rail && 'stone' in goal) return this.atRail(goal.stone);
    if (this.plan.rail && 'place' in goal && goal.place === 'square') return this.atRail(person);
    const key =
      'structure' in goal
        ? `${mends ? 'mend' : 'structure'} ${goal.structure}`
        : 'stone' in goal
          ? `stone ${goal.stone}`
          : 'site' in goal
            ? `site ${goal.site}`
            : `${goal.place} ${goal.place === 'square' ? person : ''}`;
    let place = this.known.get(key);
    if (place === undefined) {
      place =
        'structure' in goal
          ? this.building(goal.structure, key, mends)
          : 'stone' in goal
            ? this.stone(goal.stone, key)
            : 'site' in goal
              ? siteAt(goal.site, this.sites.get(goal.site))
              : goal.place === 'pad'
                ? this.ship(key)
                : goal.place === 'square'
                  ? square(key, person)
                  : ((goal.place === 'hold' ? this.hold(key) : null) ??
                    before(key, this.stocks.get(goal.place), STAY.crates));
      this.known.set(key, place);
    }
    return place;
  }

  /** The way from one place to another, or from a spot near the first one. */
  wayTo(
    from: Place,
    to: Place,
    isThere: (row: number) => boolean,
    spot?: readonly [x: number, z: number],
  ): number[] {
    const [x = from.path[0]!, z = from.path[1]!] = spot ?? [];
    const out = from.lane?.from(x, z) ?? [];
    const into = to.lane?.from(to.path[0]!, to.path[1]!) ?? [];
    const start = from.lane?.road ?? (spot ? restOf(from.path, x, z) : from.path);
    const end = to.lane?.road ?? to.path;
    const between =
      from.lane && start === end ? [start[0]!, start[1]!] : this.between(start, end, isThere);
    const back = spotsOf(Float64Array.from(into)).toReversed().slice(1);
    return [...out.slice(0, -2), ...between, ...back.flat()];
  }

  /**
   * The way that people take from one path to another: over ground that feet have worn, and never
   * over a place where people build. `isThere` tells which buildings stand and are used.
   */
  between(
    from: ArrayLike<number>,
    to: ArrayLike<number>,
    isThere: (row: number) => boolean,
  ): number[] {
    this.net ??= new Net(waysOf(this.plan.placements, this.plan.paths));
    const line = withoutSpikes(
      spotsOf(this.net.between(from, to, isThere) ?? wayBetween(from, to)),
    );
    const way = this.yards ? this.yards.lead(line) : null;
    // Only towns on a survey have a gate of a yard, and all others keep the ways that they had.
    return (way && this.plan.gate ? cutCorners(way) : (way ?? line)).flat();
  }

  /**
   * How somebody goes on who set out before the town was laid out like this. That is the very same
   * way, unless something is built on it now.
   */
  onward(way: readonly Spot[]): readonly Spot[] {
    return this.yards?.leadIfNeeded(way) ?? way;
  }

  /** A place at the rail of the outermost raft. Everybody has a usual one. */
  private atRail(person: number): Place | null {
    const { rail = [] } = this.plan;
    if (rail.length === 0) return null;
    const row = new RandomStream('rail', person).integer(0, rail.length - 1);
    const key = `rail ${row}`;
    const known = this.known.get(key);
    if (known) return known;
    const placeAt = ({ rafts, ...at }: AtRail): Place => ({
      ...{ key, passage: null, staySeconds: STAY.rail, rafts, stance: 'rail' },
      ...{ path: at.path, pathFrom: at.pathFrom, heading: at.heading, across: at.across },
      room: at.room,
    });
    const other = rail.find(({ across }) => across !== rail[row]!.across);
    const place = { ...placeAt(rail[row]!), ...(other && { elsewhere: placeAt(other) }) };
    this.known.set(key, place);
    return place;
  }

  private building(structure: number, key: string, mends: boolean): Place | null {
    const found = this.paths.get(structure);
    if (!found) return null;
    const { row, path } = found;
    const building = this.plan.placements[row]!;
    const passage = passageOf(building, row, this.height);
    return {
      key,
      path,
      passage: mends ? null : passage,
      heading: (passage?.heading ?? building.heading) + Math.PI,
      staySeconds: mends || !passage ? STAY.work : STAY.inside,
    };
  }

  /** Tells how much of the load is left, by its version. Whoever goes in hides behind the rest. */
  showLoad(variant: number): void {
    const isOther = this.hidesElsewhere(variant);
    this.loadStep = variant;
    if (isOther) this.known.delete('hold ');
  }

  /** Whether people hide at another place in the hold once another version of the load shows. */
  hidesElsewhere(variant: number): boolean {
    return !!this.load && variant >= EMPTIER_FROM !== this.loadStep >= EMPTIER_FROM;
  }

  /** Up the ramp and into the hold, where nobody sees from outside how somebody takes a crate. */
  private hold(key: string): Place | null {
    const path = this.stocks.get('hold');
    if (!this.load || !path) return null;
    const { x, y, z, heading } = this.load;
    const [sin, cos] = [Math.sin(heading), Math.cos(heading)];
    const at = ([left, ahead]: readonly [number, number]): [number, number, number] => [
      x + cos * left + sin * ahead,
      y,
      z - sin * left + cos * ahead,
    ];
    const ground = (spot: readonly [number, number, number]): [number, number, number] => [
      spot[0],
      this.height(spot[0], spot[2]),
      spot[2],
    ];
    const inside = this.loadStep < EMPTIER_FROM ? INTO_HOLD.full : INTO_HOLD.emptier;
    const points = [
      ground([path[0]!, 0, path[1]!]),
      ground(at(INTO_HOLD.toe)),
      at(INTO_HOLD.sill),
      ...inside.map(at),
    ];
    return {
      ...{ key, path, heading: heading + Math.PI, staySeconds: UNLOADS.hold, isHold: true },
      passage: { row: -1, openSeconds: 0, innerSeconds: 0, points, heading },
    };
  }

  /**
   * Where somebody puts down what they have carried out of the hold: right before a pallet beside the
   * way to the yard or the shelves. There is a place for each of a few people.
   */
  get unloading(): Readonly<Record<Unloaded, readonly Place[]>> {
    if (this.pallets) return this.pallets;
    const walked = this.load ? this.walked : [];
    const taken: Spot[] = [];
    const find = (stock: Unloaded): Place[] => {
      const way = this.load ? spotsOf(this.stocks.get(stock) ?? []) : [];
      let most: { pallets: Spot[]; places: Place[] } = { pallets: [], places: [] };
      for (const beside of PALLETS.beside)
        for (let s = PALLETS.before[stock]; s < PALLETS.most; s += PALLETS.step)
          for (const side of [1, -1]) {
            const on = alongWay(way, s);
            if (!on || most.places.length >= PALLETS[stock]) continue;
            const { spot, ahead, rest } = on;
            const heading = ahead + (side * Math.PI) / 2;
            const [sin, cos] = [Math.sin(heading), Math.cos(heading)];
            const at = (left: number, out: number): Spot => [
              spot[0] + cos * left + sin * out,
              spot[1] - sin * left + cos * out,
            ];
            // They stand in a row, the first ones in its middle.
            const row = PALLETS.row
              .map((nth) => nth * PALLETS.apart)
              .filter((left) => this.isFreeFor(at(left, beside + PALLET_AHEAD), taken, walked))
              .slice(0, PALLETS[stock]);
            if (row.length <= most.places.length) continue;
            most = {
              pallets: row.map((left) => at(left, beside + PALLET_AHEAD)),
              places: row.map((left, nth) => ({
                key: `${stock} pallet ${nth}`,
                path: [...at(left, beside), ...spot, ...rest.flat()],
                ...{ passage: null, isExact: true, heading, staySeconds: UNLOADS.pallet },
              })),
            };
          }
      taken.push(...most.pallets);
      return most.places;
    };
    return (this.pallets = { yard: find('yard'), shelves: find('shelves') });
  }

  /** How far somebody can go to each side before they touch a pallet, as `Foreman` tells for sites. */
  roomBeside({ x, z, heading }: { x: number; z: number; heading: number }): {
    left: number;
    right: number;
  } {
    const room = { left: Infinity, right: Infinity };
    if (!this.load) return room;
    const [sin, cos] = [Math.sin(heading), Math.cos(heading)];
    for (const { path, heading: to } of [...this.unloading.yard, ...this.unloading.shelves]) {
      const dx = path[0]! + Math.sin(to) * PALLET_AHEAD - x;
      const dz = path[1]! + Math.cos(to) * PALLET_AHEAD - z;
      const left = cos * dx - sin * dz;
      // Whoever stands right before one looks at it.
      if (Math.abs(sin * dx + cos * dz) > PALLET_ROOM.along) continue;
      if (Math.abs(left) < PALLET_ROOM.before) continue;
      const side = left > 0 ? 'left' : 'right';
      room[side] = Math.min(room[side], Math.abs(left) - PALLET_ROOM.beside);
    }
    return room;
  }

  /** People go on to the same pallets and the same place in the hold after the town was laid out anew. */
  keepUnloading(before: Places): void {
    this.showLoad(before.loadStep);
    this.pallets = before.unloading;
  }

  /** The ways between the ship, the yard, the shelves, and the square, as people walk them. */
  private get walked(): readonly (readonly Spot[])[] {
    const ends = [this.paths.get(ABOARD)?.path, ...this.stocks.values()].filter((one) => !!one);
    const square = ends.slice(0, 1).map((path) => Array.from(path).slice(-4));
    return ends.flatMap((from, i) =>
      [...ends.slice(i + 1), ...square].map((to) => spotsOf(this.between(from, to, () => true))),
    );
  }

  private isAmongCarts([x, z]: Spot): boolean {
    const { gate } = this.plan;
    if (!gate) return false;
    const [dx, dz] = [x - gate.spot[0], z - gate.spot[1]];
    const [sin, cos] = [Math.sin(gate.heading), Math.cos(gate.heading)];
    const isBefore = -(sin * dx + cos * dz) < CARTS_WAIT.deep;
    return isBefore && Math.abs(cos * dx - sin * dz) < CARTS_WAIT.aside;
  }

  /** Whether nothing stands near a place, and no way leads over it. */
  private isFreeFor(
    at: Spot,
    taken: readonly Spot[],
    walked: readonly (readonly Spot[])[],
  ): boolean {
    const away = ([x, z]: Spot): number => Math.hypot(at[0] - x, at[1] - z);
    if (this.isAmongCarts(at) || this.isTaken(at) || taken.some((one) => away(one) < PALLETS.apart))
      return false;
    const isClear = (corners: readonly Spot[], room: number): boolean =>
      corners.every((corner, i) => {
        const next = corners[i + 1] ?? corner;
        const [dx, dz] = [next[0] - corner[0], next[1] - corner[1]];
        const along = (at[0] - corner[0]) * dx + (at[1] - corner[1]) * dz;
        const t = clamp(along / Math.max(1e-6, dx * dx + dz * dz), 0, 1);
        return away([corner[0] + dx * t, corner[1] + dz * t]) > room;
      });
    // Rovers drive beside the middle of a track, and turn before its end.
    const isOffTrack = (points: ArrayLike<number>): boolean => {
      const driven = alongWay(spotsOf(points), ROVERS.turn);
      return !driven || isClear([driven.spot, ...driven.rest], ROVERS.reach);
    };
    return (
      walked.every((way) => isClear(way, PALLETS.passing)) &&
      this.plan.paths.every(
        ({ points, width }) =>
          isClear(spotsOf(points), width / 2 + PALLETS.free) && (width <= 2 || isOffTrack(points)),
      )
    );
  }

  /** Up the stair of the ship that stands on the pad. */
  private ship(key: string): Place | null {
    if (!this.pad) return null;
    const { building, path } = this.pad;
    const { x, y, z, heading } = building;
    const [sin, cos] = [Math.sin(heading), Math.cos(heading)];
    const points = SHIP_STAIR.map(([right, up, ahead]): [number, number, number] => [
      x + cos * right + sin * ahead,
      y + up,
      z - sin * right + cos * ahead,
    ]);
    const [foot] = points as [[number, number, number]];
    return {
      key,
      path: [foot[0], foot[2], ...Array.from(path)],
      passage: { row: -1, openSeconds: 0, innerSeconds: 0, points, heading },
      heading,
      staySeconds: STAY.other,
    };
  }

  private stone(person: number, key: string): Place | null {
    const stone = this.stoneOf.get(person);
    if (!stone || !this.field) return null;
    const heading = this.plan.lookout?.heading ?? stone.heading;
    const path = amongStones(this.field.path, this.field.stones, stone, heading);
    return {
      ...{ key, path, passage: null, heading: heading + Math.PI, staySeconds: STAY.stone },
      ...{ stance: 'stone', looksAt: [stone.x, stone.z], depth: [0, SECOND_ROW] },
    };
  }
}

/**
 * The same place for a group that stands at another spot of it, because others have taken the usual
 * one. The path begins there, so that they walk to where they stand instead of gliding there.
 */
export const movedTo = (place: Place, [x, z]: Spot): Place => ({
  ...place,
  // Nobody walks to the usual spot first. They leave the path at the corner before it.
  path: place.pathFrom?.(x, z) ?? [x, z, ...Array.from(place.path).slice(2)],
});

/** A place on a way after some meters, where the way leads there, and its corners from there on. */
function alongWay(
  way: readonly Spot[],
  meters: number,
): { spot: Spot; ahead: number; rest: Spot[] } | null {
  let left = meters;
  for (let i = 0; i + 1 < way.length; i += 1) {
    const [[ax, az], [bx, bz]] = [way[i]!, way[i + 1]!];
    const long = Math.hypot(bx - ax, bz - az);
    if (left <= long && long > 0) {
      const t = left / long;
      const spot: Spot = [ax + (bx - ax) * t, az + (bz - az) * t];
      return { spot, ahead: Math.atan2(bx - ax, bz - az), rest: way.slice(i + 1) };
    }
    left -= long;
  }
  return null;
}

/** Where people come to the site on a plot, at the end of the way from it. */
export function siteAt(plot: number, way: ArrayLike<number> | undefined): Place | null {
  const place = before(`site ${plot}`, way, STAY.site);
  return place && { ...place, room: BESIDE_GATE };
}
/** So far to each side of the gate of a site, nobody has put racks or a wagon, in meters. */
const BESIDE_GATE = [2.2, 2.2] as const;

/** The end of a way, where people stand and look at what it leads to. */
function before(
  key: string,
  path: ArrayLike<number> | undefined,
  staySeconds: number,
): Place | null {
  if (!path || path.length < 4) return null;
  const [x, z, nextX, nextZ] = [path[0]!, path[1]!, path[2]!, path[3]!];
  return { key, path, passage: null, heading: Math.atan2(x - nextX, z - nextZ), staySeconds };
}

/** Somewhere on the square, where people look at each other and at its middle. */
function square(key: string, person: number): Place {
  const luck = new RandomStream('square', person);
  const angle = luck.between(0, 2 * Math.PI);
  const away = luck.between(...SQUARE);
  const [x, z] = [Math.sin(angle) * away, Math.cos(angle) * away];
  return {
    ...{ key, path: [x, z, 0, 0], passage: null, heading: angle + Math.PI },
    ...{ stance: 'meet', staySeconds: STAY.other },
    depth: [away - SQUARE[0], SQUARE[1] - away],
  };
}

/**
 * The path to the field, and from its edge through the gaps between slabs and rows to the front of
 * one stone. `heading` is the direction from the hill to the town, which every slab looks in.
 */
function amongStones(
  path: ArrayLike<number>,
  stones: readonly Placement[],
  goal: Placement,
  heading: number,
): number[] {
  const [first] = stones as [Placement];
  const [sin, cos] = [Math.sin(heading), Math.cos(heading)];
  /** Meters to the right along a row, and ahead from row to row, as `layStones` counts them. */
  const inField = (x: number, z: number): [right: number, ahead: number] => {
    const [dx, dz] = [x - first.x, z - first.z];
    return [dz * sin - dx * cos, dx * sin + dz * cos];
  };
  const inWorld = (right: number, ahead: number): [number, number] => [
    first.x + sin * ahead - cos * right,
    first.z + cos * ahead + sin * right,
  ];
  let [left, right, back, front] = [Infinity, -Infinity, Infinity, -Infinity];
  for (const { x, z } of stones) {
    const [u, v] = inField(x, z);
    left = Math.min(left, u);
    right = Math.max(right, u);
    back = Math.min(back, v);
    front = Math.max(front, v);
  }
  // Coming from the town, the field begins here.
  let enters = path.length - 2;
  for (; enters > 0; enters -= 2) {
    const [u, v] = inField(path[enters]!, path[enters + 1]!);
    const isIn =
      u > left - FIELD_EDGE &&
      u < right + FIELD_EDGE &&
      v > back - FIELD_EDGE &&
      v < front + FIELD_EDGE;
    if (isIn) break;
  }
  const [fromRight, fromAhead] = inField(path[enters]!, path[enters + 1]!);
  const [toRight, toAhead] = inField(goal.x, goal.z);
  const gapBefore = (ahead: number): number => (Math.round(ahead / ROW_METERS) + 0.5) * ROW_METERS;
  const column = Math.round(toRight / SLAB_METERS) * SLAB_METERS;
  const aisle = column + (fromRight > column ? 0.5 : -0.5) * SLAB_METERS;
  const enter = (Math.round(fromAhead / ROW_METERS - 0.5) + 0.5) * ROW_METERS;
  const corners: [number, number][] = [
    [toRight, toAhead + BEFORE_STONE],
    [aisle, gapBefore(toAhead)],
    [aisle, enter],
  ];
  const points = corners.flatMap(([u, v]) => inWorld(u, v));
  for (let i = enters; i < path.length; i += 1) points.push(path[i]!);
  return points;
}

/** A way that nowhere turns back along itself. Its ends stay where they are. */
function withoutSpikes(way: readonly Spot[]): Spot[] {
  const line: Spot[] = [];
  /** Whether somebody would go to `at` only to turn around there. */
  const isSpike = (before: Spot, at: Spot, after: Spot): boolean => {
    const [ax, az, bx, bz] = [
      before[0] - at[0],
      before[1] - at[1],
      after[0] - at[0],
      after[1] - at[1],
    ];
    const [a, b] = [Math.hypot(ax, az), Math.hypot(bx, bz)];
    if (a * b === 0) return true;
    const isBack = -(ax * bx + az * bz) / (a * b) < SPIKE.turn;
    // From the end of the shorter piece to the longer one.
    return isBack && Math.abs(ax * bz - az * bx) / Math.max(a, b) < SPIKE.wide;
  };
  for (const at of way) {
    while (line.length > 1 && isSpike(line.at(-2)!, line.at(-1)!, at)) line.pop();
    line.push(at);
  }
  return line;
}

/** A way without the points of its sharpest corners. */
function cutCorners(way: readonly Spot[]): Spot[] {
  return way.flatMap((at, i): Spot[] => {
    const [before, after] = [way[i - 1], way[i + 1]];
    if (!before || !after) return [at];
    const [a, b] = [before, after].map(([x, z]) => Math.hypot(x - at[0], z - at[1])) as [
      number,
      number,
    ];
    const ahead =
      (at[0] - before[0]) * (after[0] - at[0]) + (at[1] - before[1]) * (after[1] - at[1]);
    if (a * b === 0 || ahead / (a * b) > SHARP.turn) return [at];
    // Each piece of a way may lose half of itself at either end.
    const share = (long: number): number => Math.min(0.5, SHARP.before / long);
    const toward = (to: Spot, by: number): Spot => [
      at[0] + (to[0] - at[0]) * by,
      at[1] + (to[1] - at[1]) * by,
    ];
    return [toward(before, share(a)), toward(after, share(b))];
  });
}

/**
 * The way from one path to another where the net does not reach. Both lead to the square, and where
 * they meet or come close, it goes over from one to the other.
 */
function wayBetween(from: ArrayLike<number>, to: ArrayLike<number>): number[] {
  const count = from.length / 2;
  const ends = to.length / 2;
  let leaves = count - 1;
  let joins = ends - 1;
  for (let i = 0; i < count; i += 1) {
    let nearest = SAME_PATH;
    for (let j = 0; j < ends; j += 1) {
      const away = Math.hypot(from[2 * i]! - to[2 * j]!, from[2 * i + 1]! - to[2 * j + 1]!);
      if (away >= nearest) continue;
      nearest = away;
      joins = j;
    }
    if (nearest === SAME_PATH) continue;
    leaves = i;
    break;
  }
  /** Whether somebody would turn back at the middle one of three corners. */
  const isSpike = (ax: number, az: number, bx: number, bz: number, cx: number, cz: number) =>
    (bx - ax) * (cx - bx) + (bz - az) * (cz - bz) < 0;
  const fromAt = (i: number): [number, number] => [from[2 * i]!, from[2 * i + 1]!];
  const toAt = (j: number): [number, number] => [to[2 * j]!, to[2 * j + 1]!];
  for (let k = 0; k < MOST_CUT && joins > 0; k += 1) {
    if (!isSpike(...fromAt(leaves), ...toAt(joins), ...toAt(joins - 1))) break;
    joins -= 1;
  }
  for (let k = 0; k < MOST_CUT && leaves > 0; k += 1) {
    if (!isSpike(...fromAt(leaves - 1), ...fromAt(leaves), ...toAt(joins))) break;
    leaves -= 1;
  }
  const points: number[] = [];
  for (let i = 0; i <= leaves; i += 1) points.push(from[2 * i]!, from[2 * i + 1]!);
  for (let j = joins; j >= 0; j -= 1) points.push(to[2 * j]!, to[2 * j + 1]!);
  return rounded(points, leaves);
}

/** Cuts the corners around one point of a way, as people do. */
function rounded(points: number[], at: number): number[] {
  let line = points;
  let [low, high] = [Math.max(1, at - 1), at + 3];
  for (let round = 0; round < 2; round += 1) {
    const count = line.length / 2;
    const next: number[] = [];
    for (let i = 0; i < count; i += 1) {
      const [x, z] = [line[2 * i]!, line[2 * i + 1]!];
      if (i < low || i > high || i >= count - 1) {
        next.push(x, z);
        continue;
      }
      const cut = (other: number): void => {
        next.push(x + (line[2 * other]! - x) / 4, z + (line[2 * other + 1]! - z) / 4);
      };
      cut(i - 1);
      cut(i + 1);
    }
    high = 2 * high - low + 1;
    low = Math.max(1, low);
    line = next;
  }
  return line;
}

/** What is left of a path to the square for somebody at x and z on it. */
export function restOf(path: ArrayLike<number>, x: number, z: number): number[] {
  const count = path.length / 2;
  let nearest = 0;
  let least = Infinity;
  for (let i = 0; i < count; i += 1) {
    const away = Math.hypot(path[2 * i]! - x, path[2 * i + 1]! - z);
    if (away >= least) continue;
    least = away;
    nearest = i;
  }
  // Nobody walks back to a corner that lies behind them.
  if (nearest < count - 1) {
    const [ax, az] = [path[2 * nearest]!, path[2 * nearest + 1]!];
    const [bx, bz] = [path[2 * nearest + 2]!, path[2 * nearest + 3]!];
    if ((bx - ax) * (x - ax) + (bz - az) * (z - az) >= 0) nearest += 1;
  }
  const points = [x, z];
  for (let i = nearest; i < count; i += 1) points.push(path[2 * i]!, path[2 * i + 1]!);
  return points;
}

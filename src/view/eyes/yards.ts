/**
 * Where the crates of the stores lie. That they lie in the ground, and where, is a choice of display:
 * the simulation has one store for the whole town.
 *
 * They lie as people stack things: in small yards of paired rows with an aisle between them, turned
 * like the houses beside them, in the open ground of the town. The yards of one kind lie together,
 * and the last ones to be filled, which are the first to be emptied, lie farthest from the heap.
 *
 * Every yard draws its own chance, so one that grows moves no other, and a colony that is laid out
 * once more, with another future or a year later, keeps the yards that nothing has been built on.
 */

import { RandomStream } from '../../core/random.ts';
import { RAFT_HALF } from '../honeycomb.ts';
import { objectModel } from '../objects/catalog.ts';
import type { Placement, SettlementPlan } from '../settlement.ts';
import { cratesFor, STORES, type Kilograms, type Store } from './stores.ts';

/** A place for one load, or what is left of it where one has lain. */
export interface CratePlace {
  x: number;
  /** Height of its middle. */
  y: number;
  z: number;
  heading: number;
  /** Meters from the open ground, or the deck, down to its lid. */
  depth: number;
  /** A number from 0 to 1 that is its own. */
  tone: number;
}

/** Where a yard lies. */
export interface Spot {
  x: number;
  z: number;
  heading: number;
  /** Height of the surface that people walk on. */
  top: number;
  /** From there to the lids of the upper crates, in meters. */
  cover: number;
  /** Rows of crates in it. */
  rows: number;
}
export type Spots = Record<Store, Spot[]>;

/** A rope of the nets in which a town in the air keeps its stores, from its upper to its lower end. */
export interface Rope {
  x: number;
  y: number;
  z: number;
  length: number;
  /** It hangs there as soon as this crate does. */
  store: Store;
  crate: number;
}

export interface Yards extends Record<Store, CratePlace[]> {
  /** The yards in the ground. Empty where there is none. */
  spots: Spots;
  ropes: Rope[];
}

/**
 * Size of a load in meters: across, up, and along. Dried food and spare parts are bulky: packed for
 * a long time, a tonne of either takes about 2.5 cubic meters (from memory, as ships reckon with 2
 * to 3). A tonne of water takes one, in a round tank with a foot.
 */
export const CRATE: Record<Store, readonly [number, number, number]> = {
  food: [1.85, 1.1, 1.3],
  parts: [1.85, 1.1, 1.3],
  water: [1.3, 1.14, 1.3],
};
const STEP = { across: 2.15, along: 1.62, up: 1.14, aisle: 1.5 };
/** Radius of the ground that a yard takes, in meters. */
const YARD = 6.2;
/** Height of one load of crates below a deck, in meters. */
const LOAD = 2.7;
/** Ground between two yards beyond that, in meters. */
const APART = 2;
/** From the ground to the lids of the upper crates, in meters. */
const COVER = 1.1;

const nothing = (): Yards => ({
  food: [],
  parts: [],
  water: [],
  spots: { food: [], parts: [], water: [] },
  ropes: [],
});

/** Directions along a heading and to the right of whoever looks that way, on the ground. */
function axes(heading: number) {
  const [s, c] = [Math.sin(heading), Math.cos(heading)];
  return (right: number, ahead: number) => ({ x: ahead * s - right * c, z: ahead * c + right * s });
}

/**
 * Adds one yard, the crates that go last first, until there is a place for each of `room`. Nobody
 * stacks things in perfect rows. Chance is asked for every place, whether it is needed or not.
 */
function stack(spot: Spot, random: RandomStream, into: CratePlace[], room: number): void {
  const pairs = 2;
  const { rows } = spot;
  const across = Array.from({ length: pairs * 2 }, (_, i) => {
    const wide = pairs * 2 * STEP.across + (pairs - 1) * STEP.aisle;
    return (i + 0.5) * STEP.across + Math.floor(i / 2) * STEP.aisle - wide / 2;
  });
  const slips = across.map(() => random.between(-0.35, 0.35));
  const upper = across.map(() => Math.floor(random.between(0, rows - 1)));
  const at = axes(spot.heading);
  const put = (column: number, row: number, layer: number): void => {
    const { x, z } = at(
      across[column]! + random.between(-0.09, 0.09),
      (row - (rows - 1) / 2) * STEP.along + slips[column]! + random.between(-0.08, 0.08),
    );
    const depth = spot.cover + (1 - layer) * STEP.up;
    const place = {
      x: spot.x + x,
      y: spot.top - depth - CRATE.food[1] / 2,
      z: spot.z + z,
      heading: spot.heading + random.between(-0.07, 0.07),
      depth,
      tone: random.uniform(),
    };
    if (into.length < room) into.push(place);
  };
  const below = across.map(() => new Set<number>());
  for (let row = 0; row <= rows; row += 1)
    for (let column = 0; column < across.length; column += 1) {
      if (row < rows && !random.chance(0.05)) {
        below[column]!.add(row);
        put(column, row, 0);
      }
      // One goes on top once those around it stand.
      if (row > 0 && row - 1 < upper[column]! && below[column]!.has(row - 1) && random.chance(0.8))
        put(column, row - 1, 1);
    }
}

interface Circle {
  x: number;
  z: number;
  r: number;
  /** Height up to which it hides what lies behind it, in meters. */
  high?: number;
}

/** What a yard keeps clear of. */
function obstacles(placements: readonly Placement[]): Circle[] {
  return placements.flatMap(({ kind, variant, x, z, heading, scale }) => {
    if (kind === 'boulder' || kind === 'rover') return [];
    if (kind === 'spoil-heap')
      return [-50, -20, 10, 40].map((along) => ({
        x: x + Math.sin(heading) * along * scale,
        z: z + Math.cos(heading) * along * scale,
        r: 34 * scale,
      }));
    if (kind === 'stone') return [{ x, z, r: 1 }];
    const { width, depth, height } = objectModel(kind, variant);
    return [{ x, z, r: Math.hypot(width, depth) * 0.36 * scale, high: height * scale }];
  });
}

/** Whether something stands between a place on the ground and an eye above another place. */
function isHidden(from: Circle, x: number, z: number, circles: readonly Circle[]): boolean {
  const far = Math.hypot(x - from.x, z - from.z);
  const [u, v] = [(x - from.x) / far, (z - from.z) / far];
  return circles.some((one) => {
    if (!one.high) return false;
    const along = (one.x - from.x) * u + (one.z - from.z) * v;
    if (along < 20 || along > far || one.high < from.high! * (1 - along / far)) return false;
    return Math.abs((one.x - from.x) * v - (one.z - from.z) * u) < one.r + 0.4 * YARD;
  });
}

/** Circles in a grid, so that whoever asks for room looks only at those close by. */
class Crowd {
  private readonly cells = new Map<number, Circle[]>();

  constructor(circles: readonly Circle[]) {
    for (const circle of circles) this.add(circle);
  }

  add(circle: Circle): void {
    const reach = circle.r + YARD + OPEN;
    const [from, to] = [-reach, reach].map((off) => [
      Math.floor((circle.x + off) / CELL),
      Math.floor((circle.z + off) / CELL),
    ]) as [[number, number], [number, number]];
    for (let u = from[0]; u <= to[0]; u += 1)
      for (let v = from[1]; v <= to[1]; v += 1) {
        const key = cellOf(u, v);
        const cell = this.cells.get(key);
        if (cell) cell.push(circle);
        else this.cells.set(key, [circle]);
      }
  }

  /** Meters between a yard at a place and what is next to it. More than `OPEN` counts as that. */
  roomAt(x: number, z: number): number {
    let room = OPEN;
    for (const one of this.cells.get(cellOf(Math.floor(x / CELL), Math.floor(z / CELL))) ?? [])
      room = Math.min(room, Math.hypot(one.x - x, one.z - z) - one.r - YARD);
    return room;
  }
}
const CELL = 24;
const cellOf = (u: number, v: number): number => (u + 4096) * 8192 + v + 4096;
/** Free ground around a yard that is enough, so that no roof covers it for a slanted look. */
const OPEN = 9;
/** A yard that lies there already gives way only if something comes so much closer, in meters. */
const SQUEEZED = 1.5;
/** A yard goes so much farther to get that, or to be seen from the heap, in meters. */
const WORTH = 70;
const SEEN = 60;
/** Only so far from where the yards begin is it worth a look whether one can be seen, in meters. */
const LOOKED = 130;

/** Meters to the right of the line from the heap to the town where the yards of a kind begin. */
const SIDE: Record<Store, number> = { food: -34, parts: 0, water: 34 };
/**
 * Where they begin on the way from the heap to the middle of the town. Closer to the heap, its own
 * edge hides the ground from whoever stands on it, below this angle in radians.
 */
const FIRST = 0.62;
const EDGE = 0.2;
const REACH = { side: 330, back: 60, far: 520, step: 3 };

function* onGround(
  { placements, lookout, front }: SettlementPlan,
  most: Kilograms,
  heightAt: (x: number, z: number) => number,
  key: string,
  kept?: Spots,
): Generator<void, Yards> {
  const random = new RandomStream(key, 'yards');
  const yards = nothing();
  const heading = lookout?.heading ?? front;
  const at = axes(heading);
  const from = lookout ?? { x: -Math.sin(heading) * 90, z: -Math.cos(heading) * 90 };
  const [middle, eye] = lookout
    ? [Math.hypot(lookout.middle.x - from.x, lookout.middle.z - from.z), 20]
    : [90, 0];
  const first = Math.max(FIRST * middle, eye / Math.tan(EDGE) + 15);
  const houses = placements.filter(({ kind }) => kind === 'house');
  const standing = obstacles(placements);
  const crowd = new Crowd(standing);
  const heap = { ...from, r: 0, high: eye };
  const isWanted = (store: Store): boolean => yards[store].length < cratesFor(most[store]);
  const take = (store: Store, spot: Spot): void => {
    const own = yards.spots[store];
    stack(spot, new RandomStream(key, store, own.length), yards[store], cratesFor(most[store]));
    own.push(spot);
    crowd.add({ x: spot.x, z: spot.z, r: YARD + APART });
  };
  // A yard whose place is built over in this future finds another one, and the others stay.
  const old = STORES.map((store) =>
    (kept?.[store] ?? []).map((spot) => (crowd.roomAt(spot.x, spot.z) >= -SQUEEZED ? spot : null)),
  );
  for (const spot of old.flat()) if (spot) crowd.add({ x: spot.x, z: spot.z, r: YARD + APART });

  const free: { x: number; z: number; far: number; store: Store }[] = [];
  for (let ahead = first - REACH.back; ahead < first + REACH.far; ahead += REACH.step) {
    yield;
    for (let right = -REACH.side; right <= REACH.side; right += REACH.step) {
      const [atRight, atAhead] = [right + random.between(-1, 1), ahead + random.between(-1, 1)];
      const [store, far] = STORES.map(
        (one) =>
          [
            one,
            Math.hypot(atRight - SIDE[one], (atAhead - first) * (atAhead > first ? 1 : 1.8)),
          ] as const,
      ).reduce((best, one) => (one[1] < best[1] ? one : best));
      const off = at(atRight, atAhead);
      const [x, z] = [from.x + off.x, from.z + off.z];
      const room = crowd.roomAt(x, z);
      if (room < 0) continue;
      const isBehind = eye > 0 && far < LOOKED && isHidden(heap, x, z, standing);
      free.push({
        x,
        z,
        store,
        far: far + WORTH * (1 - room / OPEN) + (isBehind || far >= LOOKED ? SEEN : 0),
      });
    }
  }
  free.sort((a, b) => a.far - b.far);
  for (const [kind, store] of STORES.entries()) {
    yield;
    const others = free.filter((one) => one.store === store);
    let next = 0;
    for (let n = 0; isWanted(store); n += 1) {
      const before = old[kind]![n];
      if (before) {
        take(store, before);
        continue;
      }
      while (next < others.length && crowd.roomAt(others[next]!.x, others[next]!.z) < 0) next += 1;
      const place = others[next];
      if (!place) break;
      const own = new RandomStream(key, store, n, 'spot');
      const { x, z } = place;
      take(store, {
        x,
        z,
        heading: alongHouses(x, z, heading, houses) + own.between(-0.06, 0.06),
        top: heightAt(x, z),
        cover: COVER + own.between(0, 1.2),
        rows: own.chance(0.4) ? 5 : 6,
      });
    }
  }
  return yards;
}

/** Turned like the next house. Of the four ways to do that, the near end faces the heap. */
function alongHouses(x: number, z: number, heading: number, houses: readonly Placement[]): number {
  let turn = heading;
  let near = 42;
  for (const house of houses) {
    const away = Math.hypot(house.x - x, house.z - z);
    if (away >= near) continue;
    near = away;
    turn = house.heading;
  }
  return turn + Math.round((heading - turn) / (Math.PI / 2)) * (Math.PI / 2);
}

interface Deck {
  x: number;
  y: number;
  z: number;
  heading: number;
  /** First day on which it is there. */
  from: number;
}

/** Meters between two yards below one raft, and the ring in which they lie. */
const RAFT = { apart: 9.4, reach: 15, step: 2.5 };

/**
 * Where the three yards of a raft lie, from its middle: below the open deck, so that the homes on it
 * hide them for as few looks as possible.
 */
function openDeck(
  { x, z, heading }: Deck,
  standing: readonly Circle[],
): { x: number; z: number }[] {
  const near = standing.filter((one) => Math.hypot(one.x - x, one.z - z) < RAFT_HALF * 1.2);
  const at = axes(heading);
  const spots: { x: number; z: number; room: number }[] = [];
  for (let right = -RAFT.reach; right <= RAFT.reach; right += RAFT.step)
    for (let ahead = -RAFT.reach; ahead <= RAFT.reach; ahead += RAFT.step) {
      if (Math.hypot(right, ahead) > RAFT.reach) continue;
      const off = at(right, ahead);
      const room = Math.min(
        12,
        ...near.map((one) => Math.hypot(one.x - x - off.x, one.z - z - off.z) - one.r),
      );
      spots.push({ ...off, room });
    }
  spots.sort((a, b) => b.room - a.room);
  const chosen: { x: number; z: number }[] = [];
  for (const apart of [RAFT.apart, RAFT.apart * 0.8, 0])
    for (const spot of spots)
      if (
        chosen.length < STORES.length &&
        chosen.every((one) => Math.hypot(one.x - spot.x, one.z - spot.z) > apart)
      )
        chosen.push(spot);
  return chosen;
}

/**
 * Below the rafts, all three kinds lie under every deck. The rafts of the
 * first day carry two loads, one below the other, because much of what a ship brings lies there
 * before the town has grown.
 */
function belowRafts(
  rafts: readonly Deck[],
  standing: readonly Circle[],
  most: Kilograms,
  key: string,
): Yards {
  const yards = nothing();
  const open = rafts.map((raft) => ({ ...raft, offsets: openDeck(raft, standing) }));
  loadsOf(open, [0, 1], 6).forEach(({ x, y, z, heading, below, offsets }, n) => {
    STORES.forEach((store, kind) => {
      const random = new RandomStream(key, store, n);
      const off = offsets[kind]!;
      const spot: Spot = {
        x: x + off.x,
        z: z + off.z,
        heading: heading + random.between(-0.05, 0.05),
        top: y,
        cover: 2.3 + below * LOAD + random.between(0, 0.4),
        rows: 4,
      };
      stack(spot, random, yards[store], cratesFor(most[store]));
    });
  });
  return yards;
}

/** Decks of the first day with all their loads, then the others, and more below them if need be. */
function loadsOf<T extends Deck>(
  decks: readonly T[],
  usual: readonly number[],
  most: number,
): (T & { below: number })[] {
  const landed = decks[0]?.from ?? 0;
  const first = decks.filter(({ from }) => from <= landed + 1);
  const later = decks.slice(first.length);
  const more = Array.from({ length: most }, (_, i) => i).slice(usual.length);
  return [
    ...[first, later].flatMap((some) =>
      usual.flatMap((below) => some.map((deck) => ({ ...deck, below }))),
    ),
    ...more.flatMap((below) => decks.map((deck) => ({ ...deck, below }))),
  ];
}

/** Nets below a deck in the air: crates in each layer, layers in one net, and its size in meters. */
const NET = { layers: 6, up: 1.32, from: 5.5, side: 9.5, out: 11.6 };

/**
 * A town in the air hangs its stores into nothing, in tall nets that fill from above. They hang from
 * the edge of a deck that looks toward the watch, so the deck hides them neither there nor from above.
 */
function inNets(
  decks: readonly Deck[],
  most: Kilograms,
  key: string,
  watch: { x: number; z: number },
): Yards {
  const yards = nothing();
  loadsOf(decks, [0], 5).forEach(({ x, y, z, heading, below }, n) => {
    STORES.forEach((store, kind) => {
      const room = cratesFor(most[store]);
      const crate = yards[store].length;
      if (crate >= room) return;
      const random = new RandomStream(key, store, n);
      const at = axes(heading);
      const right = (kind - 1) * NET.side + random.between(-1, 1);
      const away = (watch.x - x) * Math.sin(heading) + (watch.z - z) * Math.cos(heading);
      const ahead = (away < 0 ? -1 : 1) * NET.out + random.between(-0.5, 0.5);
      const turn = heading + random.between(-0.12, 0.12);
      const top = NET.from + random.between(0, 1.5) + below * (NET.layers * NET.up + 2.5);
      const local = axes(turn);
      const spot = at(right, ahead);
      const wide = [STEP.across * 0.96, STEP.along * 0.9] as const;
      for (let i = 0; i < NET.layers * 4; i += 1) {
        const off = local(((i % 2) - 0.5) * wide[0], ((Math.floor(i / 2) % 2) - 0.5) * wide[1]);
        const down = top + Math.floor(i / 4) * NET.up;
        const place = {
          x: x + spot.x + off.x + random.between(-0.05, 0.05),
          y: y - down - CRATE.food[1] / 2,
          z: z + spot.z + off.z + random.between(-0.05, 0.05),
          heading: turn + random.between(-0.05, 0.05),
          // In the open air, nothing sinks into the dark.
          depth: 1,
          tone: random.uniform(),
        };
        if (yards[store].length < room) yards[store].push(place);
      }
      for (const [u, v] of [
        [-1, -1],
        [1, -1],
        [1, 1],
        [-1, 1],
      ] as const) {
        const off = local(u * wide[0] * 1.02, v * wide[1] * 1.02);
        const length = top + NET.layers * NET.up;
        yards.ropes.push({ x: x + spot.x + off.x, y, z: z + spot.z + off.z, length, store, crate });
      }
    });
  });
  return yards;
}

/**
 * Lays out a place for every crate that a town ever has. `most` is that much of each. `kept` are the
 * yards of the same colony as it was laid out before.
 */
export function* layingYards(
  plan: SettlementPlan,
  most: Kilograms,
  heightAt: (x: number, z: number) => number,
  key: string,
  kept?: Spots,
): Generator<void, Yards> {
  if (plan.fleet) {
    const rafts = plan.fleet.rafts
      .filter(({ until }) => until === Infinity)
      .sort((a, b) => a.from - b.from || a.id - b.id)
      .map(({ x, z, from }) => ({ x, y: heightAt(x, z), z, heading: plan.front, from }));
    const onDecks = plan.placements.filter(({ kind }) => kind !== 'raft' && kind !== 'raft-link');
    return belowRafts(rafts, obstacles(onDecks), most, key);
  }
  if (plan.aloft || plan.placements.some(({ kind }) => kind === 'platform')) {
    const decks = plan.placements
      .filter(({ kind, until }) => kind === 'platform' && until === undefined)
      .slice(0, plan.aloft ? -1 : undefined)
      .map(({ x, y, z, heading, from = 0 }) => ({ x, y, z, heading, from: Math.max(from, 0) }))
      .sort((a, b) => a.from - b.from);
    return inNets(decks, most, key, plan.watch?.deck ?? { x: 0, z: 0 });
  }
  return yield* onGround(plan, most, heightAt, key, kept);
}

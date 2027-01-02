/**
 * How much room there is around a building site.
 *
 * A scaffold may only take ground on which nothing ever stands and nobody ever walks. On a raft or a
 * platform it ends before the edge.
 */

import { DECK } from './aloft.ts';
import { outOf } from './deck-layout.ts';
import { passageOf, straightBehind } from './doors.ts';
import { RAFT_HALF } from './honeycomb.ts';
import { bulkOf } from './objects/bulk.ts';
import { objectModel, type ObjectKind } from './objects/catalog.ts';
import { FARTHEST, GATE_HALF, wallsAround, type Block, type Lot } from './objects/frame.ts';
import type { Placement, SettlementPlan } from './settlement.ts';
import { isCovered } from './unfolding.ts';
import { waysOf } from './ways.ts';
import { atOnce } from './work.ts';
import { isTrack, pairOf, spotsOf } from './yards.ts';

/**
 * Half of the ground that people on foot need, and that rovers need on both lanes, in meters. A
 * rover is 3.2 meters wide and keeps 1.6 meters beside the middle.
 */
const FEET = GATE_HALF - 0.02;
const ROVERS = 3.4;
/** Half the width of a way that is a track. */
const TRACK = 1;
/** Free ground to keep in front of other things, and before the edge of a deck, in meters. */
const APART = 0.12;
const BEFORE_EDGE = 0.4;
const STEP = 0.2;
const CELL = 0.2;
/** What carries a town, what does not stay where it is, and ropes, which nobody has measured. */
const NOT_BESIDE = new Set<ObjectKind>([
  ...(['raft', 'platform', 'lifting-envelope', 'landing-ship', 'walker', 'rover'] as const),
  ...(['mooring', 'plumb-line', 'hanging'] as const),
]);

interface Lane {
  from: readonly [number, number];
  to: readonly [number, number];
  half: number;
}

/** It is asked for each cell of a map, and so is `beside`. Lists for pairs would be most garbage of a town. */
const farFrom = ({ from, to }: Lane, x: number, z: number): number => {
  const bx = to[0] - from[0];
  const bz = to[1] - from[1];
  const dx = x - from[0];
  const dz = z - from[1];
  const t = Math.min(1, Math.max(0, (dx * bx + dz * bz) / Math.max(1e-9, bx * bx + bz * bz)));
  return Math.hypot(bx * t - dx, bz * t - dz);
};

/** A map of the ground around a site: which of it is taken. Places are in the space of the site. */
class Taken {
  /** From the middle of the site to the edge of the map, in meters. */
  private readonly reach: number;
  private readonly size: number;
  private readonly cells: Uint8Array;

  constructor(reach: number) {
    this.reach = reach;
    this.size = Math.ceil((2 * reach) / CELL);
    this.cells = new Uint8Array(this.size ** 2);
  }

  has(x: number, z: number): boolean {
    const [i, k] = [Math.floor((x + this.reach) / CELL), Math.floor((z + this.reach) / CELL)];
    if (i < 0 || k < 0 || i >= this.size || k >= this.size) return false;
    return this.cells[k * this.size + i]! > 0;
  }

  /** Takes every place in a square around `x`, `z` for which a test holds. */
  take(x: number, z: number, half: number, isTaken: (x: number, z: number) => boolean): void {
    const from = (value: number): number =>
      Math.max(0, Math.floor((value - half + this.reach) / CELL));
    const to = (value: number): number =>
      Math.min(this.size - 1, Math.floor((value + half + this.reach) / CELL));
    for (let k = from(z); k <= to(z); k += 1)
      for (let i = from(x); i <= to(x); i += 1) {
        const at = k * this.size + i;
        if (this.cells[at]) continue;
        if (isTaken((i + 0.5) * CELL - this.reach, (k + 0.5) * CELL - this.reach))
          this.cells[at] = 1;
      }
  }
}

/** So many ways or things are noted between two chances for a picture. */
const LAID_AT_ONCE = 64;
/** Side of the squares by which lanes are found, in meters. */
const SQUARE = 16;

/** Numbers of each lane in `Lanes`: x and z of both ends, and half of its width. */
const PER_LANE = 5;

/**
 * The lanes of a town by the squares that their middles lie in, so that a site asks few of them. A
 * large town has 100,000. As plain numbers, they take a fifth of the 23 MB that they took as things.
 */
class Lanes {
  private readonly numbers: number[] = [];
  /** For each square, the places in `numbers` at which its lanes begin. */
  private readonly squares = new Map<number, number[]>();
  private longest = 0;

  add(from: Lane['from'], to: Lane['to'], half: number): void {
    const x = (from[0] + to[0]) / 2;
    const z = (from[1] + to[1]) / 2;
    const reach = Math.hypot(to[0] - from[0], to[1] - from[1]) / 2 + half;
    this.longest = Math.max(this.longest, reach);
    const square = pairOf(Math.floor(x / SQUARE), Math.floor(z / SQUARE));
    const there = this.squares.get(square);
    if (there) there.push(this.numbers.length);
    else this.squares.set(square, [this.numbers.length]);
    this.numbers.push(from[0], from[1], to[0], to[1], half);
  }

  /** Those that come closer to a place than some meters. */
  *near(x: number, z: number, away: number): Generator<Lane> {
    const { numbers } = this;
    const most = away + this.longest;
    for (let i = Math.floor((x - most) / SQUARE); i <= Math.floor((x + most) / SQUARE); i += 1)
      for (let k = Math.floor((z - most) / SQUARE); k <= Math.floor((z + most) / SQUARE); k += 1)
        for (const at of this.squares.get(pairOf(i, k)) ?? []) {
          const [ax, az, bx, bz, half] = numbers.slice(at, at + PER_LANE) as Numbers;
          const reach = Math.hypot(bx - ax, bz - az) / 2 + half;
          if (Math.hypot((ax + bx) / 2 - x, (az + bz) / 2 - z) >= away + reach) continue;
          yield { from: [ax, az], to: [bx, bz], half };
        }
  }
}
type Numbers = [ax: number, az: number, bx: number, bz: number, half: number];

/** Everything that ever stands on one place: a house, the next one there, and what people add. */
interface Plot {
  x: number;
  z: number;
  sin: number;
  cos: number;
  /** Its walls to the right and ahead. */
  low: [number, number];
  high: [number, number];
}

/** How far a place is from the walls of a plot, in meters. */
function beside({ x, z, sin, cos, low, high }: Plot, atX: number, atZ: number): number {
  const dx = atX - x;
  const dz = atZ - z;
  const right = cos * dx - sin * dz;
  const ahead = sin * dx + cos * dz;
  return Math.hypot(
    Math.max(low[0] - right, 0, right - high[0]),
    Math.max(low[1] - ahead, 0, ahead - high[1]),
  );
}

export class SiteRoom {
  private readonly plan: SettlementPlan;
  private readonly height: (x: number, z: number) => number;
  private lanes: Lanes | null = null;
  /** By row, the plot that it belongs to. */
  private readonly plots = new Map<number, Plot>();

  constructor(plan: SettlementPlan, height: (x: number, z: number) => number) {
    this.plan = plan;
    this.height = height;
    const known = new Map<string, Plot>();
    plan.placements.forEach((p, row) => {
      if (!isCovered(p.kind)) return;
      const { x, z, heading } = p;
      const place = `${x} ${z}`;
      let plot = known.get(place);
      if (!plot) {
        const bare = { low: [0, 0], high: [0, 0] } satisfies Partial<Plot>;
        plot = { x, z, sin: Math.sin(heading), cos: Math.cos(heading), ...bare } as Plot;
        known.set(place, plot);
      }
      this.plots.set(row, plot);
      const [left, back, right, front] = wallsAround(objectModel(p.kind, p.variant));
      for (const [axis, low, high] of [
        [0, left, right],
        [1, back, front],
      ] as const) {
        plot.low[axis] = Math.min(plot.low[axis], low * p.scale);
        plot.high[axis] = Math.max(plot.high[axis], high * p.scale);
      }
    });
  }

  /** Notes the ways of a town, and the last steps from there to each door, with room for pictures. */
  *prepare(): Generator<void, Lanes> {
    if (this.lanes) return this.lanes;
    const { placements, paths } = this.plan;
    const lanes = new Lanes();
    // Rovers drive on the path itself. Where ways join, what feet wear into the ground leaves it.
    for (const { points } of paths.filter(isTrack)) {
      const spots = spotsOf(points);
      spots.forEach((to, i) => {
        lanes.add(spots[i - 1] ?? to, to, ROVERS);
      });
      yield;
    }
    const ways = paths.length > 0 ? waysOf(placements, paths) : [];
    for (const [i, { points, half }] of ways.entries()) {
      for (let k = 1; k < points.length; k += 1)
        lanes.add(points[k - 1]!, points[k]!, half >= TRACK ? ROVERS : FEET);
      if (i % LAID_AT_ONCE === 0) yield;
    }
    for (const [row, p] of placements.entries()) {
      const passage = NOT_BESIDE.has(p.kind) ? null : passageOf(p, row, () => 0);
      if (passage) {
        const [out, sill] = passage.points.map(([x, , z]) => [x, z] as const);
        lanes.add(out!, sill!, FEET);
      }
      if (row % LAID_AT_ONCE === 0) yield;
    }
    this.lanes = lanes;
    return lanes;
  }

  /**
   * Everything that a scaffold around some rows has to know. All of them stand on the same spot, and
   * people go on living in the house that something is added to. `next` are those that stand beside
   * them behind the same cloth, turned the same way.
   */
  around(rows: readonly number[], next: readonly number[] = []): Lot {
    const { placements, fleet } = this.plan;
    const at = placements[rows[0]!]!;
    const [sin, cos] = [Math.sin(at.heading), Math.cos(at.heading)];
    const homes = [...new Set(rows.flatMap((row) => placements[row]!.on ?? []))];
    // What people had added to a house lies there when they begin to put another one up.
    const added = placements.flatMap(({ on }, row) =>
      on !== undefined && rows.slice(0, -1).includes(on) ? [row] : [],
    );
    const own = new Set([...rows, ...homes, ...added, ...next]);
    const reachOf = ({ kind, variant, scale }: Placement): number => {
      const { width, depth } = objectModel(kind, variant);
      return (Math.hypot(width, depth) / 2) * scale;
    };
    /** Nothing farther away than this from the middle of the site matters for it. */
    const reach =
      Math.max(
        ...[...own].map((row) => {
          const p = placements[row]!;
          return reachOf(p) + Math.hypot(p.x - at.x, p.z - at.z);
        }),
      ) +
      FARTHEST +
      1;
    const isClose = (x: number, z: number, away: number): boolean =>
      Math.hypot(x - at.x, z - at.z) < away;
    /** A place in the space of the site. */
    const inSite = (x: number, z: number): [number, number] => {
      const [dx, dz] = [x - at.x, z - at.z];
      return [cos * dx - sin * dz, sin * dx + cos * dz];
    };
    const inWorld = (right: number, ahead: number): [number, number] => [
      at.x + cos * right + sin * ahead,
      at.z - sin * right + cos * ahead,
    ];
    const taken = new Taken(reach);
    /** The same without ways, which lead around the ground of every building anyway. */
    const things = new Taken(reach);
    placements.forEach((p, row) => {
      if (own.has(row) || NOT_BESIDE.has(p.kind) || isClose(p.x, p.z, 0.5)) return;
      if (!isClose(p.x, p.z, reach + reachOf(p))) return;
      const bulk = bulkOf(objectModel(p.kind, p.variant));
      const turn = p.heading - at.heading;
      const [s, c] = [Math.sin(turn), Math.cos(turn)];
      const [atRight, atAhead] = inSite(p.x, p.z);
      const half = p.scale / 2 + APART;
      bulk.heights.forEach((height, i) => {
        if (height < 0.1) return;
        const right = (bulk.x + (i % bulk.columns) + 0.5) * p.scale;
        const ahead = (bulk.z + Math.floor(i / bulk.columns) + 0.5) * p.scale;
        const [x, z] = [atRight + c * right + s * ahead, atAhead - s * right + c * ahead];
        const isIn = (toX: number, toZ: number): boolean => {
          const dx = toX - x;
          const dz = toZ - z;
          return Math.abs(c * dx - s * dz) < half && Math.abs(s * dx + c * dz) < half;
        };
        for (const map of [taken, things]) map.take(x, z, half * Math.SQRT2, isIn);
      });
    });
    // People may build on two plots at a time. Then each of them has only its half of the room.
    const plot = this.plots.get(rows[0]!)!;
    const ours = new Set([...own].map((row) => this.plots.get(row)));
    for (const other of new Set(this.plots.values())) {
      if (ours.has(other)) continue;
      const half = Math.hypot(
        ...([0, 1] as const).map((i) => Math.max(-other.low[i], other.high[i])),
      );
      // Two scaffolds with more ground than that between them never meet.
      if (beside(plot, other.x, other.z) > half + 2 * FARTHEST) continue;
      const isTheirs = (right: number, ahead: number): boolean => {
        const [x, z] = inWorld(right, ahead);
        const away = beside(plot, x, z);
        return away <= FARTHEST + CELL && beside(other, x, z) < away + CELL / 2;
      };
      taken.take(...inSite(other.x, other.z), half + FARTHEST, isTheirs);
    }
    for (const lane of atOnce(this.prepare()).near(at.x, at.z, reach)) {
      const near = { ...lane, from: inSite(...lane.from), to: inSite(...lane.to) };
      const [[ax, az], [bx, bz]] = [near.from, near.to];
      const half = Math.max(Math.abs(ax - bx), Math.abs(az - bz)) / 2 + lane.half;
      taken.take((ax + bx) / 2, (az + bz) / 2, half, (x, z) => farFrom(near, x, z) < lane.half);
    }
    const isOnDeck = this.deckUnder(at);
    const blocks = [...own].map((row): Block => {
      const { kind, variant, scale, x, z } = placements[row]!;
      const model = objectModel(kind, variant);
      return {
        ...(next.includes(row) && { at: inSite(x, z) }),
        ...{ bulk: bulkOf(model), scale },
        half: [model.width / 2, model.depth / 2],
        isWreck: added.includes(row),
      };
    });
    const isAfloat = Boolean(fleet) || this.isAloft;
    const passages = homes.flatMap((row) => passageOf(placements[row]!, row, () => 0) ?? []);
    /** The ground is even enough that one height tells for a square meter. */
    const levels = new Map<string, number>();
    const levelAt = (right: number, ahead: number): number => {
      const key = `${Math.round(right)} ${Math.round(ahead)}`;
      let level = levels.get(key);
      if (level === undefined)
        levels.set(key, (level = this.height(...inWorld(right, ahead)) - at.y));
      return level;
    };
    return {
      blocks,
      doors: passages.map((passage) => {
        const [right, ahead] = inSite(...straightBehind(passage));
        return { x: right, z: ahead, heading: passage.heading - at.heading };
      }),
      freeFrom: (right, ahead, [outRight, outAhead]) => {
        let free = 0;
        for (let step = STEP; step <= FARTHEST + 1e-6; step += STEP) {
          const [x, z] = [right + step * outRight, ahead + step * outAhead];
          if (taken.has(x, z) || !isOnDeck(...inWorld(x, z))) break;
          free = step;
        }
        return free;
      },
      isTaken: (right, ahead) => things.has(right, ahead),
      levelTo: isAfloat ? () => 0 : levelAt,
      isOnDeck: isAfloat,
    };
  }

  private get isAloft(): boolean {
    return this.plan.placements.some(({ kind }) => kind === 'platform');
  }

  /** Whether a place lies on the same raft or platform as a building. On land, it always does. */
  private deckUnder({ x, z }: Placement): (x: number, z: number) => boolean {
    const { placements, fleet, front } = this.plan;
    const decks = placements.filter(({ kind }) => kind === (fleet ? 'raft' : 'platform'));
    if (decks.length === 0) return () => true;
    const away = (p: Placement): number => Math.hypot(p.x - x, p.z - z);
    const deck = decks.reduce((best, p) => (away(p) < away(best) ? p : best));
    const heading = fleet ? front : deck.heading;
    const [sin, cos] = [Math.sin(heading), Math.cos(heading)];
    return (atX, atZ) => {
      const [dx, dz] = [atX - deck.x, atZ - deck.z];
      const [right, ahead] = [cos * dx - sin * dz, sin * dx + cos * dz];
      return fleet
        ? outOf(right, ahead) < RAFT_HALF - BEFORE_EDGE
        : Math.abs(right) < DECK.length / 2 - BEFORE_EDGE &&
            Math.abs(ahead) < DECK.depth / 2 - BEFORE_EDGE;
    };
  }
}

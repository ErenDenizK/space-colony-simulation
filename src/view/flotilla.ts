/** The rafts of one town at one moment, for the picture: how each one rides, and what it holds back. */

import { Vector3 } from 'three';
import { cellAt, placeOf } from '../core/colony/honeycomb.ts';
import { smoothstep } from '../core/math.ts';
import { airFrom, anchorAt, isAfloat, SINKING_DAYS, type Fleet } from './afloat.ts';
import { Moorings, type Berth } from './berth.ts';
import { type Barrier, barriersOf } from './deck-life.ts';
import { DECK_HEIGHT } from './objects/rafts.ts';
import { openSides, RimSpray } from './rim-spray.ts';
import {
  BUOY_HALF,
  indexOf,
  liftAround,
  nearestCell,
  ride,
  RIDE_CELLS,
  riddenAt,
  ridersOn,
  rowsBefore,
  type Rider,
} from './riding.ts';
import type { SeaState } from './sea.ts';
import { Shelter } from './shelter.ts';
import type { EyePose } from './stage.ts';
import type { WorldData } from './world.ts';

/** Heights between which the eye of the film goes over from the air to a raft, in meters. */
const BOARDS = { from: 90, to: 14 };
/** Heights of the picture between which a free eye does, in meters. */
const HELD = { from: 60, to: 15 };

/** The sea anchor stands in deep water, which is still, so it makes only this share of the motion. */
const ANCHOR_FOLLOWS = 0.16;

/** Half the length of a floating bar across the waves, in meters. */
const BARRIER_HALF = 8;

export class Flotilla {
  /** For the shaders: see `uRide` and `uAfloat` in `shaders/riding.ts`. */
  readonly planes = new Float32Array(RIDE_CELLS * 4);
  readonly turn: [number, number, number];
  /** For `uDecks` in `shaders/air.ts`. */
  readonly decks: [number, number];
  /** One bit for each cell in which a raft lies. */
  readonly cells = new Uint32Array(4);
  /** For `uSinking`: where a raft goes down, and how much air rises from it. */
  readonly sinking: [number, number, number] = [0, 0, 0];
  readonly shelter: Shelter;
  readonly spray = new RimSpray();
  /** Where the ship lies on the day that is shown. */
  berth: Berth | null = null;
  private readonly fleet: Fleet;
  private readonly moorings: Moorings;
  private readonly barriers: readonly Barrier[];
  private readonly wind: number;
  private readonly radius: number;
  /** The sea anchor. It lies in a cell where no raft comes, and carries the eye of the visitor. */
  private readonly anchor: Rider;
  private rafts: Rider[] = [];
  private riders: Rider[] = [];
  private day = 0;
  private known = '';
  private key = '';

  constructor(fleet: Fleet, { lay, surface, frame }: WorldData) {
    this.fleet = fleet;
    this.moorings = new Moorings(fleet.rafts, fleet.front);
    this.barriers = barriersOf(fleet.rafts, fleet.front);
    this.wind = surface.wind;
    this.radius = frame.distance;
    const at = anchorAt(fleet.front, fleet.corner);
    const cell = cellAt(...nearestCell(at.x, at.z, fleet.front));
    this.anchor = { cell, ...at, rows: 0, until: Infinity, free: [0, 0], follows: ANCHOR_FOLLOWS };
    this.shelter = new Shelter(lay!);
    this.turn = [Math.sin(fleet.front), Math.cos(fleet.front), 1];
    this.decks = [DECK_HEIGHT, 1 / (2 * frame.distance)];
  }

  /** Whether a raft lies in a cell on the day that is shown. */
  hasRaft(cell: number): boolean {
    const at = indexOf(placeOf(cell));
    return ((this.cells[at >> 5]! >> (at & 31)) & 1) === 1;
  }

  /** Moves to a day. */
  moveTo(day: number): void {
    this.day = day;
    const { rafts, front } = this.fleet;
    const afloat = rafts.filter((raft) => isAfloat(raft, day));
    const there = rafts.filter(({ from, until }) => from <= day + 60 && day < until + SINKING_DAYS);
    const known = `${afloat.map(({ id }) => id).join()}/${there.map(({ id }) => id).join()}`;
    if (known !== this.known) {
      this.known = known;
      this.rafts = ridersOn(rafts, day, SINKING_DAYS, front, this.wind);
      this.shelter.setRafts(afloat, this.wind);
      this.spray.setSides(openSides(afloat, front, this.wind));
      this.cells.fill(0);
      for (const { cell } of afloat) {
        const at = indexOf(placeOf(cell));
        this.cells[at >> 5]! |= 1 << (at & 31);
      }
    }
    this.sinking[2] = 0;
    for (const { x, z, until } of rafts) {
      const air = airFrom(until, day);
      if (air > this.sinking[2]) this.sinking.splice(0, 3, x, z, air);
    }
    this.berth = this.moorings.on(day);
    // What is written later wins where two share a cell, so breakwaters come before all others.
    this.riders = [...this.barriersOn(day), this.anchor, ...this.rafts];
    if (this.berth) this.riders.unshift(this.shipIn(this.berth, afloat));
    for (const { cell, x, z, since, until } of this.fleet.marks) {
      if (day < since || day >= until) continue;
      const rows = rowsBefore(afloat, x, z, this.wind);
      const half = BUOY_HALF;
      this.riders.unshift({ cell, x, z, rows, half, until: Infinity, free: [0, 0] });
    }
  }

  /** A breakwater lies in a free cell before all rafts, and is too narrow to even out a wave. */
  private barriersOn(day: number): Rider[] {
    return this.barriers
      .filter(({ from, until }) => from <= day + 60 && day < until)
      .map(({ cell, x, z }) => ({
        ...{ cell, x, z, rows: 0, half: BARRIER_HALF },
        ...{ until: Infinity, free: [0, 0] },
      }));
  }

  /** The ship rides like a raft of its own, in the free cell where it lies. */
  private shipIn({ x, z }: Berth, afloat: Fleet['rafts']): Rider {
    const cell = cellAt(...nearestCell(x, z, this.fleet.front));
    const rows = rowsBefore(afloat, x, z, this.wind);
    return { cell, x, z, rows, until: Infinity, free: [0, 0] };
  }

  /** Brings the planes up to a moment of the sea. Null leaves the town level. */
  ride(sea: { state: SeaState; seconds: number } | null): void {
    const { day } = this;
    const { swell } = sea?.state ?? { swell: [] };
    const key = `${this.known} ${day} ${sea?.seconds} ${swell.map(({ amplitude }) => amplitude).join()}`;
    if (key === this.key) return;
    this.key = key;
    if (sea) this.shelter.setSea(sea.state);
    ride(this.planes, this.riders, day, this.radius, this.fleet.front, sea);
  }

  /**
   * Where an eye is that rides with the town. That of the film rides with the raft that it visits, or
   * with its place at the lookout, and not with each raft that it flies over. Neighbors are meters
   * apart in a high sea, and the eye would jump at every edge. A free one stands beside what it looks
   * at, and rides with that, so the middle of its picture is still. High above the town, nothing
   * lifts either.
   */
  aboard(eye: Pick<EyePose, 'position' | 'hand' | 'ridesWith'>): Vector3 {
    const { position, hand, ridesWith } = eye;
    const { x, y, z } = position;
    if (hand) {
      const lift =
        smoothstep(HELD.from, HELD.to, hand.size) *
        liftAround(this.planes, this.fleet.front, hand.focus);
      return new Vector3(x, y + lift, z);
    }
    if (ridesWith) {
      const moved = position.clone();
      const low = smoothstep(BOARDS.from, BOARDS.to, y);
      for (const { at, share } of low > 0 ? ridesWith : []) {
        const now = new Vector3(...riddenAt(this.planes, this.fleet.front, at.x, at.y, at.z));
        moved.addScaledVector(now.sub(at), share * low);
      }
      return moved;
    }
    const steps = nearestCell(x, z, this.fleet.front);
    const share =
      this.planes[indexOf(steps) * 4 + 3] === 0 ? 0 : smoothstep(BOARDS.from, BOARDS.to, y);
    if (share === 0) return new Vector3(x, y, z);
    const moved = riddenAt(this.planes, this.fleet.front, x, y, z);
    return new Vector3(x, y, z).lerp(new Vector3(...moved), share);
  }

  dispose(): void {
    this.shelter.dispose();
    this.spray.dispose();
  }
}

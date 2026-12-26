/** The rafts of one town at one moment, for the picture: how each one rides, and what it holds back. */

import { Vector3 } from 'three';
import { cellAt, placeOf } from '../core/colony/honeycomb.ts';
import { smoothstep } from '../core/math.ts';
import { isAfloat, SINKING_DAYS, type Fleet } from './afloat.ts';
import { Moorings, type Berth } from './berth.ts';
import { type Barrier, barriersOf } from './deck-life.ts';
import { DECK_HEIGHT } from './objects/rafts.ts';
import {
  indexOf,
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
import type { WorldData } from './world.ts';

/** Heights between which the eye goes over from the air to a raft, in meters. */
const BOARDS = { from: 90, to: 14 };

export class Flotilla {
  /** For the shaders: see `uRide` and `uAfloat` in `shaders/riding.ts`. */
  readonly planes = new Float32Array(RIDE_CELLS * 4);
  readonly turn: [number, number, number];
  /** For `uDecks` in `shaders/air.ts`. */
  readonly decks: [number, number];
  /** One bit for each cell in which a raft lies. */
  readonly cells = new Uint32Array(4);
  readonly shelter: Shelter;
  /** Where the ship lies on the day that is shown. */
  berth: Berth | null = null;
  private readonly fleet: Fleet;
  private readonly moorings: Moorings;
  private readonly barriers: readonly Barrier[];
  private readonly wind: number;
  private readonly radius: number;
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
    this.shelter = new Shelter(lay!);
    this.turn = [Math.sin(fleet.front), Math.cos(fleet.front), 1];
    this.decks = [DECK_HEIGHT, 1 / (2 * frame.distance)];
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
      this.cells.fill(0);
      for (const { cell } of afloat) {
        const at = indexOf(placeOf(cell));
        this.cells[at >> 5]! |= 1 << (at & 31);
      }
    }
    this.berth = this.moorings.on(day);
    this.riders = [...this.barriersOn(day), ...this.rafts];
    if (this.berth) this.riders.unshift(this.shipIn(this.berth, afloat));
  }

  /** A breakwater lies in a free cell before all rafts, and is too narrow to even out a wave. */
  private barriersOn(day: number): Rider[] {
    return this.barriers
      .filter(({ from, until }) => from <= day + 60 && day < until)
      .map(({ cell, x, z }) => ({ cell, x, z, rows: 0, half: 8, until: Infinity, free: [0, 0] }));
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

  /** How far the raft under an eye is lifted, in meters. High above the town, nothing lifts it. */
  aboard({ x, y, z }: Vector3): Vector3 {
    const steps = nearestCell(x, z, this.fleet.front);
    const share =
      this.planes[indexOf(steps) * 4 + 3] === 0 ? 0 : smoothstep(BOARDS.from, BOARDS.to, y);
    if (share === 0) return new Vector3(x, y, z);
    const moved = riddenAt(this.planes, this.fleet.front, x, y, z);
    return new Vector3(x, y, z).lerp(new Vector3(...moved), share);
  }

  dispose(): void {
    this.shelter.dispose();
  }
}

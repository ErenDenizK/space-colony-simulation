/**
 * Where the light of each person stands on the strip.
 *
 * Every person has exactly one light. It stands at the day on which they came, by ship or by
 * birth, and it never moves. So a ship is a cluster, a century is a band of lights as wide as the
 * town was alive, and nobody is ever drawn as a part of somebody else.
 */

import type { Person } from '../../core/colony/types.ts';
import { clamp } from '../../core/math.ts';
import { hashKey } from '../../core/random.ts';

/** What the strip knows of a person. The number of each is their index in the list of people. */
export type Life = Pick<Person, 'id' | 'arrivedDay' | 'parents' | 'end'>;

/** A place on the strip, in pixels from the first day and from the axis of the strip. */
export interface Place {
  readonly x: number;
  readonly y: number;
}

/** The room for the lights of one colony, in pixels. */
export interface Room {
  readonly pixelsPerDay: number;
  /** Where the room begins and ends, seen from the first day. */
  readonly left: number;
  readonly right: number;
  /** Height above the axis, and just as much below it. */
  readonly half: number;
  /** Least distance between two lights that is wished for. In a crowd, it has to be smaller. */
  readonly gap: number;
}

export interface Layout {
  /** Least distance between two lights with which everybody has found room. */
  readonly gap: number;
  /** For each colony, the places of its people by their number. */
  readonly places: readonly (readonly Place[])[];
}

/** A turn after which no two rays of a spiral ever meet: the one of sunflowers. */
const GOLDEN_TURN = 2.399963;
/** How fast that spiral opens, in gaps. */
const OPENING = 0.42;
/** Lights stray further up and down than along the years, because the years mean something. */
const NARROW = 0.72;
/** Children stand near their mother or father, and a little closer to the middle. */
const HOMEWARD = 0.88;
/**
 * Whoever comes with the first day has only one side to go to, because nobody stands before the
 * beginning. So they may go further, in steps of the spiral.
 */
const ONE_SIDED = 1.7;
/** The least room of anybody, as a share of the gap. Others have up to a whole one. */
const LEAST_ROOM = 0.78;
/** What stays free at the sides, and above and below, in gaps. A light needs it for its glow. */
const FREE_SIDES = 0.7;
const FREE_EDGES = 1.5;
/** The gap becomes smaller by this much until everybody has room. Finer steps cost more trials. */
const CLOSER = 0.85;

/** Side of a cell in spots. No two lights can stand in one cell, and no light fits in a spot. */
const CELL = 4;
/** A gap in spots. Two lights in one cell would be nearer than the least room of anybody. */
const GAP = (CELL * Math.SQRT2) / LEAST_ROOM;
/** The least room in spots. */
const LEAST = LEAST_ROOM * GAP;
/** Cells to each side in which somebody could stand too near. */
const BESIDE = 2;

/** The way on which everybody looks for a free place, in spots: the steps of one spiral. */
const spiral: Place[] = [];

function lengthenSpiral(steps: number): void {
  for (let i = spiral.length; i < steps; i += 1) {
    const away = OPENING * GAP * Math.sqrt(i);
    const turn = i * GOLDEN_TURN;
    spiral.push({ x: Math.cos(turn) * away, y: Math.sin(turn) * away });
  }
}

/**
 * The ground on which lights stand already, measured in spots.
 *
 * Whoever looks for a place in a crowd asks hundreds of times before one is free. So each light
 * marks the spots around it that nobody can have any more, and nearly every question is answered by
 * one look at a spot. Only at the edge of a crowd, the distances to the neighbors are worked out.
 */
class Ground {
  private readonly left: number;
  private readonly top: number;
  private readonly columns: number;
  /** 1 for each spot that is too near to a light, wherever in the spot somebody would stand. */
  private readonly spots: Uint8Array;
  /** The light in each cell, by its number, or 0. Nobody has the number 0. */
  private readonly cells: Uint32Array;
  private readonly x = [0];
  private readonly y = [0];

  /** Lights may stand between `left` and `right`, and up to `half` from the axis. */
  constructor(left: number, right: number, half: number) {
    // Free cells all around, so that a light at the edge has neighbors there like any other.
    const cells = (length: number): number => Math.ceil(length / CELL) + 1 + 2 * BESIDE;
    this.left = left - BESIDE * CELL;
    this.top = -half - BESIDE * CELL;
    this.columns = cells(right - left) * CELL;
    this.spots = new Uint8Array(this.columns * cells(2 * half) * CELL);
    this.cells = new Uint32Array(this.spots.length / CELL ** 2);
  }

  /** Whether somebody could stand at a point with this much room around them. */
  isFree(x: number, y: number, room: number): boolean {
    const { columns, cells } = this;
    const fromLeft = x - this.left;
    const fromTop = y - this.top;
    if (this.spots[Math.floor(fromTop) * columns + Math.floor(fromLeft)] === 1) return false;
    const column = Math.floor(fromLeft / CELL);
    const row = Math.floor(fromTop / CELL);
    for (let j = row - BESIDE; j <= row + BESIDE; j += 1)
      for (let i = column - BESIDE; i <= column + BESIDE; i += 1) {
        const other = cells[(j * columns) / CELL + i]!;
        if (other === 0) continue;
        if ((this.x[other]! - x) ** 2 + (this.y[other]! - y) ** 2 < room * room) return false;
      }
    return true;
  }

  /** Puts a light at a free point, and marks every spot whose farthest corner is too near to it. */
  take(x: number, y: number): void {
    const { columns, spots } = this;
    const fromLeft = x - this.left;
    const fromTop = y - this.top;
    const cell = (Math.floor(fromTop / CELL) * columns) / CELL + Math.floor(fromLeft / CELL);
    this.cells[cell] = this.x.length;
    this.x.push(x);
    this.y.push(y);
    for (let row = Math.floor(fromTop - LEAST); row < fromTop + LEAST; row += 1)
      for (let column = Math.floor(fromLeft - LEAST); column < fromLeft + LEAST; column += 1) {
        const across = Math.max(fromLeft - column, column + 1 - fromLeft);
        const down = Math.max(fromTop - row, row + 1 - fromTop);
        if (across * across + down * down < LEAST * LEAST) spots[row * columns + column] = 1;
      }
  }
}

/** A number from 0 to 1 that always belongs to one person. */
export function shareOf(person: number, purpose: string): number {
  return hashKey(purpose, person) / 4294967296;
}

export function dayOfComing({ arrivedDay }: Pick<Life, 'arrivedDay'>): number {
  return Math.max(0, arrivedDay);
}

/** What makes the place of a person theirs, whatever the size of the strip. */
interface Settler {
  readonly id: number;
  readonly day: number;
  readonly parent: number | null;
  /** How far from the parent they look first, in gaps. */
  readonly stray: number;
  /** The way in which their spiral begins. */
  readonly cos: number;
  readonly sin: number;
  /** How far they stand from others, in spots. */
  readonly room: number;
}

/** Everyone in the order in which they came. */
function settlersOf(people: readonly Life[]): Settler[] {
  const settlers = people.map((person): Settler => {
    const { id, parents } = person;
    // A parent who landed later in the list has no place yet, so only an earlier one counts.
    const parent = parents?.find((one) => one < id) ?? null;
    const turn = shareOf(id, 'turn') * Math.PI * 2;
    return {
      id,
      day: dayOfComing(person),
      parent,
      stray: (shareOf(id, 'stray') - 0.5) * (parents ? 3.5 : 1.5),
      cos: Math.cos(turn),
      sin: Math.sin(turn),
      // Unequal distances, or the lights of a large town would stand in rows like tiles.
      room: (LEAST_ROOM + (1 - LEAST_ROOM) * shareOf(id, 'room')) * GAP,
    };
  });
  return settlers.sort((a, b) => a.day - b.day || a.id - b.id);
}

/** Finds a place for everyone with a certain gap, or null if somebody finds none in the room. */
function settle(settlers: readonly Settler[], room: Room, gap: number): Place[] | null {
  const spot = gap / GAP;
  const left = room.left / spot + FREE_SIDES * GAP;
  const right = room.right / spot - FREE_SIDES * GAP;
  const half = room.half / spot - FREE_EDGES * GAP;
  if (half <= 0 || right <= left) return null;
  const ground = new Ground(left, right, half);
  // Nobody goes further than from the axis to the edge, or they would stand in other years.
  const steps = Math.ceil((half / GAP / OPENING) ** 2);
  const mostSteps = Math.ceil(steps * ONE_SIDED);
  lengthenSpiral(mostSteps);
  const places: Place[] = [];
  for (const { id, day, parent, stray, cos, sin, room: around } of settlers) {
    const homeX = clamp((day * room.pixelsPerDay) / spot, left, right);
    const near = parent === null ? 0 : (places[parent]?.y ?? 0) / spot;
    const homeY = near * HOMEWARD + stray * GAP;
    const most = homeX - left < half * NARROW ? mostSteps : steps;
    for (let i = 0; !places[id]; i += 1) {
      if (i === most) return null;
      const step = spiral[i]!;
      const x = homeX + (step.x * cos - step.y * sin) * NARROW;
      const y = homeY + step.x * sin + step.y * cos;
      if (x < left || x > right || y < -half || y > half) continue;
      if (!ground.isFree(x, y, around)) continue;
      ground.take(x, y);
      places[id] = { x: x * spot, y: y * spot };
    }
  }
  return places;
}

/**
 * Finds a place in the room for everyone who ever lived in a colony, or in several futures of one.
 *
 * Those who came first are asked first. So whoever comes later never moves a light that stands
 * already, as long as all of them have room with the same gap. All futures have one gap: up to the
 * day on which they part, they look the same.
 */
export function placeLights(colonies: readonly (readonly Life[])[], room: Room): Layout {
  if (!(room.half > 0 && room.right > room.left)) throw new RangeError('There is no room at all');
  const settlers = colonies.map(settlersOf);
  for (let gap = room.gap; ; gap *= CLOSER) {
    const places: Place[][] = [];
    for (const colony of settlers) {
      const found = settle(colony, room, gap);
      if (!found) break;
      places.push(found);
    }
    if (places.length === settlers.length) return { gap, places };
  }
}

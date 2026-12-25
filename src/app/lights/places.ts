/**
 * Where the light of each person stands on the strip.
 *
 * Every person has exactly one light. It stands at the day on which they came, by ship or by
 * birth, and it never moves. So a ship is a cluster, a century is a band of lights as wide as the
 * town was alive, and nobody is ever drawn as a part of somebody else.
 */

import type { ColonyState, Person } from '../../core/colony/types.ts';
import { hashKey } from '../../core/random.ts';

/** A place on the strip, in pixels from the first day and from the axis of the strip. */
export interface Place {
  readonly x: number;
  readonly y: number;
}

export interface Measures {
  /** Pixels for one day. */
  readonly pixelsPerDay: number;
  /** Least distance between two lights, in pixels. */
  readonly gap: number;
}

/** A turn after which no two rays of a spiral ever meet: the one of sunflowers. */
const GOLDEN_TURN = 2.399963;
/** Tries before two lights may touch. Even 10,000 people need far fewer. */
const MOST_TRIES = 6000;
/** Lights stray further up and down than along the years, because the years mean something. */
const NARROW = 0.72;
/** Children stand near their mother or father, and a little closer to the middle. */
const HOMEWARD = 0.88;

/** A number from 0 to 1 that always belongs to one person. */
export function shareOf(person: number, purpose: string): number {
  return hashKey(purpose, person) / 4294967296;
}

export function dayOfComing({ arrivedDay }: Person): number {
  return Math.max(0, arrivedDay);
}

/** Finds a place for everyone, those who came first before the others. */
export function placeLights({ people }: ColonyState, { pixelsPerDay, gap }: Measures): Place[] {
  const cells = new Map<number, Place[]>();
  const cellOf = (x: number, y: number): number =>
    (Math.floor(x / gap) + 64) * 8192 + Math.floor(y / gap) + 4096;
  const isTaken = (x: number, y: number, least: number): boolean => {
    for (const across of [-gap, 0, gap])
      for (const down of [-gap, 0, gap])
        for (const other of cells.get(cellOf(x + across, y + down)) ?? [])
          if ((other.x - x) ** 2 + (other.y - y) ** 2 < least * least) return true;
    return false;
  };
  const places: Place[] = [];
  const order = [...people].sort((a, b) => dayOfComing(a) - dayOfComing(b) || a.id - b.id);
  for (const person of order) {
    const parent = person.parents ? places[person.parents[0]] : undefined;
    const stray = (shareOf(person.id, 'stray') - 0.5) * gap * (parent ? 3.5 : 1.5);
    const x = dayOfComing(person) * pixelsPerDay;
    const y = (parent?.y ?? 0) * HOMEWARD + stray;
    const turn = shareOf(person.id, 'turn') * Math.PI * 2;
    // Unequal distances, or the lights of a large town would stand in rows like tiles.
    const least = gap * (0.78 + 0.22 * shareOf(person.id, 'room'));
    let place: Place = { x, y };
    for (let i = 0; i < MOST_TRIES; i += 1) {
      const away = gap * 0.42 * Math.sqrt(i);
      const angle = turn + i * GOLDEN_TURN;
      place = { x: x + Math.cos(angle) * away * NARROW, y: y + Math.sin(angle) * away };
      if (!isTaken(place.x, place.y, least)) break;
    }
    places[person.id] = place;
    const cell = cellOf(place.x, place.y);
    const others = cells.get(cell);
    if (others) others.push(place);
    else cells.set(cell, [place]);
  }
  return places;
}

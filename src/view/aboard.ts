/**
 * What the ship shows of those who live in it: which cabins have light, which lamps burn at its
 * doors, and how much is left in its hold.
 *
 * Nothing burns there for effect. People close ranks when somebody moves out, so the cabins go dark
 * one after another, from the top down, and none of them ever lights up again without a guest. Once
 * everybody has a house, one lamp at the door burns on, until the reactor of the ship is out.
 */

import type { ColonyState, HomeShip } from '../core/colony/types.ts';
import { clamp } from '../core/math.ts';
import { RandomStream } from '../core/random.ts';
import { SHIP_OBJECTS, shipFor, shipPieces, type ShipKind } from './objects/home-ship.ts';
import { MAX_LAMPS } from './objects/model.ts';
import type { Placement } from './settlement.ts';
import { awakeAtHome } from './windows.ts';

/** Beds in one cabin, by the crew of the ship. */
const BEDS = { 12: 4, usual: 5 } as const;
/** Cabins in one piece of cloth. Lamp `i` of the piece hangs in cabin `i`. */
const CABINS = 8;
/** Lamps of the hull. See `docs/objects.md`. The ship for 12 has its three cabins in the hull. */
interface Lamps {
  common: number;
  watch: number;
  lock: number;
  door: number;
  ramp: number | null;
  cabins: readonly number[];
}
const HULL: Lamps = { common: 0, watch: 1, lock: 2, door: 3, ramp: 4, cabins: [] };
const SMALLEST: Lamps = { ...HULL, door: 6, ramp: null, cabins: [3, 4, 5] };

/** Brightness of each lamp, against the one of somebody who reads at home. */
const LEVELS = { common: 0.9, watch: 0.32, lock: 0.5, door: 0.8, ramp: 0.85, hold: 0.8 };
/** Hours between which people sit together in the common room, as shares of the day. */
const TOGETHER = [0.27, 0.93] as const;

const isShip = (kind: string): kind is ShipKind => kind in SHIP_OBJECTS;

/** Everybody who slept in the ship on a day, those with the lowest numbers first. */
export function sleepersOn({ ship, people }: ColonyState, day: number): number[] {
  if (!ship || (shownOn(ship, day)?.aboard ?? ship.aboard) === 0) return [];
  return people
    .filter(({ arrivedDay, end, homes }) => {
      if (arrivedDay > day || (end && end.day <= day)) return false;
      return (homes.findLast((home) => home.day <= day)?.house ?? null) === null;
    })
    .map(({ id }) => id);
}

const shownOn = ({ days }: HomeShip, day: number): HomeShip['days'][number] | undefined =>
  days.findLast((one) => one.day <= day);

/** Which share of what came in the hold has been carried out by a day, from 0 to 1. */
export function unloadedBy(ship: HomeShip, day: number): number {
  const all = Math.max(ship.hold / 1_000, ...ship.days.map(({ holdTonnes }) => holdTonnes));
  if (all <= 0) return 1;
  const before = ship.days.length > 0 ? all : ship.hold / 1_000;
  return clamp(1 - (shownOn(ship, day)?.holdTonnes ?? before) / all, 0, 1);
}

/** The version of `home-ship-load` that shows what is left in the hold. */
export function loadOn(ship: HomeShip, day: number): number {
  const pieces = shipPieces(shipFor(ship.beds), { unloaded: unloadedBy(ship, day) });
  // The smallest ship has no hold. What lies below it is gone in the end.
  const last = SHIP_OBJECTS['home-ship-load'].length - 1;
  return pieces.find(({ kind }) => kind === 'home-ship-load')?.variant ?? last;
}

/**
 * Who sleeps in which cabin, from the lowest one up. Everybody keeps the cabin in which they have
 * landed. Only whoever is in one of the highest, which are not needed any more, takes a free bed below.
 * So a cabin that closes stays closed, and no lamp goes on or out because somebody left another one.
 */
export function cabinsFor(aboard: readonly number[], beds: number): number[][] {
  const cabins = Array.from({ length: Math.ceil(aboard.length / beds) }, (): number[] => []);
  const moving = aboard.filter((person) => {
    const own = cabins[Math.floor(person / beds)];
    own?.push(person);
    return !own;
  });
  for (const cabin of cabins) cabin.push(...moving.splice(0, beds - cabin.length));
  return cabins;
}

/**
 * Lights the lamps of a ship among all placements. `lights` has `MAX_LAMPS` for each of them. Without
 * a clock, people keep three shifts.
 */
export function lightShip(
  lights: Float32Array,
  placements: readonly Placement[],
  state: ColonyState,
  day: number,
  clock: number | null,
  /** Those who have a house, and have not come out of the ship yet. */
  still: readonly number[] = [],
): void {
  const { ship } = state;
  if (!ship) return;
  // Then the reactor has gone out.
  const isOver = day >= ship.until;
  const size = shipFor(ship.beds);
  const beds = size === 12 ? BEDS[12] : BEDS.usual;
  const aboard = [...sleepersOn(state, day), ...still].sort((a, b) => a - b);
  const isHome = aboard.length > 0;
  const isLoaded = unloadedBy(ship, day) < 1;
  const sleepers = cabinsFor(aboard, beds);
  const cabin = (number: number): number => {
    const awake = (sleepers[number] ?? []).filter((person) =>
      awakeAtHome({ person, followed: false }, clock),
    ).length;
    if (awake === 0) return 0;
    // One small lamp for whoever cannot sleep, and all of them for a full cabin.
    const tone = new RandomStream('cabin', number).between(0.8, 1.1);
    return tone * (0.55 + 0.45 * Math.min(1, (awake - 1) / 2));
  };
  const { common, watch, lock, door, ramp, cabins } = size === 12 ? SMALLEST : HULL;
  let pieces = 0;
  placements.forEach(({ kind }, row) => {
    if (!isShip(kind)) return;
    const light = (lamp: number, level: number): void => {
      lights[row * MAX_LAMPS + lamp] = level;
    };
    for (let lamp = 0; lamp < MAX_LAMPS; lamp += 1) light(lamp, 0);
    if (isOver) return;
    if (kind === 'home-ship-load') light(0, isHome && isLoaded ? LEVELS.hold : 0);
    if (kind === 'home-ship-cabins') {
      for (let lamp = 0; lamp < CABINS; lamp += 1) light(lamp, cabin(pieces * CABINS + lamp));
      pieces += 1;
    }
    if (kind !== 'home-ship') return;
    light(door, LEVELS.door);
    if (!isHome) return;
    const areTogether = clock === null || (clock > TOGETHER[0] && clock < TOGETHER[1]);
    light(common, areTogether ? LEVELS.common : 0);
    light(watch, LEVELS.watch);
    light(lock, LEVELS.lock);
    // Whoever carries something out by night has to see the ramp.
    if (ramp !== null && isLoaded) light(ramp, LEVELS.ramp);
    cabins.forEach((lamp, number) => light(lamp, cabin(number)));
  });
}

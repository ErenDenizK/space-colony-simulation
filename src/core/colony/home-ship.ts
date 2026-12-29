/**
 * The ship in which the first people came, for as long as they live in it.
 *
 * Where a founding takes time, everybody sleeps aboard until there is a house for them. The ship
 * gives beds, power, a sick bay, and half of the air back that people breathe out there, and it
 * holds the crates until somebody has carried them out. All of that ends one day: the filters
 * are used up, or the ship leaves, or the fuel of its reactor is gone.
 */

import { currentHome, living } from './colony.ts';
import { DAYS_PER_YEAR, type ColonyState, type HomeShip, type Person } from './types.ts';

/** Power of the ship for each bed, in kilowatts (invented: enough for warmth, light, and air). */
const KILOWATTS_PER_BED = 1.7;
/** The fuel of the ship's reactor lasts as long as that of the town's (measured elsewhere here). */
const REACTOR_DAYS = 14 * DAYS_PER_YEAR;
/** Days of clean air that the filters hold for each bed (invented). */
const FILTER_DAYS_PER_BED = 300;
/**
 * Share of the oxygen that people breathe aboard and that the ship wins back (theoretical: a
 * reactor for carbon dioxide and hydrogen gives back about half without burning methane again).
 */
export const AIR_WON_BACK = 0.5;
/** The sick bay runs out of medicine after this many days (invented). */
export const SICK_BAY_DAYS = 730;
/** What the sick bay does, as a share of a clinic with room for everybody (invented). */
const SICK_BAY = 0.5;
/** Work to carry one tonne out of the ship or to a site, in person-days (invented). */
export const HAULING_PER_TONNE = 0.7;

/** The ship on the day of the landing, with everything still in its hold. */
export function landedShip(
  { supply, stocks, flows }: ColonyState,
  crew: number,
  plan: HomeShip['plan'],
): HomeShip {
  // What robots cast lies on the ground. The ship brought panels too, where it had room left.
  const panels = flows['first cargo']?.material ?? 0;
  return {
    beds: crew,
    kilowatts: crew * KILOWATTS_PER_BED,
    until: supply.nextShipDay ?? REACTOR_DAYS,
    leaves: supply.nextShipDay === null ? 'fuel' : 'home',
    isOver: false,
    filterDays: crew * FILTER_DAYS_PER_BED,
    hold: stocks.parts + stocks.electronics + stocks.food + stocks.water + panels,
    panels,
    plan,
    aboard: crew,
    days: [],
    unloading: [],
    warned: null,
    halts: [],
    sick: [],
    ended: null,
  };
}

/** Whether the ship still stands there with its reactor running. */
function isRunning({ ship }: ColonyState): boolean {
  return ship !== null && !ship.isOver;
}

/**
 * Keeps the hold from holding more than there is. The crates count as stores from the first day,
 * so what a fire burns, what people eat, and panels that go straight to a site come out of it.
 */
export function countHold({ ship, stocks }: ColonyState): void {
  if (!ship) return;
  // Panels that lie outside are used first, because nobody has to carry them down the ramp.
  const panels = Math.min(ship.panels, stocks.material);
  ship.hold -= ship.panels - panels;
  ship.panels = panels;
  const { parts, electronics, food, water } = stocks;
  ship.hold = Math.min(ship.hold, parts + electronics + food + water + panels);
}

/** Takes so many kilograms down the ramp, the panels last. */
export function unload(ship: HomeShip, kilograms: number): void {
  ship.hold = Math.max(0, ship.hold - kilograms);
  ship.panels = Math.min(ship.panels, ship.hold);
}

/** Beds aboard. There are none once the filters are used up, or the ship is gone. */
export function shipBeds(state: ColonyState): number {
  return isRunning(state) && state.ship!.filterDays > 0 ? state.ship!.beds : 0;
}

/** Power that the ship gives to the town, in kilowatts. */
export function shipPower(state: ColonyState): number {
  return isRunning(state) ? state.ship!.kilowatts : 0;
}

/** Whether the sick bay of the ship still takes people in. */
export function isSickBayOpen(state: ColonyState): boolean {
  return isRunning(state) && state.clock.day < SICK_BAY_DAYS;
}

/** Days until the sick bay of the ship has run out of medicine. */
export function sickBayLasts(state: ColonyState): number {
  return isSickBayOpen(state) ? SICK_BAY_DAYS - state.clock.day : 0;
}

/** What the sick bay adds to the clinics, as a share of the care that everybody needs. */
export function sickBay(state: ColonyState): number {
  return isSickBayOpen(state) ? SICK_BAY : 0;
}

/** Everybody who sleeps aboard now. */
export function peopleAboard(state: ColonyState): Person[] {
  if (shipBeds(state) === 0) return [];
  return living(state).filter((person) => currentHome(person) === null);
}

/** Days for which the filters last if everybody stays aboard who is there now. */
export function filtersLast(state: ColonyState): number {
  const { ship } = state;
  return ship ? ship.filterDays / Math.max(1, ship.aboard) : 0;
}

/**
 * Takes what one building needs out of the hold, and returns the work of carrying it and its
 * panels to the site, in person-days. In a town that was finished on the day of the landing,
 * nobody counts this apart from the work of building. `machines` and `panels` are in kilograms.
 */
export function haulTo(state: ColonyState, panels: number, machines: number): number {
  const { ship } = state;
  if (!ship) return 0;
  countHold(state);
  // What lies in the stores already has been carried once, and is on its way in a day.
  const fromHold = Math.min(ship.hold - ship.panels, machines);
  ship.hold -= fromHold;
  return ((fromHold + panels) / 1000) * HAULING_PER_TONNE;
}

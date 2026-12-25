/**
 * Why a house is what it is.
 *
 * Nothing here is taste. A house answers four facts of its world (the push of the air, what falls
 * from the sky as radiation, the cold, and weight) with what its builders have at hand, and with
 * what they know. Whoever came by ship knows houses from Earth. Whoever was born here knows only
 * this place. The builders in `src/objects/home-*` draw what this file decides.
 *
 * This file has no imports, so that the simulation's side can use it as it is.
 */

/** What a house has to know about its world. Every value is one of `PlanetFacts` or a parameter. */
export interface HomeWorld {
  /** Meters per second squared. */
  gravity: number;
  /** Pressure of the air outside, in bar. */
  outsideBar: number;
  kelvin: number;
  /** Kilograms per cubic meter, and meters per second on an ordinary day. */
  airDensity: number;
  wind: number;
  /** What somebody outside would take up in a year. */
  milliSievertPerYear: number;
  floats: boolean;
  /** Ice to the horizon rather than soil. */
  icy: boolean;
  /** Rain or snow falls: there are clouds, open water, and air to carry them. */
  wet: boolean;
  /** Dust or sand moves with the wind. */
  dusty: boolean;
  stormsPerYear: number;
}

/** What a house has to know about the colony on the day when it was begun. */
export interface HomeColony {
  /** Place of the house in the order of building, from 0. */
  number: number;
  /** People on the first ship. Their homes came in its hold. */
  crew: number;
  /** Share of those it was built for who were born here, from 0 to 1. See `builtFor`. */
  bornHere: number;
  /** Whether the machines that came along still run: the stores hold electronics to mend them. */
  machines: boolean;
}

/**
 * Five ways to build, one from each house of the contest.
 *
 * - `crate`: came in the hold, was unfolded and pulled tight (house B).
 * - `coil`: a machine lays wet soil or slush in coils (house C).
 * - `strata`: people ram soil or saw ice by hand, layer on layer, and let the land close over it (A).
 * - `hull`: ribs and a skin, as light as a boat, because the air has to carry it (D).
 * - `eaves`: thin walls below a wide roof, where the air outside pushes as hard as the air inside (E).
 */
export type HomeWay = 'crate' | 'coil' | 'strata' | 'hull' | 'eaves';
export const HOME_WAYS: readonly HomeWay[] = ['crate', 'coil', 'strata', 'hull', 'eaves'];

/** Whose idea of a house it is. */
export type Hands = 'landed' | 'born';
export type Matter = 'soil' | 'ice';
/** How much everything weighs: below 5, up to 11.5, and above, in meters per second squared. */
export type Weight = 'light' | 'usual' | 'heavy';

export interface HomePlan {
  way: HomeWay;
  hands: Hands;
  matter: Matter;
  weight: Weight;
  /** So cold that walls are thick, windows small, and the floor stands clear of the frozen ground. */
  frigid: boolean;
}

/** What `builtFor` reads of a person in the record. */
export interface Dweller {
  bornDay: number;
  bornHere: boolean;
  homes: readonly { day: number; house: number | null }[];
}

const GROWN_UP_DAYS = 18 * 365;
/** Whoever moves in this soon after the first one belongs to the first household. */
const TOGETHER_DAYS = 200;

/**
 * Share of a house's first household who were born here, or null if nobody grown up ever lived in
 * it. A house is built for somebody. Asking the whole colony instead would hide the grandchildren
 * wherever ships keep bringing people: on Mars, newcomers stay the majority to the end, and yet
 * a daughter of the first crew builds for herself from about the twentieth year.
 */
export function builtFor(house: number, people: readonly Dweller[]): number | null {
  const arrivals = people.flatMap(({ homes, bornDay, bornHere }) =>
    homes
      .filter((home) => home.house === house && home.day - bornDay >= GROWN_UP_DAYS)
      .map(({ day }) => ({ day, bornHere })),
  );
  if (arrivals.length === 0) return null;
  const first = Math.min(...arrivals.map(({ day }) => day));
  const household = arrivals.filter(({ day }) => day <= first + TOGETHER_DAYS);
  return household.filter(({ bornHere }) => bornHere).length / household.length;
}

/** Pressure in the rooms, in bar, as in `src/core/colony/air.ts`. */
export const ROOM_BAR = 0.6;
/** People who live in one house. */
const HOUSE_CAPACITY = 5;
/**
 * Push on a wall, in bar, that flat walls and large panes can still take. 0.35 bar are 3.5 tonnes
 * on every square meter. Above it, a wall has to be round. Our own estimate. Denser air is let in
 * and mixed for breathing, as divers do, so more than `ROOM_BAR` outside pushes on nothing.
 */
const FLAT_WALL_BAR = 0.35;
/** Below this, water in the ground is as hard as rock, and a warm floor would sink into it. */
const FRIGID_KELVIN = 225;

export const pushOnWalls = ({ outsideBar }: Pick<HomeWorld, 'outsideBar'>): number =>
  Math.max(0, ROOM_BAR - outsideBar);

export function weightClass(gravity: number): Weight {
  if (gravity < 5) return 'light';
  return gravity <= 11.5 ? 'usual' : 'heavy';
}

export function planHome(world: HomeWorld, colony: HomeColony): HomePlan {
  const hands: Hands = colony.bornHere >= 0.5 ? 'born' : 'landed';
  const about = {
    hands,
    matter: world.icy && world.kelvin < 268 ? ('ice' as const) : ('soil' as const),
    weight: weightClass(world.gravity),
    frigid: world.kelvin < FRIGID_KELVIN,
  };
  const way = ((): HomeWay => {
    // What the ship brought is used up first.
    if (colony.number < Math.ceil(colony.crew / HOUSE_CAPACITY)) return 'crate';
    // Nothing heavy where the air has to carry it, and there is nothing heavy to be had.
    if (world.floats) return 'hull';
    if (pushOnWalls(world) < FLAT_WALL_BAR) return 'eaves';
    // Only weight overhead stops what falls from a sky without air. A machine lays it as long as one
    // runs. After that, or once the builders trust their own hands more, people do it themselves.
    return hands === 'landed' && colony.machines ? 'coil' : 'strata';
  })();
  return { ...about, way, hands: way === 'crate' ? 'landed' : hands };
}

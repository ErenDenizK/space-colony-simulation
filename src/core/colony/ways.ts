/**
 * Ways that a town chooses for many years, and what each one costs and saves.
 *
 * A thermostat looks at what is missing and fills it up, so every town ends up alike. A way is a
 * bet: it is good against one kind of trouble and bad against another, and nobody knows which one
 * will come. `systems/ways.ts` decides when a town chooses and who wins the vote. The systems that
 * feel the difference ask here. Before a town has chosen, everything is as it was without ways.
 *
 * All numbers are invented unless a source is named.
 */

import { clamp } from '../math.ts';
import { living, standing } from './colony.ts';
import type {
  Choice,
  ColonyState,
  EventCause,
  Fork,
  Manner,
  Occupation,
  StructureKind,
  Way,
} from './types.ts';

interface WayType {
  /** What the town votes for, after "The town votes to". */
  votes: string;
  /** What it does if it stays with it, after "The town goes on as before and". */
  goesOn: string;
  /** What it did, after "The town had". */
  had: string;
  /** Why it cannot simply turn back, as a sentence. */
  binds: string;
}

export const WAY_TYPES: Record<Way, WayType> = {
  grow: {
    votes: 'grow as fast as it can and keep little in store',
    goesOn: 'grows as fast as it can',
    had: 'chosen to grow fast and to keep little in store',
    binds: 'The people are here, and the stores that they would need are not.',
  },
  store: {
    votes: 'stay small, fill its stores, and depend on nobody',
    goesOn: 'stays small behind full stores',
    had: 'chosen to stay small behind full stores',
    binds: 'Few came and few were born, and nobody can catch up on that in a year.',
  },
  'one-heart': {
    votes: 'feed everything from one strong plant',
    goesOn: 'feeds everything from one plant',
    had: 'hung everything on one plant',
    binds: 'Every cable leads to one hall.',
  },
  'many-hearths': {
    votes: 'give every quarter a small source of its own',
    goesOn: 'gives every quarter a source of its own',
    had: 'given every quarter a source of its own',
    binds: 'No cable is thick enough to feed the town from one place.',
  },
  'one-roof': {
    votes: 'live together under one roof',
    goesOn: 'lives together under one roof',
    had: 'moved together under one roof',
    binds: 'The new rooms lean on each other, and none stands alone.',
  },
  farms: {
    votes: 'spread out, so that every house has its own beds and its own water',
    goesOn: 'lives on farms, each with its own beds and water',
    had: 'spread out over farms',
    binds: 'The farms lie an hour from each other.',
  },
  dig: {
    votes: 'dig in and build below the ground',
    goesOn: 'builds below the ground',
    had: 'dug in',
    binds: 'What is dug into the rock cannot be moved.',
  },
  open: {
    votes: 'build in the open, near the light and the water',
    goesOn: 'builds in the open, near the light and the water',
    had: 'built in the open',
    binds: 'The new houses stand where they stand.',
  },
  everybody: {
    votes: 'teach everybody a little of every trade',
    goesOn: 'teaches everybody a little of every trade',
    had: 'taught everybody a little of everything',
    binds: 'It takes half a life to make a master.',
  },
  masters: {
    votes: 'raise masters, one for each craft',
    goesOn: 'raises masters',
    had: 'left each craft to one master',
    binds: 'A whole class has learned one thing only.',
  },
  'keep-hull': {
    votes: 'keep the old ship whole, as a shelter',
    goesOn: 'keeps the old ship as a shelter',
    had: 'kept the old ship as a shelter',
    binds: 'The ship is swept and stocked.',
  },
  'strip-hull': {
    votes: 'take the old ship apart for its metal and its cables',
    goesOn: 'has no ship any more',
    had: 'taken the old ship apart',
    binds: 'Nobody can put a ship together again.',
  },
};

export const FORK_WAYS: Record<Fork, readonly [Way, Way]> = {
  course: ['grow', 'store'],
  power: ['one-heart', 'many-hearths'],
  homes: ['one-roof', 'farms'],
  depth: ['dig', 'open'],
  teaching: ['everybody', 'masters'],
  hull: ['keep-hull', 'strip-hull'],
};
export const FORKS = Object.keys(FORK_WAYS) as Fork[];

/** The choice that holds now, or undefined while the town has never met the fork. */
export function choiceOf({ ways }: ColonyState, fork: Fork): Choice | undefined {
  return ways.past.find((choice) => choice.fork === fork && choice.until === null);
}

/** Whether the town follows a way now. */
export function follows({ ways }: ColonyState, way: Way): boolean {
  return ways.past.some((choice) => choice.way === way && choice.until === null);
}

/** A number for each of the two ways of a fork, and 1 or `before` until the town has chosen. */
function by(state: ColonyState, fork: Fork, first: number, second: number, before = 1): number {
  const way = choiceOf(state, fork)?.way;
  if (way === undefined) return before;
  return way === FORK_WAYS[fork][0] ? first : second;
}

/** The way of a fork as a cause: the day of regret if there was one, or else the vote. */
export function wayCause(state: ColonyState, way: Way): EventCause[] {
  const choice = state.ways.past.find((one) => one.way === way && one.until === null);
  return choice ? [{ event: choice.regret ?? choice.event }] : [];
}

// The course: how many people, and how much behind them.

/** What the council wants to grow by, with the way of the town. */
export function ambitionOf(state: ColonyState): number {
  return clamp(state.society.council.ambition + by(state, 'course', 0.45, -0.35, 0), 0.03, 1.3);
}
/** Lifts or lowers the caution to which the town settles. */
export const cautionOfCourse = (state: ColonyState): number => by(state, 'course', -0.2, 0.22, 0);
/** Size of the stores of parts and electronics that the works try to fill. */
export const storeShare = (state: ColonyState): number => by(state, 'course', 0.45, 2.2);
/** Workshops for the same upkeep. */
export const workshopShare = (state: ColonyState): number => by(state, 'course', 0.6, 1.4);
/** Food that the barns should hold. */
export const barnShare = (state: ColonyState): number => by(state, 'course', 0.5, 1.9);
/** Newcomers on each ship. */
export const newcomerShare = (state: ColonyState): number => by(state, 'course', 2, 0.15);
/** Spares on each ship. */
export const cargoShare = (state: ColonyState): number => by(state, 'course', 0.7, 2);

// Power: one plant or many.

/** What the generators give. One large hall wastes less than many small ones. */
export const powerYield = (state: ColonyState): number =>
  by(state, 'power', 1.14, 0.94) * (state.ways.dark ? DARK_SHARE : 1);
/** Hands that the generators need. */
export const powerHands = (state: ColonyState): number => by(state, 'power', 0.6, 1.2);
/** Power that is left from batteries and small lines while the one plant stands still. */
export const DARK_SHARE = 0.35;
/** How much dearer than the best source another one may be before nobody wants it. */
export const DEAREST_SECOND = 4;

// Homes and depth: how something was built stays in its walls.

/** Work and material for one building, relative to a detached house on the ground. */
export function costOf(
  kind: StructureKind,
  manner: Manner | null,
): { labor: number; material: number } {
  if (!manner || !isShaped(kind)) return { labor: 1, material: 1 };
  const homes = manner.homes === 'one-roof' ? 0.82 : manner.homes === 'farms' ? 1.2 : 1;
  // A cut into rock takes time and no walls. What stands in the open is quick to put up.
  const labor = manner.depth === 'dig' ? 1.55 : manner.depth === 'open' ? 0.85 : 1;
  const material = manner.depth === 'dig' ? 0.6 : 1;
  return { labor: homes * labor, material: homes * material };
}

/** Where people live and what feeds them. Everything else is built as always. */
function isShaped(kind: StructureKind): boolean {
  return kind === 'house' || kind === 'greenhouse' || kind === 'school' || kind === 'clinic';
}

/** How something would be built today. Nothing where nobody has chosen yet. */
export function mannerNow(state: ColonyState, kind: StructureKind): Manner | null {
  const homes = choiceOf(state, 'homes')?.way ?? null;
  const depth = choiceOf(state, 'depth')?.way ?? null;
  return isShaped(kind) && (homes || depth) ? { homes, depth } : null;
}

/** Share of the buildings of a kind that were built in some way. */
export function builtShare(
  state: ColonyState,
  kind: StructureKind,
  way: 'one-roof' | 'farms' | 'dig' | 'open',
): number {
  const all = standing(state, kind);
  let built = 0;
  for (const { manner } of all) if (manner?.homes === way || manner?.depth === way) built += 1;
  return all.length > 0 ? built / all.length : 0;
}

/** Warmth that a mean house needs. Walls that lean on others and rock lose little. */
export function heatShare(state: ColonyState): number {
  return (
    (1 -
      0.35 * builtShare(state, 'house', 'one-roof') +
      0.25 * builtShare(state, 'house', 'farms')) *
    (1 - 0.45 * builtShare(state, 'house', 'dig') + 0.1 * builtShare(state, 'house', 'open'))
  );
}
/** How fast an illness goes from house to house. */
export function contactShare(state: ColonyState): number {
  return (
    1 + 0.6 * builtShare(state, 'house', 'one-roof') - 0.6 * builtShare(state, 'house', 'farms')
  );
}
/** Share of a harvest that a crop disease still reaches, where beds share no water. */
export function reachOfBlight(state: ColonyState): number {
  return 1 - 0.65 * builtShare(state, 'greenhouse', 'farms');
}
/** Work that is lost on the way between farms. */
export function walkingShare(state: ColonyState): number {
  return 1 - 0.07 * builtShare(state, 'house', 'farms');
}
/** Radiation at home. */
export function doseAtHome(state: ColonyState): number {
  return 1 - 0.8 * builtShare(state, 'house', 'dig');
}
/** What windows do to people, or the lack of them. */
export function moodOfHomes(state: ColonyState): number {
  return 0.025 * builtShare(state, 'house', 'open') - 0.05 * builtShare(state, 'house', 'dig');
}
/** Effort for water. What is built in the open goes where the water is. */
export function waterNear(state: ColonyState): number {
  return 1 - 0.25 * builtShare(state, 'house', 'open');
}
/** How easily a building is hurt, by the thing that hurts it. */
export function hurtShare(manner: Manner | null, by: 'stone' | 'quake' | 'hole'): number {
  if (manner?.depth !== 'dig') return 1;
  return { stone: 0.12, quake: 1.9, hole: 0.3 }[by];
}

// Teaching: a little for everybody, or everything for a few.

/** How well people work outside their own trade, where 0.55 is usual. */
export const helperShare = (state: ColonyState): number => by(state, 'teaching', 0.78, 0.38, 0.55);
/** The most that somebody can learn. */
export const skillCeiling = (state: ColonyState): number => by(state, 'teaching', 0.74, 1);
export const learningShare = (state: ColonyState): number => by(state, 'teaching', 0.85, 1.7);
/** Share of a trade's work that is still done well while the craft of its master is missing. */
export function craftLeft(state: ColonyState, occupation: Occupation): number {
  const missing = state.ways.masters.some(
    (master) => master.occupation === occupation && master.gapUntil !== null,
  );
  return missing ? 0.55 : 1;
}

// The hull of the first ship.

/** Share of the danger that is left when frost or bad air drive people into the old ship. */
export function withoutShelter(state: ColonyState, crew: number): number {
  if (!follows(state, 'keep-hull')) return 1;
  return 1 - 0.75 * clamp((1.5 * crew) / Math.max(1, living(state).length), 0, 1);
}
/** Metal and cables in the hull, as a share of what the first ship carried. */
export const HULL_PARTS = 0.06;
export const HULL_ELECTRONICS = 0.0035;

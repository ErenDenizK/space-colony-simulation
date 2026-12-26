/**
 * What a council of a gradual founding puts off, and why.
 *
 * A council that lands with full stores and empty ground has to choose, and the choice follows
 * from two numbers for each wish: how long what is there still lasts, and how long the work
 * takes that would replace it. Where the town stood on the day of the landing, nobody ever had
 * this choice, so there everything weighs as usual.
 */

import { clamp } from '../math.ts';
import { berthsFor } from './afloat.ts';
import { living, materialFor, record, spokenDays, standing, structuresOf } from './colony.ts';
import { HOUSE_CAPACITY, STRUCTURE_TYPES } from './content.ts';
import { filtersLast, shipBeds } from './home-ship.ts';
import {
  DAYS_PER_YEAR,
  STEP_DAYS,
  type ColonyContext,
  type ColonyState,
  type EventCause,
  type Halt,
  type HomeShip,
  type StructureKind,
} from './types.ts';

/** Days for which each store lasts, at what people use now. */
export interface Stores {
  air: number;
  water: number;
  food: number;
  parts: number;
  electronics: number;
}

/** Compares the stores with what people use in a day, and with what wears out in a year. */
export function storesOf(
  { state: { stocks } }: ColonyContext,
  daily: Readonly<Record<'oxygen' | 'water' | 'food', number>>,
  upkeep: Readonly<Record<'parts' | 'electronics', number>>,
): Stores {
  const last = (stock: number, use: number): number => (use > 0 ? stock / use : Infinity);
  return {
    air: last(stocks.oxygen, daily.oxygen),
    water: last(stocks.water, daily.water),
    food: last(stocks.food, daily.food),
    parts: last(stocks.parts, upkeep.parts / DAYS_PER_YEAR),
    electronics: last(stocks.electronics, upkeep.electronics / DAYS_PER_YEAR),
  };
}

/** How much of its usual weight each wish has. */
export interface Urgency {
  food: number;
  parts: number;
  electronics: number;
  walls: number;
  homes: number;
}

/** Days before the end of a store at which a council wants the works that fill it (invented). */
const LEAD = { food: 300, parts: 6 * DAYS_PER_YEAR, electronics: 8 * DAYS_PER_YEAR } as const;
/** A council likes to have the panels for this many houses, of this many kilograms (invented). */
const HOUSES_AHEAD = 8;
const HOUSE_PANELS = STRUCTURE_TYPES.house.material;
/** The least and the most that a wish can weigh, as shares of its usual weight (invented). */
const CAN_WAIT = 0.3;
const CANNOT_WAIT = 1.6;
/** Days that a council adds to the work on all houses, because something always goes wrong. */
const SPARE_DAYS = 60;

/**
 * Weighs what lies in store against the time that it takes to replace it, with the hands that the
 * town has. What lasts long can
 * wait, and homes cannot once the filters aboard would run out before the last house is built.
 */
export function urgencyIn(state: ColonyState, stores: Stores, foodTargetDays: number): Urgency {
  const { ship } = state;
  if (!ship) return { food: 1, parts: 1, electronics: 1, walls: 1, homes: 1 };
  const press = (lead: number, lasts: number): number =>
    clamp(lead / Math.max(1, lasts), CAN_WAIT, 1);
  return {
    food: press(Math.max(LEAD.food, foodTargetDays) + daysToBuild(state, FIRST_FOOD), stores.food),
    parts: press(LEAD.parts, stores.parts),
    electronics: press(LEAD.electronics, stores.electronics),
    walls: press(HOUSES_AHEAD, state.stocks.material / HOUSE_PANELS),
    homes: pressForHomes(state, ship),
  };
}

/** What stands between a landing and the first harvest: a greenhouse, and one site before it. */
const FIRST_FOOD = STRUCTURE_TYPES.greenhouse.labor + STRUCTURE_TYPES.house.labor;

/** Days that the free hands of the town take for so many person-days of building. */
function daysToBuild({ labor }: ColonyState, work: number): number {
  return work / Math.max(0.5, labor.spare / STEP_DAYS);
}

function pressForHomes(state: ColonyState, ship: HomeShip): number {
  // The more people share a bed in turns, the less there is that may come before a house.
  if (!shipBeds(state)) {
    const beds = standing(state, 'house').length * HOUSE_CAPACITY;
    return clamp(living(state).length / Math.max(1, beds), 1, CANNOT_WAIT);
  }
  if (ship.aboard === 0) return 1;
  const work = daysToBuild(state, (ship.aboard / HOUSE_CAPACITY) * STRUCTURE_TYPES.house.labor);
  return clamp((SPARE_DAYS + work) / filtersLast(state), CAN_WAIT, CANNOT_WAIT);
}

/**
 * Wall panels that nobody may spend on anything else, in kilograms. Only a foundry casts new ones.
 * A town that spends its last panels before it has a foundry can never build anything again, so
 * the panels for the first foundry stay back until people begin it. At sea, that includes the
 * raft on which it stands.
 */
export function panelsKept(context: ColonyContext): number {
  const { state } = context;
  const { ship, projects } = state;
  if (!ship || standing(state, 'foundry').length > 0) return 0;
  if (projects.some(({ kind }) => kind === 'foundry')) return 0;
  const raft = berthsFor(context, 'foundry') < 1 ? materialFor(context, 'raft') : 0;
  return materialFor(context, 'foundry') + raft;
}

/** Whether something may be built out of the panels that are kept for the first foundry. */
export function mayUseKeptPanels(kind: StructureKind): boolean {
  return kind === 'foundry' || kind === 'raft';
}

/**
 * Puts the foundry first when the panels would not be enough for it and for what the council
 * wants most. At sea, a raft that it needs keeps its place before it.
 */
export function foundryBeforeTheLastPanels<T extends { kind: StructureKind }>(
  context: ColonyContext,
  needs: readonly T[],
): T[] {
  const kept = panelsKept(context);
  const next = needs.find(({ kind }) => !mayUseKeptPanels(kind));
  const isLast = next && context.state.stocks.material < kept + materialFor(context, next.kind);
  if (kept === 0 || !isLast) return [...needs];
  const needsRaft = berthsFor(context, 'foundry') < 1;
  const rank = ({ kind }: T): number =>
    kind === 'foundry' ? 1 : kind === 'raft' && needsRaft ? 0 : 2;
  return [...needs].sort((a, b) => rank(a) - rank(b));
}

/** Days of air in the tanks that let a council be content with the plants that were planned. */
const AIR_DAYS = 30;

/** Whether people who still sleep aboard would build more for the air than the plan holds. */
export function isAheadOfPlan(
  { ship }: ColonyState,
  kind: StructureKind,
  have: number,
  { air }: Stores,
): boolean {
  if (kind !== 'oxygen-plant' || !ship || ship.aboard === 0) return false;
  return air > AIR_DAYS && have >= (ship.plan[kind] ?? 0);
}

/** What a kind of building fills, and how people speak of it. */
const FILLS: Partial<Record<StructureKind, readonly [store: keyof Stores, words: string]>> = {
  'oxygen-plant': ['air', 'is air'],
  'water-plant': ['water', 'is water'],
  greenhouse: ['food', 'is food'],
  workshop: ['parts', 'are spare parts'],
  'electronics-works': ['electronics', 'are electronics'],
};

/** Days in store from which on nobody has to hurry, and houses for which there are panels. */
const ENOUGH_DAYS = 150;
const ENOUGH_HOUSES = 3;
/** Nobody plans further ahead than this. */
const LONG_DAYS = 10 * DAYS_PER_YEAR;

const spoken = (days: number): string =>
  days > LONG_DAYS ? 'more than ten years' : spokenDays(days);

/** Why something is less urgent than what is being built, or null when nothing in store says so. */
function whyItCanWait(context: ColonyContext, kind: StructureKind, stores: Stores): string | null {
  const { state } = context;
  if (kind === 'foundry') {
    const houses = panelsInHouses(context);
    return houses >= ENOUGH_HOUSES ? `there are wall panels for ${houses} more houses` : null;
  }
  if (kind === 'house') {
    const days = filtersLast(state);
    if (shipBeds(state) === 0 || days < ENOUGH_DAYS) return null;
    return `the air filters aboard last another ${spoken(days)}`;
  }
  const [store, words] = FILLS[kind] ?? [];
  if (!store || stores[store] < ENOUGH_DAYS) return null;
  return `there ${words} for ${spoken(stores[store])}`;
}

/** Houses that could be built out of the wall panels in store. */
export function panelsInHouses(context: ColonyContext): number {
  return Math.floor(context.state.stocks.material / materialFor(context, 'house'));
}

/** Days in which nobody says again why the same thing can wait. */
const SAID_DAYS = 300;

/**
 * Keeps what a meeting wanted next and put off, with every decision that it made. If what is in
 * store explains why that is less urgent, the last of these decisions says so, once in a while.
 */
export function notePutOff(
  context: ColonyContext,
  chosen: readonly { decision: number }[],
  second: { kind: StructureKind; have: number },
  stores: Stores,
): void {
  const { state } = context;
  const last = chosen.at(-1);
  if (!state.ship || !last) return;
  const [store] = FILLS[second.kind] ?? [];
  const lasts = store ? stores[store] : Infinity;
  for (const { decision } of chosen) {
    const event = state.log[decision]!;
    event.second = second.kind;
    if (Number.isFinite(lasts)) event.secondLasts = Math.round(lasts);
  }
  const why = whyItCanWait(context, second.kind, stores);
  if (!why) return;
  const label = STRUCTURE_TYPES[second.kind].label.toLowerCase();
  const which = second.have > 0 ? 'Another' : second.kind === 'foundry' ? 'A new' : 'The first';
  const lead = `${which} ${label} is less urgent: `;
  const wasSaid = state.log.some(
    ({ kind, day, causes }) =>
      kind === 'decision' &&
      day > state.clock.day - SAID_DAYS &&
      causes.some((cause) => 'fact' in cause && cause.fact.startsWith(lead)),
  );
  if (!wasSaid) state.log[last.decision]!.causes.push({ fact: `${lead}${why}.` });
}

/** Whether a town still has fewer buildings than were planned for it at home. */
function isFirstTown({ ship, structures }: ColonyState): boolean {
  if (!ship) return false;
  const planned = Object.values(ship.plan).reduce((sum, count) => sum + count, 0);
  return structures.filter(({ status }) => status !== 'ruined').length < planned;
}

/**
 * Keeps the times in which nobody builds, when a council would and the wall panels are gone. The
 * log tells of the first one, and of each that has another cause than the one before. `next` is
 * what the council wants most.
 */
export function noteNoPanels(context: ColonyContext, next: StructureKind | undefined): void {
  const { state } = context;
  const { ship, projects, stocks, clock } = state;
  if (!ship) return;
  const last = ship.halts.at(-1);
  if (projects.length > 0) {
    if (last?.until === null) last.until = clock.day;
    return;
  }
  if (last?.until === null || !next || !isFirstTown(state)) return;
  const needed = materialFor(context, next);
  if (stocks.material - (mayUseKeptPanels(next) ? 0 : panelsKept(context)) >= needed) return;
  const why = whyNoPanels(state);
  ship.halts.push({ from: clock.day, until: null, kind: next, needed, why });
  if (last?.why === why) return;
  const label = STRUCTURE_TYPES[next].label.toLowerCase();
  const inTonnes = (kilograms: number): number => Math.round(kilograms / 1000);
  record(state, {
    kind: 'milestone',
    weight: 0,
    text: 'Nobody can build now. There are not enough wall panels.',
    causes: [
      causeOfHalt(state, why),
      {
        fact: `The council would like ${/^[aeiou]/.test(label) ? 'an' : 'a'} ${label} most. It takes ${inTonnes(needed)} tonnes of panels, and ${inTonnes(stocks.material)} are there. Something smaller may come first.`,
      },
    ],
  });
}

/** Days after a time without panels in which a council still wants another foundry (invented). */
const REMEMBERED_DAYS = 90;
/** How much more another foundry weighs then. It pays for its own panels in 50 days. */
export const NO_PANELS = 2.5;

/** Whether hands lie idle in the first town because its foundry casts too little. */
export function isSlowedByPanels(state: ColonyState): boolean {
  const last = state.ship?.halts.at(-1);
  if (!last || last.why !== 'slow' || !isFirstTown(state)) return false;
  return (last.until ?? state.clock.day) > state.clock.day - REMEMBERED_DAYS;
}

/** What became of the foundry that should cast new panels. */
function whyNoPanels(state: ColonyState): Halt['why'] {
  if (structuresOf(state, 'foundry').length > 0) return 'slow';
  return standing(state, 'foundry').length > 0 ? 'broken' : 'no foundry';
}

function causeOfHalt(state: ColonyState, why: Halt['why']): EventCause {
  if (why === 'slow')
    return { fact: 'The foundry casts new ones every day, but slower than people build.' };
  const event = structuresOf(state, 'foundry', 'broken').at(-1)?.brokenBy ?? null;
  return event === null ? { fact: 'There is no foundry here yet that casts new ones.' } : { event };
}

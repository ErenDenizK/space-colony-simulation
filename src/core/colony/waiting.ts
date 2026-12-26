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
import { materialFor, record, spokenDays, standing, structuresOf } from './colony.ts';
import { HOUSE_CAPACITY, STRUCTURE_TYPES } from './content.ts';
import { filtersLast, shipBeds } from './home-ship.ts';
import {
  DAYS_PER_YEAR,
  STEP_DAYS,
  type ColonyContext,
  type ColonyState,
  type EventCause,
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
 * Weighs what lies in store against the time that it takes to replace it. What lasts long can
 * wait, and homes cannot once the filters aboard would run out before the last house is built.
 */
export function urgencyIn(state: ColonyState, stores: Stores, foodTargetDays: number): Urgency {
  const { ship } = state;
  if (!ship) return { food: 1, parts: 1, electronics: 1, walls: 1, homes: 1 };
  const press = (lead: number, lasts: number): number =>
    clamp(lead / Math.max(1, lasts), CAN_WAIT, 1);
  return {
    food: press(Math.max(LEAD.food, foodTargetDays), stores.food),
    parts: press(LEAD.parts, stores.parts),
    electronics: press(LEAD.electronics, stores.electronics),
    walls: press(HOUSES_AHEAD, state.stocks.material / HOUSE_PANELS),
    homes: pressForHomes(state, ship),
  };
}

function pressForHomes(state: ColonyState, ship: HomeShip): number {
  if (ship.aboard === 0) return 1;
  if (shipBeds(state) === 0) return CANNOT_WAIT;
  const handsPerDay = Math.max(1, state.labor.spare / STEP_DAYS);
  const work = (ship.aboard / HOUSE_CAPACITY) * STRUCTURE_TYPES.house.labor;
  return clamp((SPARE_DAYS + work / handsPerDay) / filtersLast(state), CAN_WAIT, CANNOT_WAIT);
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

/** Why something can wait, up to the comma, or null when nothing in store says so. */
function whyItCanWait(context: ColonyContext, kind: StructureKind, stores: Stores): string | null {
  const { state } = context;
  if (kind === 'foundry') {
    const houses = Math.floor(state.stocks.material / materialFor(context, 'house'));
    return houses >= ENOUGH_HOUSES ? `There are wall panels for ${houses} more houses` : null;
  }
  if (kind === 'house') {
    const days = filtersLast(state);
    if (shipBeds(state) === 0 || days < ENOUGH_DAYS) return null;
    return `The air filters aboard last another ${spoken(days)}`;
  }
  const [store, words] = FILLS[kind] ?? [];
  if (!store || stores[store] < ENOUGH_DAYS) return null;
  return `There ${words} for ${spoken(stores[store])}`;
}

/**
 * Keeps what a meeting wanted next and put off, with every decision that it made. If what is in
 * store explains why that can wait, the last of these decisions says so.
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
  const which = second.have > 0 ? 'another' : second.kind === 'foundry' ? 'a new' : 'the first';
  state.log[last.decision]!.causes.push({ fact: `${why}, so ${which} ${label} can wait.` });
}

/** Whether a town still has fewer buildings than were planned for it at home. */
function isFirstTown({ ship, structures }: ColonyState): boolean {
  if (!ship) return false;
  const planned = Object.values(ship.plan).reduce((sum, count) => sum + count, 0);
  return structures.filter(({ status }) => status !== 'ruined').length < planned;
}

/**
 * Says why nobody builds, when a council would and the wall panels are gone. It is said once for
 * each time in which all sites are closed. `next` is what the council would build first.
 */
export function noteNoPanels(context: ColonyContext, next: StructureKind | undefined): void {
  const { state } = context;
  const { ship, projects, stocks } = state;
  if (!ship) return;
  if (projects.length > 0) ship.waits = null;
  if (projects.length > 0 || ship.waits !== null || !next || !isFirstTown(state)) return;
  const needed = materialFor(context, next);
  if (stocks.material >= needed) return;
  const inTonnes = (kilograms: number): string => `${Math.round(kilograms / 1000)}`;
  const label = STRUCTURE_TYPES[next].label.toLowerCase();
  ship.waits = record(state, {
    kind: 'milestone',
    weight: 0,
    text: 'Nobody can build now. There are not enough wall panels.',
    causes: [
      ...whyNoPanels(state),
      {
        fact: `The next building should be ${/^[aeiou]/.test(label) ? 'an' : 'a'} ${label}. It takes ${inTonnes(needed)} tonnes of panels, and ${inTonnes(stocks.material)} are there.`,
      },
    ],
  });
}

/** What became of the foundry that should cast them. */
function whyNoPanels(state: ColonyState): EventCause[] {
  if (structuresOf(state, 'foundry').length > 0)
    return [{ fact: 'The foundry casts new ones every day, but slower than people build.' }];
  const broken = structuresOf(state, 'foundry', 'broken').at(-1);
  if (broken && broken.brokenBy !== null) return [{ event: broken.brokenBy }];
  return [{ fact: 'There is no foundry here yet that casts new ones.' }];
}

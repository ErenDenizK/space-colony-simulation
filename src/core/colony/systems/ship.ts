/**
 * The ship as everybody's first home: how long its air still lasts, and what it held on each day.
 * It does nothing where the town stood on the day of the landing.
 */

import {
  countOf,
  currentHome,
  eventsOf,
  living,
  materialFor,
  record,
  spokenDays,
} from '../colony.ts';
import { FUEL_LASTS } from '../fuel.ts';
import { filtersLast, shipBeds } from '../home-ship.ts';
import {
  STEP_DAYS,
  type ColonyContext,
  type ColonyState,
  type ColonySystem,
  type HomeShip,
} from '../types.ts';

/** People hear of the end of their beds this many days before it comes (invented). */
const NOTICE_DAYS = 90;

/** Writes down a day aboard, unless nothing has changed since the last one. */
export function noteShipDay({ clock, ship }: ColonyState): void {
  if (!ship) return;
  const { aboard } = ship;
  const filterDays = Math.round(ship.filterDays);
  const holdTonnes = Math.round(ship.hold / 100) / 10;
  const last = ship.days.at(-1);
  if (last?.aboard === aboard && last.filterDays === filterDays && last.holdTonnes === holdTonnes)
    return;
  ship.days.push({ day: clock.day, aboard, filterDays, holdTonnes });
}

/** The first and the last crate are news. What is carried in between can be seen. */
function tellOfCrates(state: ColonyState, ship: HomeShip): void {
  const { unloading, days } = ship;
  const before = days.at(-1);
  if (unloading.length === 0 || !before || before.holdTonnes === 0) return;
  const from = unloading[0]!.from;
  if (days.length === 1) {
    record(state, {
      kind: 'milestone',
      weight: 0,
      text: 'The first crates come down the ramp of the ship.',
      causes: [
        {
          fact: `There are ${Math.round(before.holdTonnes)} tonnes of food, water, parts, and electronics in the hold. All of it has to be carried.`,
        },
      ],
      people: crewOf(ship),
    });
  }
  if (ship.hold > 0) return;
  const crew = crewOf(ship);
  record(state, {
    kind: 'milestone',
    weight: 1,
    text: 'The last crate leaves the ship. The hold is empty.',
    causes: [
      {
        fact: `${countOf(crew.length, 'person', 'people')} carried for ${spokenDays(state.clock.day - from)}, between other work.`,
      },
    ],
    people: crew,
  });
}

/** Everybody who has carried crates, the one who carried most first. */
function crewOf({ unloading }: HomeShip): number[] {
  const work = new Map<number, number>();
  for (const { person, days } of unloading) work.set(person, (work.get(person) ?? 0) + days);
  return [...work].sort((a, b) => b[1] - a[1] || a[0] - b[0]).map(([person]) => person);
}

/** Says ahead of time that the beds aboard will be gone while people still need them. */
function warn(state: ColonyState, ship: HomeShip): void {
  if (ship.warned !== null || ship.aboard === 0) return;
  const filters = filtersLast(state);
  const stays = ship.until - state.clock.day;
  if (Math.min(filters, stays) > NOTICE_DAYS) return;
  const people = countOf(ship.aboard, 'person still sleeps', 'people still sleep');
  ship.warned = record(state, {
    kind: 'milestone',
    weight: 2,
    text:
      filters <= stays
        ? `The air filters aboard will be used up in ${spokenDays(filters)}. ${people} there.`
        : `In ${spokenDays(stays)}, nobody can live aboard the ship anymore. ${people} there.`,
    causes: [
      filters <= stays
        ? { fact: 'The ship brought filters for the first months. Nobody here can make new ones.' }
        : whyItEnds(state),
    ],
  });
}

function whyItEnds({ supply }: ColonyState): { fact: string } {
  return supply.nextShipDay === null && 'fact' in FUEL_LASTS
    ? { fact: FUEL_LASTS.fact }
    : { fact: 'The ship has to fly home when the next one is due.' };
}

/** The last night aboard: because the last one has a house now, or because the ship gives out. */
function tellOfTheEnd(context: ColonyContext, ship: HomeShip, before: number): void {
  const { state } = context;
  if (ship.ended !== null || before === 0) return;
  const hasNoBeds = shipBeds(state) === 0;
  if (ship.aboard > 0 && !hasNoBeds) return;
  const moved = eventsOf(state, 'moved').at(-1);
  if (ship.aboard === 0) {
    const last = moved?.day === state.clock.day ? moved.people : [];
    const name = last.length > 0 ? state.people[last.at(-1)!]!.name : null;
    ship.ended = record(state, {
      kind: 'milestone',
      weight: 2,
      text: `Nobody sleeps aboard the ship anymore.${name ? ` ${name} is the last to leave it.` : ''}`,
      causes: moved
        ? [{ event: moved.id }]
        : [{ fact: `Everybody has a bed in one of the houses.` }],
      people: last,
    });
    return;
  }
  ship.ended = record(state, {
    kind: 'milestone',
    weight: 2,
    text: `${ship.filterDays <= 0 ? 'The air filters aboard are used up' : 'The ship has to go dark'}. ${countOf(ship.aboard, 'person has', 'people have')} to move in with others.`,
    causes: [
      ...(ship.warned === null ? [] : [{ event: ship.warned }]),
      {
        fact:
          state.stocks.material < materialFor(context, 'house')
            ? 'There are no wall panels for another house. The foundry has to cast them first.'
            : 'There were not enough houses in time.',
      },
    ],
  });
}

export const shipSystem: ColonySystem = {
  id: 'ship',
  purpose: 'Lets people live in the ship that brought them, until its air is used up.',
  reads: ['clock', 'people', 'supply', 'stocks'],
  writes: ['ship', 'log'],
  step(context) {
    const { state } = context;
    const { ship } = state;
    if (!ship || (ship.ended !== null && ship.hold === 0)) return;
    tellOfCrates(state, ship);
    const before = ship.aboard;
    // Everybody who slept there in these ten days breathed through the filters.
    ship.filterDays = Math.max(0, ship.filterDays - before * STEP_DAYS);
    ship.aboard = living(state).filter((person) => currentHome(person) === null).length;
    warn(state, ship);
    tellOfTheEnd(context, ship, before);
    if (ship.ended !== null) ship.aboard = 0;
    noteShipDay(state);
  },
};

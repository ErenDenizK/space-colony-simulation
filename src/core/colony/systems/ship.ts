/**
 * The ship as everybody's first home: how long its air still lasts, and what it held on each day.
 * It does nothing where the town stood on the day of the landing.
 */

import {
  countOf,
  eventsOf,
  listOf,
  materialFor,
  record,
  spokenDays,
  structuresOf,
} from '../colony.ts';
import { FUEL_LASTS } from '../fuel.ts';
import { countHold, filtersLast, peopleAboard, shipBeds } from '../home-ship.ts';
import {
  DAYS_PER_YEAR,
  STEP_DAYS,
  type ColonyContext,
  type ColonyState,
  type ColonySystem,
  type EventCause,
  type HomeShip,
  type Person,
} from '../types.ts';
import { assignHomes } from './homes.ts';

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
          fact: `There are ${Math.round(before.holdTonnes)} tonnes of food, water, parts, electronics, and wall panels in the hold. All of it has to be carried.`,
        },
      ],
      people: crewOf(ship),
      trueDay: from,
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

/** Why nobody can live aboard any longer, once the ship gives out before its filters do. */
function whyItLeaves({ facts }: ColonyContext, { leaves }: HomeShip): EventCause {
  const { supply } = facts;
  if (leaves === 'fuel' || !supply) return FUEL_LASTS;
  const interval = spokenDays(supply.intervalYears * DAYS_PER_YEAR);
  return {
    fact: `The ship has to fly home while the way is open, and that is once in ${interval}.`,
  };
}

/** Says ahead of time that the beds aboard will be gone while people still need them. */
function warn(context: ColonyContext, ship: HomeShip): void {
  const { state } = context;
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
        : whyItLeaves(context, ship),
    ],
  });
}

/** What the end of the ship is called, for those who were still there and for everybody else. */
function howItEnds({ leaves, isOver }: HomeShip): string {
  if (!isOver) return 'The air filters aboard are used up';
  return leaves === 'home'
    ? 'The ship that brought them flies home'
    : 'The reactor of the ship has burned its fuel';
}

/**
 * Closes the ship while people still sleep there. They find a bed in the houses in the same
 * step, so that nobody is ever without a place while a house stands.
 */
function close(context: ColonyContext, ship: HomeShip, guests: readonly Person[]): void {
  const { state } = context;
  const hasPanels = state.stocks.material >= materialFor(context, 'house');
  const hasHouse = structuresOf(state, 'house').length > 0;
  ship.ended = record(state, {
    kind: 'milestone',
    weight: 2,
    text: `${howItEnds(ship)}. ${
      hasHouse
        ? `${countOf(guests.length, 'person has', 'people have')} to move in with others.`
        : `There is no house yet, and ${countOf(guests.length, 'person sleeps', 'people sleep')} between the machines.`
    }`,
    causes: [
      ...(ship.warned === null ? [] : [{ event: ship.warned }]),
      ...(ship.isOver ? [whyItLeaves(context, ship)] : []),
      {
        fact: hasPanels
          ? 'There were not enough houses in time.'
          : 'There are no wall panels for another house. The foundry has to cast them first.',
      },
    ],
    people: guests.map(({ id }) => id),
  });
  assignHomes(context, ship.ended);
}

/** The first night on which nobody sleeps aboard, because the last one has a house now. */
function tellOfTheLast(state: ColonyState, ship: HomeShip): void {
  const moved = eventsOf(state, 'moved').at(-1);
  const last = moved?.day === state.clock.day ? moved.people : [];
  const name = last.length > 0 ? state.people[last.at(-1)!]!.name : null;
  ship.ended = record(state, {
    kind: 'milestone',
    // Later on, a guest for a few weeks is no news for everybody.
    weight: state.log.some(({ text }) => text.startsWith(NOBODY)) ? 0 : 2,
    text: `${NOBODY}${name ? ` ${name} is the last to leave it.` : ''}`,
    causes: moved ? [{ event: moved.id }] : [{ fact: 'Everybody has a bed in one of the houses.' }],
    people: last,
  });
}

const NOBODY = 'Nobody sleeps aboard the ship anymore.';

/** Somebody sleeps aboard again, because a house broke or new people came. */
function tellOfReturn(state: ColonyState, ship: HomeShip, guests: readonly Person[]): void {
  const { day } = state.clock;
  const hasLanded = guests.some(({ arrivedDay, bornHere }) => !bornHere && arrivedDay === day);
  const ships = hasLanded ? eventsOf(state, 'ship-arrived').slice(-1) : [];
  const houses = guests.flatMap(({ homes }) => homes.findLast(({ house }) => house !== null) ?? []);
  const broken = new Set(houses.map(({ house }) => state.structures[house!]!.brokenBy));
  const who =
    guests.length > MOST_GUESTS
      ? countOf(guests.length, 'person', 'people')
      : listOf(guests.map(({ name }) => name));
  record(state, {
    kind: 'milestone',
    weight: 0,
    text: `${who} ${guests.length === 1 ? 'sleeps' : 'sleep'} aboard the ship for a while. There is no free bed in the houses.`,
    causes: [
      ...ships.map(({ id }) => ({ event: id })),
      ...[...broken].flatMap((event) => (event === null ? [] : [{ event }])),
    ],
    people: guests.map(({ id }) => id),
  });
  ship.ended = null;
  ship.warned = null;
}

/** Guests whom the log names one by one. */
const MOST_GUESTS = 5;

export const shipSystem: ColonySystem = {
  id: 'ship',
  purpose: 'Lets people live in the ship that brought them, until its air is used up.',
  reads: ['clock', 'people', 'supply', 'stocks', 'structures', 'ways'],
  writes: ['ship', 'people', 'log'],
  step(context) {
    const { state } = context;
    const { ship } = state;
    if (!ship) return;
    countHold(state);
    tellOfCrates(state, ship);
    const guests = peopleAboard(state);
    // Everybody who slept there in these ten days breathed through the filters.
    ship.filterDays = Math.max(0, ship.filterDays - ship.aboard * STEP_DAYS);
    if (!ship.isOver && state.clock.day >= ship.until) {
      ship.isOver = true;
      if (guests.length === 0)
        record(state, {
          kind: 'milestone',
          weight: 1,
          text: `${howItEnds(ship)}. Nobody lives in it anymore.`,
          causes: [whyItLeaves(context, ship)],
        });
    }
    if (guests.length > 0 && shipBeds(state) === 0) close(context, ship, guests);
    else if (guests.length === 0 && ship.aboard > 0) tellOfTheLast(state, ship);
    else if (guests.length > 0 && ship.ended !== null) tellOfReturn(state, ship, guests);
    ship.aboard = peopleAboard(state).length;
    warn(context, ship);
    noteShipDay(state);
  },
};

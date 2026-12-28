/** Ships from outside: what they bring, whom they take home, and when they stop coming. */

import { clamp, exp } from '../../math.ts';
import { shareAfterClimb } from '../../planet/neighbors.ts';
import type { PlanetFacts } from '../../planet/physics.ts';
import { chanceWithin } from '../../random.ts';
import { nitrogenTarget, yearsOfNitrogen } from '../air.ts';
import {
  ageYears,
  countOf,
  endLife,
  fate,
  isSpared,
  living,
  luck,
  move,
  recentEvents,
  record,
  spokenDays,
  standing,
} from '../colony.ts';
import { FOOD_USE, HOUSE_CAPACITY } from '../content.ts';
import {
  DAYS_PER_YEAR,
  STEP_DAYS,
  type ColonyContext,
  type ColonySystem,
  type EventCause,
  type Person,
  type Shipment,
  type Stocks,
} from '../types.ts';
import { tellWhoStays, whoGoes, whyTheFirstGoes } from './ties.ts';
import { YOURS } from '../events.ts';
import { yearlyUpkeep } from './industry.ts';
import { WORKING_AGE } from './labor.ts';
import { bestGenerator, missingBackup } from './planner.ts';
import { addPerson, scarcestTrade } from './population.ts';
import { landShipment, loadShip, sayCrafts, whyThis } from './shipment.ts';

const REACTOR_KIT_KILOGRAMS = 10_500;
const PASSENGER_KILOGRAMS = 1_200;
/** How far beyond its seats a ship is filled when everyone wants to leave. */
const CROWDING = 1.25;
/** About one landing in twenty fails. Mars has seen worse; near-future ships should do better. */
const LANDING_LOSS = 0.045;

/**
 * Share of a ship's cargo that reaches the ground, relative to Mars.
 *
 * Strong gravity turns cargo into fuel for the landing. Invented, but the
 * direction follows from the rocket equation. Moons cost more, because their giant pulls as well.
 */
export function landedShare({
  gravity,
  giant,
  escapeVelocityKms,
  surfacePressureBar,
}: PlanetFacts): number {
  return (
    clamp(exp(-(gravity - 3.7) / 20), 0.3, 1.15) *
    shareAfterClimb(giant, escapeVelocityKms, surfacePressureBar)
  );
}

/** Ships fly when the orbits allow it, so a missed window costs a whole turn. */
function scheduleNext(context: ColonyContext): void {
  const { state, experiment, facts } = context;
  const { supply } = state;
  const interval = facts.supply?.intervalDays ?? Infinity;
  do supply.window += 1;
  while (supply.unsent.includes(supply.window));
  supply.unsent = supply.unsent.filter((window) => window > supply.window);
  if (supply.last !== null && supply.window > supply.last) {
    supply.nextShipDay = null;
    return;
  }
  const early = fate(experiment, 'ship-delay', supply.window).between(-0.03, 0.05);
  supply.nextShipDay = Math.max(state.clock.day + 20, (supply.window + early) * interval);
}

/** The day on which the ship for a window leaves home. It is on its way for a part of a year, or years. */
export function departureDay({ facts }: ColonyContext, window: number): number {
  return facts.supply ? window * facts.supply.intervalDays - facts.supply.flightDays : Infinity;
}

/** How a cut or the end of the program is told, with the ships that nobody can call back. */
function describeCut(forGood: boolean, missed: number, underWay: number): string {
  if (forGood) {
    if (underWay === 0) return 'The program ends. No more ships will come.';
    return underWay === 1
      ? 'The program ends. One ship is still on its way. It is the last.'
      : `The program ends. ${underWay} ships are still on their way. They are the last.`;
  }
  const cut = 'The money for ships is cut.';
  if (underWay === 0) {
    return missed === 1
      ? `${cut} The next ship will not come.`
      : `${cut} The next ${missed} ships will not come.`;
  }
  const still =
    underWay === 1
      ? 'The ship that is on its way will still land.'
      : `The ${underWay} ships that are on their way will still land.`;
  const then = missed === 1 ? 'The one after that' : `The next ${missed} after that`;
  return `${cut} ${still} ${then} will not come.`;
}

/**
 * Stops ships at home, and returns how many are on their way. Money cannot call back a ship that
 * has left, so this begins with the first window whose ship has not. With `missed` infinite, no
 * other ship ever leaves.
 */
function cutShips(context: ColonyContext, missed: number): number {
  const { state } = context;
  const { supply } = state;
  let window = supply.window;
  let underWay = 0;
  for (; departureDay(context, window) <= state.clock.day; window += 1)
    if (!supply.unsent.includes(window)) underWay += 1;
  if (missed === Infinity) supply.last = window - 1;
  else
    for (let left = missed; left > 0; window += 1) {
      if (supply.unsent.includes(window)) continue;
      supply.unsent.push(window);
      left -= 1;
    }
  if (underWay === 0) {
    supply.window -= 1;
    scheduleNext(context);
  }
  return underWay;
}

/** A visitor takes the next ship away, on its way here or before it has left. */
export function loseNextShip(context: ColonyContext): void {
  const { state } = context;
  const { supply } = state;
  if (supply.nextShipDay === null) return;
  const flies = departureDay(context, supply.window) <= state.clock.day;
  supply.trouble = record(state, {
    kind: 'ship-lost',
    weight: 2,
    text: flies
      ? 'The ship that is on its way falls silent. It will never land.'
      : 'The next ship burns at home before it can leave.',
    causes: [{ fact: YOURS }],
  });
  scheduleNext(context);
}

function updateSupport(context: ColonyContext): void {
  const { state, experiment } = context;
  const { supply } = state;
  if (supply.nextShipDay === null || supply.last !== null) return;
  if (state.society.leaving !== null) return;
  const years = STEP_DAYS / DAYS_PER_YEAR;
  const mood = clamp(0.4 + 0.6 * state.society.morale, 0, 1);
  supply.support +=
    (mood - supply.support) * 0.12 * years +
    0.06 * Math.sqrt(years) * luck(context, 'support').normal();
  supply.support = clamp(supply.support, 0, 1);
  if (
    experiment.interventions.some(
      (item) => item.kind === 'keep-ships' && item.day <= state.clock.day,
    )
  )
    return;
  const rate = 0.016 + 0.1 * Math.max(0, 0.5 - supply.support);
  const random = luck(context, 'support-cut');
  if (isSpared(context) || !random.chance(chanceWithin(rate, STEP_DAYS))) return;
  const forGood = random.chance(0.22);
  const interval = context.facts.supply?.intervalYears ?? Infinity;
  const missed = Math.max(
    1,
    Math.round((random.between(1.2, 5) * clamp(interval, 0.7, 2)) / interval),
  );
  const causes: EventCause[] = [
    { fact: random.pick(['A recession at home.', 'A war at home.', 'An election at home.']) },
    // Troubles in the colony count only once they have cost it goodwill at home.
    ...(supply.support < 0.5 ? recentEvents(state, ['death', 'shortage', 'unrest'], 700, 1) : []),
  ];
  const underWay = cutShips(context, forGood ? Infinity : missed);
  supply.trouble = record(state, {
    kind: 'support-changed',
    weight: forGood ? 3 : 2,
    text: describeCut(forGood, missed, underWay),
    causes,
  });
  supply.support = 0.45;
}

/** What a colony gets out of an ordinary ship, in kilograms, and how many reactors. */
interface Pack {
  stocks: Required<Pick<Stocks, 'electronics' | 'food' | 'parts' | 'material' | 'nitrogen'>>;
  kits: number;
  /** Mass that is still free. */
  left: number;
}

/** Loads what the colony lacks most on the day on which somebody asks. */
function packFor(context: ColonyContext, capacity: number): Pack {
  const { state } = context;
  let left = capacity;
  const people = living(state).length;
  const upkeep = yearlyUpkeep(context);
  const years = Math.max(1, context.facts.supply?.intervalYears ?? 1);
  const load = (wanted: number): number => {
    const amount = clamp(wanted, 0, left);
    left -= amount;
    return amount;
  };
  const electronics = load(
    Math.max(
      0,
      upkeep.electronics * years * (1.1 + 1.2 * state.society.caution) +
        1_200 -
        state.stocks.electronics,
    ),
  );
  // Full rooms come before spare machines, but a ship cannot be all tanks.
  const thin = state.shortages.nitrogen !== undefined;
  const nitrogen =
    state.air.asked === null || (!thin && yearsOfNitrogen(context) === Infinity)
      ? 0
      : load(
          Math.min(capacity * (thin ? 0.45 : 0.3), nitrogenTarget(context) - state.stocks.nitrogen),
        );
  const food =
    state.society.rationing > 0 || state.stocks.food < people * FOOD_USE * 120
      ? load(people * FOOD_USE * 300 * 1.5)
      : 0;
  let kits = 0;
  const local = bestGenerator(context);
  const shortOfPower = state.power.generation < state.power.demand * 1.15;
  const reactors = standing(state, 'reactor').length;
  // Something that runs through a storm is worth its weight, if nothing local does.
  const backup =
    state.supply.reactorKits === 0 && missingBackup(context) > 0 && local === 'solar-field' ? 1 : 0;
  if (local === null || local === 'reactor' || shortOfPower || reactors > 0 || backup > 0) {
    const wantedKits = clamp(
      Math.ceil((state.power.demand * 1.3 - state.power.generation) / 140),
      local === null ? 1 : backup,
      3,
    );
    kits = Math.min(wantedKits, Math.floor(left / REACTOR_KIT_KILOGRAMS));
    left -= kits * REACTOR_KIT_KILOGRAMS;
  }
  // Ships come only as full as the colony needs. Nobody pays to land a heap of bolts.
  const parts = load(12_000 + upkeep.parts * years * 1.6 - state.stocks.parts);
  const material = load(Math.max(0, 50_000 - state.stocks.material));
  return { stocks: { electronics, food, parts, material, nitrogen }, kits, left };
}

/** Puts a pack into the stores, and says what it was. */
function unload(context: ColonyContext, { stocks, kits }: Pack, more: readonly string[]): string {
  const { state } = context;
  const { electronics, food, parts, nitrogen } = stocks;
  state.supply.reactorKits += kits;
  move(state, 'ship cargo', stocks);
  const items: string[] = [];
  if (parts > 500) items.push('spare parts');
  if (electronics > 100) items.push('electronics');
  if (nitrogen > 500) items.push('nitrogen');
  if (food > 0) items.push('food');
  if (kits > 0) items.push(kits === 1 ? 'a reactor' : `${kits} reactors`);
  items.push(...more);
  if (items.length === 0) items.push('small things from home');
  return items.length === 1
    ? items.join('')
    : `${items.slice(0, -1).join(', ')} and ${items.at(-1)}`;
}

/**
 * Groups people into parties that travel together: partners and their children.
 * Children without living parents join another party, so that nobody small is left behind.
 * Parties with children come first.
 */
export function travelParties(context: ColonyContext, people: readonly Person[]): Person[][] {
  const { state } = context;
  const isAdult = (person: Person): boolean => ageYears(state, person) >= WORKING_AGE;
  const partyOf = new Map<number, Person[]>();
  const parties: Person[][] = [];
  for (const person of people) {
    if (!isAdult(person)) continue;
    const party = person.partner === null ? undefined : partyOf.get(person.partner);
    if (party) party.push(person);
    else parties.push([person]);
    partyOf.set(person.id, party ?? parties.at(-1)!);
  }
  let next = 0;
  for (const child of people) {
    if (isAdult(child)) continue;
    const parent = child.parents?.find((id) => partyOf.has(id));
    const party =
      parent === undefined ? parties[next++ % Math.max(1, parties.length)] : partyOf.get(parent);
    if (party) party.push(child);
    else parties.push([child]);
  }
  const children = (party: Person[]): number => party.filter((person) => !isAdult(person)).length;
  return parties.sort((a, b) => children(b) - children(a) || a[0]!.id - b[0]!.id);
}

/** A colony that wanted to leave for want of spares looks at what the ship has brought. */
function thinkAgain(context: ColonyContext, ship: number): void {
  const { state } = context;
  const { leaving, morale } = state.society;
  if (leaving === null || morale < 0.3) return;
  const grounds = state.log[leaving]!.causes.flatMap((cause) =>
    'event' in cause ? [state.log[cause.event]?.shortage] : [],
  );
  if (!grounds.includes('parts') && !grounds.includes('electronics')) return;
  const { parts, electronics, ...others } = state.shortages;
  if (Object.keys(others).length > 0) return;
  const upkeep = yearlyUpkeep(context);
  const cured =
    (!parts || state.stocks.parts > upkeep.parts) &&
    (!electronics || state.stocks.electronics > upkeep.electronics);
  if (!cured) return;
  state.society.leaving = null;
  record(state, {
    kind: 'decision',
    weight: 2,
    text: 'With new spares in the stores, the colony votes again, and stays.',
    causes: [{ event: ship }, { event: leaving }],
  });
}

/** Seats on a ship that can also carry freight instead: one for each tonne. */
function seatsOf(capacity: number): number {
  return Math.max(12, capacity / 1000);
}

/** How many people one ship takes home when everyone wants to leave. */
export function roomForAll(context: ColonyContext): number {
  const { supplyCargoTonnes } = context.experiment.planet.parameters;
  const capacity = supplyCargoTonnes * 1000 * landedShare(context.facts);
  return Math.floor(seatsOf(capacity) * CROWDING);
}

function takeLeavers(context: ColonyContext, seats: number, ship: number): number {
  const { state } = context;
  const here = living(state);
  const everyone = state.society.leaving !== null;
  // On the last voyage people sit on the floor before anyone is told to stay.
  const room = everyone ? seats * CROWDING : Math.min(seats, 12);
  const leavers: Person[] = [];
  const parties = travelParties(context, here);
  const going = everyone ? parties : whoGoes(context, parties);
  for (const party of going) if (leavers.length + party.length <= room) leavers.push(...party);
  if (!everyone) tellWhoStays(context, parties, leavers, ship);
  if (leavers.length === 0) return 0;
  const rest = here.length - leavers.length;
  const first = everyone ? null : whyTheFirstGoes(state, leavers);
  const event = record(state, {
    kind: 'departure',
    weight: rest === 0 ? 3 : leavers.length > 5 ? 2 : 1,
    text:
      rest === 0
        ? 'The last people board the ship and leave.'
        : first
          ? first.text
          : `${countOf(leavers.length, 'person', 'people')} ${leavers.length === 1 ? 'goes' : 'go'} home.` +
            (!everyone
              ? ''
              : state.supply.nextShipDay === null
                ? ` ${countOf(rest, 'person', 'people')} must stay, because no other ship will come.`
                : ` ${countOf(rest, 'person', 'people')} must wait for the next ship.`),
    causes: [
      ...(state.society.leaving === null ? [] : [{ event: state.society.leaving }]),
      ...(first ? first.causes : []),
      { event: ship },
      ...(everyone ? [] : [{ fact: 'They had lost faith in the place.' }]),
      ...(everyone && rest > 0
        ? [{ fact: `The ship has room for ${Math.floor(room)}. Families with children go first.` }]
        : []),
    ],
    people: leavers.map((person) => person.id),
  });
  for (const person of leavers) endLife(context, person, 'left', null, event);
  return leavers.length;
}

/** How many newcomers there are beds, will, and room for on the day on which somebody asks. */
function seatsFor(context: ColonyContext, capacity: number): number {
  const { state } = context;
  if (state.society.leaving !== null) return 0;
  const beds = standing(state, 'house').length * HOUSE_CAPACITY - living(state).length;
  const { ambition, caution } = state.society.council;
  // A careful council asks for fewer people than it could house.
  const wish = (3 + 14 * ambition + living(state).length * 0.04) * (1.15 - 0.35 * caution);
  return Math.floor(
    Math.min(
      Math.max(0, beds),
      wish * state.supply.support * 1.3,
      capacity / PASSENGER_KILOGRAMS / 3,
    ),
  );
}

function welcome(context: ColonyContext, seats: number): number {
  for (let i = 0; i < seats; i += 1) {
    const random = luck(context, 'passenger', context.state.counters.person);
    addPerson(context, {
      ageYears: random.between(24, 42),
      bornHere: false,
      occupation: scarcestTrade(context),
      skill: random.between(0.5, 0.95),
    });
  }
  return seats;
}

/**
 * On the day on which a ship leaves, somebody at home decides what is in it. They know the colony
 * as it is on that day, and not as it will be when the ship lands.
 */
function loadAtHome(context: ColonyContext): void {
  const { state, facts, experiment } = context;
  const { load, supply } = state;
  if (!load || supply.nextShipDay === null) return;
  const capacity = experiment.planet.parameters.supplyCargoTonnes * 1000 * landedShare(facts);
  const last = supply.last ?? Infinity;
  // What was lost, or stayed at home after all, never lands.
  load.sent = load.sent.filter(({ window }) => window >= supply.window);
  for (let { window } = supply; window <= last; window += 1) {
    if (departureDay(context, window) > state.clock.day) return;
    if (supply.unsent.includes(window) || load.sent.some((one) => one.window === window)) continue;
    load.sent.push(pack(context, window, capacity));
  }
}

function pack(context: ColonyContext, window: number, capacity: number): Shipment {
  return loadShip(context, window, capacity, () => {
    const seats = seatsFor(context, capacity);
    return { seats, ...packFor(context, capacity - seats * PASSENGER_KILOGRAMS) };
  });
}

/** The load of the ship that lands now. A ship of a visitor's own is loaded on the day itself. */
function takeShipment(
  context: ColonyContext,
  capacity: number,
  isOrdered: boolean,
): Shipment | null {
  const { load } = context.state;
  if (!load) return null;
  return (isOrdered ? undefined : load.sent.shift()) ?? pack(context, -1, capacity);
}

/** Lands an ordinary ship, or loses it on the way down. A visitor's own ship left just now. */
export function receiveShip(context: ColonyContext, left = context.state.clock.day): void {
  const { state, experiment } = context;
  const capacity =
    experiment.planet.parameters.supplyCargoTonnes * 1000 * landedShare(context.facts);
  const random = luck(context, 'landing');
  const ordered = left === state.clock.day;
  const { trouble } = state.supply;
  // A ship that was already on its way when the money was cut ends no trouble.
  const cut = trouble !== null && state.log[trouble]!.kind === 'support-changed';
  const old = cut && state.log[trouble]!.day >= left;
  const waited = cut && !old;
  const sent = takeShipment(context, capacity, ordered);
  if (!ordered && !isSpared(context) && random.chance(LANDING_LOSS)) {
    const lost = record(state, {
      kind: 'ship-lost',
      weight: 2,
      text: 'The supply ship is lost on the way down, with everything on board.',
      causes: [{ fact: 'About one landing in twenty fails.' }],
    });
    if (!old) state.supply.trouble = lost;
    return;
  }
  const seats = sent ? sent.people : welcome(context, seatsFor(context, capacity));
  const cargo = sent
    ? landShipment(context, sent)
    : unload(context, packFor(context, capacity - seats * PASSENGER_KILOGRAMS), []);
  state.supply.shipsArrived += 1;
  const event = record(state, {
    kind: 'ship-arrived',
    weight: 1,
    text:
      seats > 0
        ? `A ship lands with ${cargo}, and ${countOf(seats, 'newcomer')}${sent ? sayCrafts(sent.crafts) : ''}.`
        : `A ship lands with ${cargo}.`,
    causes: ordered
      ? [{ fact: 'You sent this ship.' }]
      : sent && !waited
        ? whyThis(context, sent)
        : waited
          ? [{ event: trouble }, { fact: 'The delayed ship has come at last.' }]
          : [
              {
                fact: `Ships come every ${spokenDays(context.facts.supply?.intervalDays ?? 0)}.`,
              },
            ],
  });
  if (!old) state.supply.trouble = null;
  thinkAgain(context, event);
  takeLeavers(context, seatsOf(capacity), event);
}

export const supplySystem: ColonySystem = {
  id: 'supply',
  purpose: 'Brings cargo and people from outside, for as long as someone there cares.',
  reads: [
    'clock',
    'structures',
    'power',
    'labor',
    'environment',
    'site',
    'air',
    'shortages',
    'projects',
    'ties',
  ],
  writes: ['supply', 'load', 'people', 'counters', 'stocks', 'flows', 'society', 'log'],
  step(context) {
    const { state } = context;
    if (living(state).length === 0) return;
    updateSupport(context);
    loadAtHome(context);
    if (state.supply.nextShipDay === null || state.clock.day < state.supply.nextShipDay) return;
    const left = departureDay(context, state.supply.window);
    scheduleNext(context);
    receiveShip(context, left);
  },
};

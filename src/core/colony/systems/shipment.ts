/**
 * What a later ship carries. It is loaded on the day on which it leaves home, months before it
 * lands, so it answers a question that the colony had then.
 *
 * The colony asks by radio for what it lacks. A visitor who loads a ship decides in its place.
 */

import { CRATE_TYPES, countCrates, sayCrates } from '../cargo.ts';
import { CAN, CRAFTS, TRADE_OF } from '../candidates.ts';
import { listOf, living, luck, move, record, spokenDays } from '../colony.ts';
import { hasCraft } from '../crafts.ts';
import { openCrate } from '../loading.ts';
import {
  STEP_DAYS,
  type ColonyContext,
  type Crate,
  type Craft,
  type EventCause,
  type Intervention,
  type Shipment,
} from '../types.ts';
import { addPerson, scarcestTrade } from './population.ts';

const PASSENGER_KILOGRAMS = 1_200;
/**
 * What a colony gets of the things that only home can give, for one asking (invented). Other
 * worlds ask as well, and those who can do such things are rare at home, too.
 */
const CRATES_FOR_ONE_ASKING = 1;
const CRAFTS_ON_A_SHIP = 1;

type Order = Extract<Intervention, { kind: 'load-ship' }>;

/** What a visitor put aboard since the last ship left, or undefined. */
function orderFor({ experiment, state }: ColonyContext): Order | undefined {
  const { day } = state.clock;
  const last = state.load!.sent.at(-1)?.left ?? -Infinity;
  const used = Math.max(last, state.load!.lastLeft ?? -Infinity);
  return experiment.interventions.findLast(
    (item): item is Order => item.kind === 'load-ship' && item.day <= day && item.day > used,
  );
}

/** What the colony asks for beside its usual stores: whoever and whatever only home can give. */
function askFor(context: ColonyContext, room: number): { crates: Crate[]; crafts: Craft[] } {
  const { state, facts } = context;
  const load = state.load!;
  const crates: Crate[] = [];
  const ask = (crate: Crate): void => {
    const { kilograms } = CRATE_TYPES[crate];
    if (kilograms > room || crates.length >= CRATES_FOR_ONE_ASKING) return;
    crates.push(crate);
  };
  const people = living(state).length;
  if (load.medicine < people * 3) ask('medicine');
  if (load.seedLines < 1) ask('seed-vault');
  if (load.barred.workshop !== undefined) ask('machine-tools');
  if (load.barred['heat-well'] !== undefined && load.sets.bits < 1) ask('drill');
  if (load.barred['electronics-works'] !== undefined && load.sets.chips < 1) ask('chip-line');
  const crafts = CRAFTS.filter(
    (craft) => !hasCraft(state, craft) && (craft !== 'wells' || facts.site.kind === 'ground'),
  ).slice(0, CRAFTS_ON_A_SHIP);
  return { crates, crafts };
}

/** Fills a ship on the day on which it leaves. `usual` says what the stores lack. */
export function loadShip(
  context: ColonyContext,
  window: number,
  capacity: number,
  usual: () => {
    seats: number;
    stocks: Shipment['stocks'];
    kits: number;
    left: number;
  },
): Shipment {
  const { state } = context;
  const base = { window, left: state.clock.day };
  const order = orderFor(context);
  state.load!.lastLeft = state.clock.day;
  if (order) {
    const people = order.people + order.crafts.length;
    let room = capacity - people * PASSENGER_KILOGRAMS;
    const crates: Shipment['crates'] = {};
    for (const [crate, count] of Object.entries(countCrates(order.crates)) as [Crate, number][])
      for (let i = 0; i < count && CRATE_TYPES[crate].kilograms <= room; i += 1) {
        room -= CRATE_TYPES[crate].kilograms;
        crates[crate] = (crates[crate] ?? 0) + 1;
      }
    return { ...base, people, crafts: order.crafts, stocks: {}, crates, yours: true };
  }
  const { seats, stocks, kits, left } = usual();
  const { crates, crafts } = askFor(context, left);
  const counts = countCrates(crates.map((crate) => ({ crate, count: 1 })));
  if (kits > 0) counts.reactor = kits;
  // Somebody who can do what nobody there can comes even where beds are short.
  const people = Math.max(seats, crafts.length);
  return { ...base, people, crafts, stocks, crates: counts, yours: false };
}

/** Puts a shipment ashore, and says what it was. */
export function landShipment(context: ColonyContext, sent: Shipment): string {
  const { state } = context;
  const load = state.load!;
  move(state, 'ship cargo', sent.stocks);
  for (const [crate, count] of Object.entries(sent.crates) as [Crate, number][])
    for (let i = 0; i < count; i += 1) openCrate(context, load, crate);
  for (let i = 0; i < sent.people; i += 1) {
    const random = luck(context, 'passenger', state.counters.person);
    const craft = sent.crafts[i];
    const person = addPerson(context, {
      ageYears: craft ? random.between(28, 48) : random.between(24, 42),
      bornHere: false,
      occupation: craft ? TRADE_OF[craft] : scarcestTrade(context),
      skill: craft ? random.between(0.7, 0.95) : random.between(0.5, 0.95),
      ...(craft ? { craft } : {}),
    });
    if (craft) (load.known[craft] ??= []).push(person.id);
  }
  const { parts = 0, electronics = 0, nitrogen = 0, food = 0 } = sent.stocks;
  const items = [
    ...(parts > 500 ? ['spare parts'] : []),
    ...(electronics > 100 ? ['electronics'] : []),
    ...(nitrogen > 500 ? ['nitrogen'] : []),
    ...(food > 0 ? ['food'] : []),
    ...sayCrates(sent.crates),
  ];
  answer(context, sent);
  return items.length > 0 ? listOf(items) : 'small things from home';
}

/** Says that what was lost has come back, if the ship brought it. */
function answer(context: ColonyContext, { crafts }: Shipment): void {
  const { state } = context;
  const load = state.load!;
  for (const craft of crafts) {
    const lost = load.lost[craft];
    if (lost === undefined) continue;
    const person = state.people.findLast((one) => one.craft === craft && one.end === null);
    if (!person) continue;
    delete load.lost[craft];
    record(state, {
      kind: 'knowledge',
      weight: 1,
      text: `${person.name} steps off the ship, and somebody here can ${CAN[craft]} again.`,
      causes: [{ event: lost }],
      people: [person.id],
    });
  }
}

export function sayCrafts(crafts: readonly Craft[]): string {
  return crafts.length === 0
    ? ''
    : `. ${crafts.length === 1 ? 'One of them' : 'Two of them'} can ${listOf(crafts.map((craft) => CAN[craft]))}`;
}

/** Why just this is aboard: it was right on the day on which the ship left. */
export function whyThis({ state }: ColonyContext, { left, yours }: Shipment): EventCause[] {
  const ago = Math.max(STEP_DAYS, state.clock.day - left);
  return [
    {
      fact: yours
        ? `You loaded this ship ${spokenDays(ago)} ago.`
        : `It was loaded ${spokenDays(ago)} ago, with what they had asked for then.`,
    },
  ];
}

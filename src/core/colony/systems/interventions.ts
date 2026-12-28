/** Does what a visitor has changed about a run, on the day that they chose. */

import {
  countOf,
  endLife,
  isDue,
  living,
  luck,
  move,
  record,
  setStatus,
  structureName,
} from '../colony.ts';
import { airEscapes, nitrogenFor, nitrogenTarget } from '../air.ts';
import { isYours, YOURS } from '../events.ts';
import { countHold } from '../home-ship.ts';
import { keepWorn } from '../metal.ts';
import { breakStructure, tearWall } from '../trouble.ts';
import type { PlanetFacts } from '../../planet/physics.ts';
import {
  DAYS_PER_YEAR,
  type ColonyContext,
  type ColonySystem,
  type EventCause,
  type Intervention,
  type Person,
  type ShortageKind,
  type Structure,
  type StructureKind,
  type Undo,
} from '../types.ts';
import { yearlyUpkeep } from './industry.ts';
import { dailyNeeds } from './life-support.ts';
import { addPerson, scarcestTrade } from './population.ts';
import { departureDay, loseNextShip, receiveShip, travelParties } from './supply.ts';

/** Share of a load of spares that is electronics. The rest is metal and plastic. */
const ELECTRONICS_SHARE = 0.08;

function sendShip(
  context: ColonyContext,
  { people = 0, tonnes = 0, reactors = 0 }: Extract<Intervention, { kind: 'send-ship' }>,
): void {
  const { state } = context;
  for (let i = 0; i < people; i += 1) {
    const random = luck(context, 'volunteer', i);
    addPerson(context, {
      ageYears: random.between(24, 40),
      bornHere: false,
      occupation: scarcestTrade(context),
      skill: random.between(0.55, 0.95),
    });
  }
  if (tonnes > 0) {
    const electronics = tonnes * 1000 * ELECTRONICS_SHARE;
    move(state, 'ship cargo', { parts: tonnes * 1000 - electronics, electronics });
  }
  state.supply.reactorKits += reactors;
  state.supply.shipsArrived += 1;
  const crew = countOf(people, 'person', 'people');
  record(state, {
    kind: 'ship-arrived',
    weight: 3,
    text: reactors
      ? `A ship lands with ${reactors === 1 ? 'a reactor' : `${reactors} reactors`}.`
      : people === 0
        ? `A ship lands with ${tonnes} tonnes of spare parts and electronics.`
        : tonnes === 0
          ? `A ship lands with ${crew} and nothing else.`
          : `A ship lands with ${crew} and ${tonnes} tonnes of spares.`,
    causes: [{ fact: YOURS }],
  });
}

function sendHome(context: ColonyContext, share: number): void {
  const { state } = context;
  const here = living(state);
  const wanted = Math.round(here.length * share);
  const leavers: Person[] = [];
  // Whole families go, and chance decides which.
  const parties = travelParties(context, here)
    .map((party) => ({ party, turn: luck(context, 'who-goes', party[0]!.id).uniform() }))
    .sort((a, b) => a.turn - b.turn);
  for (const { party } of parties)
    if (leavers.length + party.length <= wanted) leavers.push(...party);
  if (leavers.length === 0) return;
  const event = record(state, {
    kind: 'departure',
    weight: 3,
    text: `${countOf(leavers.length, 'person', 'people')} ${leavers.length === 1 ? 'boards' : 'board'} a ship and ${leavers.length === 1 ? 'goes' : 'go'} home. ${here.length - leavers.length} stay.`,
    causes: [{ fact: YOURS }],
    people: leavers.map((person) => person.id),
  });
  for (const person of leavers) endLife(context, person, 'left', null, event);
}

function burnStores(context: ColonyContext): void {
  const { state } = context;
  const { parts, electronics } = state.stocks;
  const tonnes = Math.round((parts + electronics) / 1000);
  move(state, 'fire', { parts: -parts, electronics: -electronics });
  // Crates that nobody had carried out yet burn in the hold.
  countHold(state);
  // Where there is no ore, people search the ashes.
  keepWorn(context, parts);
  record(state, {
    kind: 'intervention',
    weight: 3,
    text: `A fire burns the stores, and ${tonnes > 1 ? `${tonnes} tonnes of` : 'all'} spare parts and electronics are gone.`,
    causes: [{ fact: YOURS }],
  });
}

function renew(context: ColonyContext, id: number): void {
  const { state } = context;
  const structure = state.structures[id];
  if (!structure || structure.status === 'ruined') return;
  structure.condition = 1;
  if (structure.status !== 'working') setStatus(state, structure, 'working');
  record(state, {
    kind: 'intervention',
    weight: 3,
    text: `${structureName(structure)} is replaced in time. It is as good as new.`,
    causes: [{ fact: YOURS }],
    structures: [id],
  });
}

function changeShips(context: ColonyContext, coming: boolean): void {
  const { state } = context;
  const { supply } = state;
  const wereDue = supply.nextShipDay !== null;
  if (!coming) supply.nextShipDay = null;
  else if (supply.nextShipDay !== null) {
    // Ships that were to stay at home after a cut leave after all.
    supply.last = null;
    supply.unsent = supply.unsent.filter(
      (window) => departureDay(context, window) <= state.clock.day,
    );
  }
  const event = record(state, {
    kind: 'intervention',
    weight: 3,
    text: coming
      ? 'The people at home promise to send ships for as long as anyone lives here.'
      : 'The program ends. No more ships will come.',
    causes: [{ fact: YOURS }],
  });
  // What the town lacks from now on leads back to this. Ships that had ended before do not.
  if (!coming && wereDue) supply.trouble = event;
}

/**
 * Undoes what no system can hold back. What wears out is as good as new, and what runs short is
 * there for one more year. Whatever else is undone does not happen, and `isUndone` asks for it
 * where it would. The log says nothing, because in that past there was nothing to tell.
 */
function undo(context: ColonyContext, { what, structures = [], shortage }: Undo): void {
  const { state } = context;
  if (what === 'worn-out')
    for (const id of structures) {
      const structure = state.structures[id];
      if (structure && structure.status !== 'ruined') structure.condition = 1;
    }
  if (what !== 'shortage') return;
  const upkeep = yearlyUpkeep(context);
  const needs = dailyNeeds(context);
  const { nitrogen } = state.stocks;
  const year: Partial<Record<ShortageKind, number>> = {
    parts: upkeep.parts,
    electronics: upkeep.electronics,
    food: needs.food * DAYS_PER_YEAR,
    water: needs.water * DAYS_PER_YEAR,
    oxygen: needs.oxygen * DAYS_PER_YEAR,
    nitrogen: Math.max(0, nitrogenTarget(context) - nitrogen),
  };
  const missing = shortage && year[shortage];
  if (missing) move(state, 'undone', { [shortage]: missing });
}

/** Shortages of something that lies in a store, so that more of it would have ended them. */
export const STORED: readonly ShortageKind[] = [
  'parts',
  'electronics',
  'food',
  'water',
  'oxygen',
  'nitrogen',
];

/** Everything that somebody could call a machine. */
export function isMachine({ kind }: Pick<Structure, 'kind'>): boolean {
  return kind !== 'house' && kind !== 'raft';
}

function breakMachine(context: ColonyContext, id: number | undefined): void {
  const { state } = context;
  const machines = state.structures.filter(
    (structure) =>
      structure.status === 'working' &&
      isMachine(structure) &&
      (id === undefined || structure.id === id),
  );
  if (machines.length === 0) return;
  const target = luck(context, 'sabotage').pick(machines);
  breakStructure(
    context,
    target,
    [{ fact: YOURS }],
    `Something inside ${target.kind.replace('-', ' ')} ${target.number} snaps.`,
    2,
  );
}

/** Whether a wall of this could tear and let air out. */
export function canTear(facts: PlanetFacts, { kind }: Pick<Structure, 'kind'>): boolean {
  return airEscapes(facts) && nitrogenFor(kind) > 0;
}

/** What a town needs more of when it has more people. */
const FOR_EACH_HEAD: ReadonlySet<StructureKind> = new Set([
  'house',
  'greenhouse',
  'water-plant',
  'oxygen-plant',
]);

/** For how long the council still answers what a visitor did. */
const ANSWERED_DAYS = 3 * DAYS_PER_YEAR;

/**
 * What a visitor destroyed or brought, if the council answers it with a building of this kind.
 * `left` is what stays above the reserve once it is paid for: less than the ship has brought
 * means that it could not have been built without the ship.
 */
export function answeredBy(
  { experiment, state }: ColonyContext,
  kind: StructureKind,
  left: { parts: number; electronics: number },
): EventCause[] {
  const { day } = state.clock;
  const reason = experiment.interventions.findLast((item) => {
    if (item.day > day || day - item.day > ANSWERED_DAYS) return false;
    if (item.kind === 'strike') return state.structures[item.structure]?.kind === kind;
    if (item.kind !== 'send-ship') return false;
    const { people = 0, tonnes = 0, reactors = 0 } = item;
    const electronics = tonnes * 1000 * ELECTRONICS_SHARE;
    return (
      (people > 0 && FOR_EACH_HEAD.has(kind)) ||
      (reactors > 0 && kind === 'reactor') ||
      (tonnes > 0 && (left.parts < tonnes * 1000 - electronics || left.electronics < electronics))
    );
  });
  const event = reason && state.log.find((one) => one.day === reason.day && isYours(one));
  return event ? [{ event: event.id }] : [];
}

export const interventionSystem: ColonySystem = {
  id: 'interventions',
  purpose: 'Does what a visitor has changed about the run.',
  reads: ['clock', 'people', 'structures', 'stocks', 'labor', 'rules', 'ties'],
  writes: [
    'people',
    'counters',
    'structures',
    'stocks',
    'flows',
    'supply',
    'society',
    'ship',
    'log',
  ],
  step(context) {
    if (living(context.state).length === 0) return;
    for (const item of context.experiment.interventions) {
      if (!isDue(context, item.day)) continue;
      switch (item.kind) {
        case 'send-ship': {
          const { people, tonnes, reactors } = item;
          if (people === undefined && tonnes === undefined && reactors === undefined)
            receiveShip(context);
          else sendShip(context, item);
          break;
        }
        case 'end-ships':
        case 'keep-ships':
          changeShips(context, item.kind === 'keep-ships');
          break;
        case 'send-home':
          sendHome(context, item.share);
          break;
        case 'burn-stores':
          burnStores(context);
          break;
        case 'renew':
          renew(context, item.structure);
          break;
        case 'break-machine':
          breakMachine(context, item.structure);
          break;
        case 'tear-wall': {
          const structure = context.state.structures[item.structure];
          if (structure?.status === 'working' && canTear(context.facts, structure))
            tearWall(context, structure, [{ fact: YOURS }]);
          break;
        }
        case 'lose-ship':
          loseNextShip(context);
          break;
        case 'undo':
          undo(context, item);
          break;
        // The systems that ask chance look for these themselves.
        case 'start-storm':
        case 'start-flare':
        case 'shake-ground':
        case 'strike':
        case 'start-outbreak':
        case 'spare':
        case 'other-luck':
      }
    }
  },
};

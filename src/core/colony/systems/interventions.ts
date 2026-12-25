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
import { keepWorn } from '../metal.ts';
import { breakStructure } from '../trouble.ts';
import type { ColonyContext, ColonySystem, Person } from '../types.ts';
import { addPerson, scarcestTrade } from './population.ts';
import { departureDay, receiveShip, travelParties } from './supply.ts';

/** The cause of everything that a visitor did. */
export const YOURS = 'You changed this.';
/** Share of a load of spares that is electronics. The rest is metal and plastic. */
const ELECTRONICS_SHARE = 0.08;

function sendShip(context: ColonyContext, people: number, tonnes: number): void {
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
  state.supply.shipsArrived += 1;
  const crew = countOf(people, 'person', 'people');
  record(state, {
    kind: 'ship-arrived',
    weight: 3,
    text:
      people === 0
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

function breakMachine(context: ColonyContext): void {
  const { state } = context;
  const machines = state.structures.filter(
    (structure) => structure.status === 'working' && structure.kind !== 'house',
  );
  if (machines.length === 0) return;
  const target = luck(context, 'sabotage').pick(machines);
  breakStructure(
    context,
    target,
    [{ fact: YOURS }],
    `Something inside ${target.kind.replace('-', ' ')} ${target.number} snaps.`,
  );
}

export const interventionSystem: ColonySystem = {
  id: 'interventions',
  purpose: 'Does what a visitor has changed about the run.',
  reads: ['clock', 'people', 'structures', 'stocks', 'labor', 'rules', 'ties'],
  writes: ['people', 'counters', 'structures', 'stocks', 'flows', 'supply', 'society', 'log'],
  step(context) {
    if (living(context.state).length === 0) return;
    for (const item of context.experiment.interventions) {
      if (!isDue(context, item.day)) continue;
      switch (item.kind) {
        case 'send-ship': {
          const { people, tonnes } = item;
          if (people === undefined && tonnes === undefined) receiveShip(context);
          else sendShip(context, people ?? 0, tonnes ?? 0);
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
          breakMachine(context);
          break;
        // The systems that ask chance look for these themselves.
        case 'start-storm':
        case 'spare':
        case 'other-luck':
      }
    }
  },
};

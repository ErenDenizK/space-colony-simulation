/** Follows how far the quarters of a town trust it to share, and what they do when they stop. */

import { clamp } from '../../math.ts';
import {
  countOf,
  endLife,
  eventsOf,
  listOf,
  living,
  luck,
  move,
  pluralOf,
  record,
  setStatus,
  standing,
  structuresOf,
} from '../colony.ts';
import { STRUCTURE_KINDS, STRUCTURE_TYPES } from '../content.ts';
import { LOCKED, inTurn, nameOfQuarter, quarterOf, quarterOfHouse, seatOf } from '../quarters.ts';
import { HOW_THEY_DIE } from '../words.ts';
import { grievances } from './society.ts';
import { travelParties } from './supply.ts';
import {
  DAYS_PER_YEAR,
  RESOURCES,
  STEP_DAYS,
  type ColonyContext,
  type ColonyState,
  type ColonySystem,
  type DeathCause,
  type EventCause,
  type Grievance,
  type Quarter,
  type Stocks,
  type Structure,
} from '../types.ts';

/** People take stock four times a year. */
const REVIEW_STEPS = 9;
const REVIEW_YEARS = (REVIEW_STEPS * STEP_DAYS) / DAYS_PER_YEAR;
/** Fewer people than this know each other and are no quarter. */
const FEWEST = 40;

/** Trust among strangers who have never been let down. */
const ORDINARY_TRUST = 0.8;
/** Years until most of a grudge is forgotten, once nothing feeds it. */
const FORGIVING_YEARS = 9;
/** Trust that is lost in one year of coming last, by what is missing. */
const COST: Record<Grievance, number> = { warmth: 1.5, repairs: 0.35, food: 4, sickness: 1.4 };
/** Below the first, people begin to talk. Below the second, they shut the gate. */
const TALK = 0.6;
const SHUT = 0.32;
const OPEN_AGAIN = 0.5;
/** Trust that is lost in every year behind a shut gate, because nobody meets any more. */
const APART = 0.03;
/** Chance per review that a council changes how it shares, once people talk. */
const LOTS_CHANCE = 0.03;
/** Years after which nobody draws lots any more, once nothing is short. */
const LOTS_LAST = 12;
/** After so many years behind the gate, some want to go for good. */
const YEARS_APART = 3;
const LEAVING_CHANCE = 0.1;
/** Mood below which a quarter wants to go home, and the chance per review that it votes. */
const HOPELESS = 0.34;
const HOME_CHANCE = 0.4;
/** How much worse than the town it has to feel for that. */
const LONELY = 0.05;

function capital(text: string): string {
  return `${text.charAt(0).toUpperCase()}${text.slice(1)}`;
}

/** Counts who lives where now. Quarters come and go with their people. */
function countPeople(state: ColonyState): void {
  const { town } = state;
  const counts = new Map<number, number>();
  for (const person of living(state)) {
    const id = quarterOf(state, person);
    if (id !== null) counts.set(id, (counts.get(id) ?? 0) + 1);
  }
  const enough = [...counts].filter(([, count]) => count >= FEWEST).sort((a, b) => a[0] - b[0]);
  if (enough.length < 2) {
    town.quarters = [];
    town.lots = null;
    return;
  }
  town.quarters = enough.map(([id, people]) => {
    const known = town.quarters.find((quarter) => quarter.id === id);
    if (known) return { ...known, people };
    return {
      id,
      people,
      trust: ORDINARY_TRUST,
      behind: { warmth: 0, repairs: 0, food: 0, sickness: 0 },
      warned: null,
      shut: null,
      leaving: null,
    };
  });
}

/** What a quarter holds against the town most. */
function mainGrievance(quarter: Quarter): Grievance {
  const kinds = Object.keys(COST) as Grievance[];
  return kinds.reduce((best, kind) =>
    quarter.behind[kind] * COST[kind] > quarter.behind[best] * COST[best] ? kind : best,
  );
}

/** The event behind a grievance: the last shortage or the last locked gate. */
function reasonOf(state: ColonyState, grievance: Grievance): EventCause[] {
  const scarce = grievance === 'repairs' ? 'parts' : grievance;
  const event =
    grievance === 'sickness'
      ? eventsOf(state, 'quarter').findLast(({ text }) => text.startsWith(LOCKED))
      : eventsOf(state, 'shortage').findLast(({ shortage }) => shortage === scarce);
  return event ? [{ event: event.id }] : [];
}

/** Houses that stood broken for more than two months in the last years, here and in the town. */
function longWaits(state: ColonyState, id: number, years: number): { here: number; all: number } {
  const since = state.clock.day - years * DAYS_PER_YEAR;
  let here = 0;
  let all = 0;
  for (const house of state.structures) {
    if (house.kind !== 'house') continue;
    house.timeline.forEach((change, i) => {
      if (change.status !== 'broken') return;
      const until = house.timeline[i + 1]?.day ?? state.clock.day;
      if (until < since || until - change.day <= 60) return;
      all += 1;
      if (quarterOfHouse(house) === id) here += 1;
    });
  }
  return { here, all };
}

const DEADLY: Record<Grievance, readonly DeathCause[]> = {
  repairs: ['decompression'],
  warmth: ['cold', 'heat'],
  food: ['hunger'],
  sickness: ['illness'],
};

/** Deaths of the last years that a quarter counts against the town, there and everywhere. */
function whoDied(
  state: ColonyState,
  id: number,
  grievance: Grievance,
  years: number,
): { here: number; all: number } {
  const since = state.clock.day - years * DAYS_PER_YEAR;
  let here = 0;
  let all = 0;
  for (const person of state.people) {
    if (!person.end || person.end.day < since) continue;
    if (!person.end.cause || !DEADLY[grievance].includes(person.end.cause)) continue;
    all += 1;
    if (quarterOf(state, person) === id) here += 1;
  }
  return { here, all };
}

/** What anyone in the town could count, as a reason for the log. */
function evidence(state: ColonyState, quarter: Quarter): EventCause[] {
  const facts: EventCause[] = [];
  const name = nameOfQuarter(quarter.id);
  const grievance = mainGrievance(quarter);
  const fair = (1.2 * quarter.people) / living(state).length;
  if (grievance === 'repairs') {
    const { here, all } = longWaits(state, quarter.id, 4);
    if (here > 1 && here / all > fair)
      facts.push({
        fact: `In four years, ${all} broken houses had to wait more than two months, and ${here} of them stand in ${name}.`,
      });
  } else {
    const { here, all } = whoDied(state, quarter.id, grievance, 4);
    if (here > 1 && here / all > fair)
      facts.push({
        fact: `Of ${all} people who died ${HOW_THEY_DIE[DEADLY[grievance][0]!]} in four years, ${here} lived there.`,
      });
  }
  const seat = seatOf(state);
  const first = inTurn(state)[0]?.id;
  if (seat !== null && seat === first && seat !== quarter.id)
    facts.push({ fact: `Whoever leads the council lives in ${nameOfQuarter(seat)}.` });
  facts.push({
    fact:
      grievance === 'sickness'
        ? 'The rest of the town was safer while the gate was locked.'
        : 'The lines and the stores begin in the middle, and it lies at their end.',
  });
  return facts;
}

/** Every one of these contains the words of its kind in `GRUDGES`. */
export const COMPLAINTS: Record<Grievance, (name: string) => string> = {
  repairs: (name) =>
    `Broken houses in ${name} wait longest for spares. People there say that they always come last.`,
  warmth: (name) =>
    `Whenever power is short, ${name} goes cold first. People there begin to count the nights.`,
  food: (name) =>
    `In the hunger, ${name} gets its share last. People there do not forget who ate before them.`,
  sickness: (name) => `The fever is over in ${name}, but nobody there forgets who locked the gate.`,
};

function complain(context: ColonyContext, quarter: Quarter): void {
  const { state } = context;
  const grievance = mainGrievance(quarter);
  quarter.warned = record(state, {
    kind: 'quarter',
    weight: 1,
    text: COMPLAINTS[grievance](nameOfQuarter(quarter.id)),
    causes: [...reasonOf(state, grievance), ...evidence(state, quarter)],
  });
}

function shutGate(context: ColonyContext, quarter: Quarter): void {
  const { state } = context;
  const name = nameOfQuarter(quarter.id);
  quarter.shut = record(state, {
    kind: 'quarter',
    weight: 2,
    text: `${capital(name)} shuts its gate. It keeps a share of what it makes, and fewer of its ${quarter.people} people work for the town.`,
    causes: [
      ...(quarter.warned === null ? [] : [{ event: quarter.warned }]),
      ...evidence(state, quarter),
    ],
  });
}

/** A council that listens lets chance decide who goes short. */
function considerLots(context: ColonyContext): void {
  const { state } = context;
  const { town, society } = state;
  const angry = town.quarters.filter(({ warned, shut }) => warned !== null || shut !== null);
  if (town.lots !== null) {
    const held = (state.clock.day - state.log[town.lots]!.day) / DAYS_PER_YEAR;
    // Nobody ends it out loud. It is forgotten when nothing has been short for a long time.
    if (Object.keys(state.shortages).length === 0 && angry.length === 0 && held > LOTS_LAST)
      town.lots = null;
    return;
  }
  if (angry.length === 0) return;
  // A careful leader sees where it leads, and one who lives there has seen it.
  const { caution, ambition } = society.council;
  const seat = seatOf(state);
  const near = angry.some(({ id }) => id === seat) ? 2 : 1;
  const chance = LOTS_CHANCE * near * clamp(1 + 1.5 * (caution - ambition), 0.2, 2);
  if (!luck(context, 'lots').chance(chance)) return;
  const { leader } = society.council;
  const who = leader === null ? 'The council' : `The council of ${state.people[leader]!.name}`;
  town.lots = record(state, {
    kind: 'quarter',
    weight: 1,
    text: `${who} lets the quarters draw lots. From now on, chance decides who goes short and whose gate is locked.`,
    causes: angry.map(({ warned, shut }) => ({ event: (shut ?? warned)! })),
    people: leader === null ? [] : [leader],
  });
}

function openGate(context: ColonyContext, quarter: Quarter): void {
  const { state } = context;
  record(state, {
    kind: 'quarter',
    weight: 2,
    text: `The gate of ${nameOfQuarter(quarter.id)} stands open again.`,
    causes: [
      ...(state.town.lots === null ? [] : [{ event: state.town.lots }]),
      { event: quarter.shut! },
    ],
  });
  quarter.shut = null;
  quarter.leaving = null;
}

/** Takes a fair share of the machines and the stores along, and leaves the houses dark. */
function moveOut(context: ColonyContext, quarter: Quarter): void {
  const { state, facts } = context;
  // Families go together, wherever a child has found a bed.
  const people = travelParties(context, living(state))
    .filter(([first]) => quarterOf(state, first!) === quarter.id)
    .flat();
  const share = people.length / living(state).length;
  const taken: Structure[] = [];
  for (const kind of STRUCTURE_KINDS) {
    if (kind === 'house') continue;
    const all = structuresOf(state, kind);
    taken.push(...all.slice(all.length - Math.floor(all.length * share)));
  }
  const houses = standing(state, 'house').filter((house) => quarterOfHouse(house) === quarter.id);
  const load: Partial<Stocks> = {};
  for (const resource of RESOURCES) load[resource] = -state.stocks[resource] * share;
  move(state, 'taken along', load);
  const names = (['greenhouse', 'reactor', 'workshop'] as const).flatMap((kind) => {
    const count = taken.filter((one) => one.kind === kind).length;
    const { label } = STRUCTURE_TYPES[kind];
    return count > 0 ? [countOf(count, label.toLowerCase(), pluralOf(label))] : [];
  });
  const goods = names.length > 0 ? `, with ${listOf(names)}` : '';
  const where = facts.site.kind === 'floating' ? 'on a platform of their own' : 'beyond the ridge';
  const event = record(state, {
    kind: 'departure',
    weight: 3,
    text: `The ${people.length} people of ${nameOfQuarter(quarter.id)} leave${goods}, to live ${where}. ${countOf(houses.length, 'house')} stay behind, dark.`,
    causes: [{ event: quarter.shut! }, ...evidence(state, quarter)],
    people: people.map(({ id }) => id),
    structures: [...houses, ...taken].map(({ id }) => id),
  });
  for (const person of people) endLife(context, person, 'left', null, event);
  for (const structure of [...houses, ...taken]) {
    setStatus(state, structure, 'ruined');
    structure.condition = 0;
    structure.repair = 0;
    structure.brokenBy = event;
  }
}

/** Where ships still come, a quarter that has lost hope packs up, even when the others have not. */
function considerHome(context: ColonyContext, quarter: Quarter): void {
  const { state } = context;
  if (state.supply.nextShipDay === null) {
    quarter.leaving = null;
    return;
  }
  const people = living(state).filter((person) => quarterOf(state, person) === quarter.id);
  const mood = people.reduce((sum, { morale }) => sum + morale, 0) / Math.max(1, people.length);
  const name = nameOfQuarter(quarter.id);
  if (quarter.leaving !== null) {
    if (mood < 0.5 || quarter.shut !== null) return;
    record(state, {
      kind: 'quarter',
      weight: 1,
      text: `The rest of ${name} unpacks and stays.`,
      causes: [{ event: quarter.leaving }],
    });
    quarter.leaving = null;
    return;
  }
  // When the whole town has lost hope, it votes together.
  if (mood > HOPELESS || state.society.morale - mood < LONELY) return;
  if (!luck(context, 'home', quarter.id).chance(HOME_CHANCE)) return;
  quarter.leaving = record(state, {
    kind: 'quarter',
    weight: 2,
    text: `${capital(name)} votes to go home. Its ${people.length} people will take the next ships.`,
    causes: [...(quarter.shut === null ? [] : [{ event: quarter.shut }]), ...grievances(context)],
  });
}

function considerLeaving(context: ColonyContext, quarter: Quarter): boolean {
  const { state } = context;
  const { town } = state;
  if (quarter.shut === null || quarter.leaving !== null || town.lots !== null) return false;
  const years = (state.clock.day - state.log[quarter.shut]!.day) / DAYS_PER_YEAR;
  if (years < YEARS_APART || quarter.trust > SHUT) return false;
  if (!luck(context, 'move out', quarter.id).chance(LEAVING_CHANCE)) return false;
  if (state.supply.nextShipDay !== null) {
    quarter.leaving = record(state, {
      kind: 'quarter',
      weight: 2,
      text: `The people of ${nameOfQuarter(quarter.id)} want to go home. They will take the next ships.`,
      causes: [{ event: quarter.shut }, ...evidence(state, quarter)],
    });
    return false;
  }
  // Too few cannot keep a reactor and a greenhouse running, and they know it.
  if (quarter.people < 60 || quarter.people > living(state).length * 0.6) return false;
  moveOut(context, quarter);
  return true;
}

function review(context: ColonyContext, quarter: Quarter): void {
  const { state } = context;
  const { town } = state;
  let lost = 0;
  for (const kind of Object.keys(COST) as Grievance[]) {
    lost += COST[kind] * quarter.behind[kind];
  }
  const apart = quarter.shut !== null && town.lots === null;
  const target = clamp(ORDINARY_TRUST - lost, 0, 1);
  quarter.trust += apart
    ? -APART * REVIEW_YEARS
    : (target - quarter.trust) * Math.min(1, REVIEW_YEARS / 0.8);
  quarter.trust = clamp(quarter.trust, 0, 1);
  for (const kind of Object.keys(COST) as Grievance[])
    quarter.behind[kind] *= 1 - REVIEW_YEARS / FORGIVING_YEARS;
  if (quarter.shut === null) {
    if (quarter.trust < TALK && quarter.warned === null) complain(context, quarter);
    if (quarter.trust < SHUT && quarter.warned !== null) shutGate(context, quarter);
    else if (quarter.trust > TALK + 0.1) quarter.warned = null;
  } else if (quarter.trust > OPEN_AGAIN) openGate(context, quarter);
}

export const quartersSystem: ColonySystem = {
  id: 'quarters',
  purpose: 'Follows how far the quarters of a town trust it to share what is scarce.',
  reads: ['clock', 'people', 'structures', 'society', 'supply', 'shortages', 'stocks'],
  writes: ['town', 'people', 'society', 'structures', 'stocks', 'flows', 'log'],
  step(context) {
    const { state } = context;
    if (state.clock.step % REVIEW_STEPS !== 0 || state.society.leaving !== null) return;
    countPeople(state);
    considerLots(context);
    for (const quarter of state.town.quarters) {
      review(context, quarter);
      considerHome(context, quarter);
      if (considerLeaving(context, quarter)) {
        countPeople(state);
        return;
      }
    }
  },
};

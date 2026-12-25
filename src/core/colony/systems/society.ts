/** Mood, memory, knowledge, unrest, and the decision to leave. */

import { clamp, exp, power } from '../../math.ts';
import { chanceWithin } from '../../random.ts';
import { holdElection } from './council.ts';
import { roomForAll } from './supply.ts';
import {
  currentHome,
  eventsOf,
  living,
  luck,
  record,
  recentEvents,
  structuresOf,
} from '../colony.ts';
import {
  DAYS_PER_YEAR,
  STEP_DAYS,
  type ColonyContext,
  type ColonyState,
  type ColonySystem,
  type EventCause,
  type Person,
  type ShortageKind,
} from '../types.ts';

/** People wait this long before they bring down the next council, in days. */
const STRIKE_GAP_DAYS = 900;

/**
 * The common hall: one room that holds the whole town.
 *
 * All three numbers are invented. A town that can stand in one room keeps its holidays, its
 * funerals, and its arguments in the open, so it bears a loss better. A town that has outgrown
 * its halls, or lost them, gets the smaller part of that.
 */
export const HALL_HOLDS = 120;
/** The smallest town that wants a hall, and keeps one while it shrinks. */
export const HALL_TOWN = 40;
/** How much being able to meet lifts the mood at rest. */
const HALL_MORALE = 0.05;
/** Share of grief that is left when the town can mourn together. */
const HALL_GRIEF = 0.75;

/** Share of the town that its working halls can gather at once, from 0 to 1. */
export function gathering(state: ColonyState, people: number): number {
  if (people === 0) return 0;
  return clamp((structuresOf(state, 'common-hall').length * HALL_HOLDS) / people, 0, 1);
}

const HARDSHIP: Record<ShortageKind, number> = {
  power: 0.25,
  oxygen: 0.9,
  nitrogen: 0.25,
  water: 0.6,
  food: 0.7,
  warmth: 0.8,
  housing: 0.35,
  parts: 0.18,
  electronics: 0.18,
  lift: 0.9,
};

const KNOWLEDGE_STEPS: readonly { level: number; text: string; lost: string }[] = [
  {
    level: 0.45,
    text: 'The workshops now copy most machines from the first landing.',
    lost: 'The workshops can no longer copy the machines from the first landing.',
  },
  {
    level: 0.65,
    text: 'The colony designs its own machines for this world.',
    lost: 'Nobody designs new machines any more. The drawings are there, but the makers are not.',
  },
  {
    level: 0.85,
    text: 'Engineers here know this world better than anyone back home.',
    lost: 'Much of what the engineers had learned about this world is forgotten.',
  },
];

/**
 * What a group of experts can hold between them. Few hands keep few crafts alive, as on
 * islands that were cut off (theoretical: the idea is debated, and the numbers are invented).
 */
function knowledgeKept(experts: number): number {
  return 0.35 + 0.65 * (1 - exp(-experts / 24));
}

function hardship(context: ColonyContext): number {
  let sum = 0;
  for (const [kind, shortage] of Object.entries(context.state.shortages)) {
    sum += HARDSHIP[kind as ShortageKind] * clamp(0.25 + shortage.depth, 0, 1);
  }
  return sum;
}

function updateMood(context: ColonyContext, people: readonly Person[]): void {
  const { state, facts } = context;
  const { society } = state;
  const met = gathering(state, people.length);
  const grief =
    clamp((society.recentLoss / people.length) * 2.2, 0, 0.55) * (1 - (1 - HALL_GRIEF) * met);
  society.recentLoss *= 1 - STEP_DAYS / 420;
  const load = hardship(context);
  const dark = facts.star === null ? 0.05 : 0;
  const alone = context.experiment.planet.parameters.supplyIntervalYears === 0 ? 0.03 : 0;
  // Whoever remembers full streets does not feel at home in empty ones.
  const since = state.clock.day - 20 * DAYS_PER_YEAR;
  const most = state.history.reduce(
    (best, sample) => (sample.day >= since ? Math.max(best, sample.population) : best),
    people.length,
  );
  const lost = 1 - people.length / most;
  const emptiness = 0.2 * lost * lost;
  const shared =
    0.68 +
    HALL_MORALE * met -
    load * 0.55 -
    grief -
    emptiness -
    0.18 * society.rationing -
    dark -
    alone;
  let total = 0;
  for (const person of people) {
    const bonds =
      (person.partner === null ? -0.02 : 0.05) + Math.min(person.children.length, 3) * 0.015;
    const home = currentHome(person) === null ? -0.12 : 0;
    const target = clamp(shared + bonds + home + person.temperament, 0, 1);
    person.morale += (target - person.morale) * 0.09;
    total += person.morale;
  }
  society.morale = total / people.length;
}

/** Disasters teach caution, and quiet years unlearn it. */
function updateCaution(context: ColonyContext): void {
  const { state } = context;
  const { society } = state;
  const base = society.council.caution * 0.75;
  const years = STEP_DAYS / DAYS_PER_YEAR;
  society.caution += (base - society.caution) * (years / 11);
  for (let i = state.log.length - 1; i >= 0; i -= 1) {
    const event = state.log[i];
    if (!event || event.day < state.clock.day) break;
    if (event.kind === 'shortage') society.caution += event.weight * 0.05;
    if (event.kind === 'death' && event.weight >= 2) society.caution += 0.07;
  }
  society.caution = clamp(society.caution, 0, 1);
}

function updateKnowledge(context: ColonyContext, people: readonly Person[]): void {
  const { state } = context;
  const { society } = state;
  const years = STEP_DAYS / DAYS_PER_YEAR;
  let experts = 0;
  let teachers = 0;
  for (const person of people) {
    if (person.occupation === 'engineer' || person.occupation === 'teacher') {
      teachers += 1;
      experts += person.skill * person.health;
    }
  }
  const schooled = structuresOf(state, 'school').length > 0 ? 1 : 0.6;
  const before = society.technology;
  const kept = knowledgeKept(experts);
  const gain =
    0.022 *
    power(experts / 25, 0.45) *
    schooled *
    state.labor.coverage.teacher *
    Math.max(kept - before, 0);
  // What only a few people know is forgotten when they die.
  const loss = 0.045 * Math.max(before - kept - 0.03, 0);
  society.technology = clamp(before + (gain - loss) * years, 0, 1);
  const next = KNOWLEDGE_STEPS[society.crafts];
  if (next && society.technology >= next.level) {
    society.crafts += 1;
    record(state, {
      kind: 'knowledge',
      weight: 1,
      text: next.text,
      causes: [{ fact: `${teachers} engineers and teachers pass on what they learn.` }],
    });
  }
  const held = KNOWLEDGE_STEPS[society.crafts - 1];
  if (held && society.technology < held.level - 0.05) {
    society.crafts -= 1;
    record(state, {
      kind: 'knowledge',
      weight: 2,
      text: held.lost,
      causes: [
        { fact: `Only ${teachers} engineers and teachers are left to pass it on.` },
        ...recentEvents(state, ['death'], 8 * DAYS_PER_YEAR, 1),
      ],
    });
  }
}

function deadIn(state: ColonyState, cause: EventCause): number {
  return 'event' in cause ? (state.log[cause.event]?.people.length ?? 0) : 0;
}

/** Share of the people whose loss in one day comes before everything else that is wrong. */
const EMPTY_STREETS = 0.06;

/** What people would name if somebody asked them why they have had enough. */
function grievances(context: ColonyContext): EventCause[] {
  const { state } = context;
  // Cold and hunger weigh more than a crowded house, however crowded it is.
  const causes: EventCause[] = Object.entries(state.shortages)
    .map(([kind, shortage]) => ({
      event: shortage.event,
      weight: HARDSHIP[kind as ShortageKind] * clamp(0.25 + shortage.depth, 0, 1),
    }))
    .sort((a, b) => b.weight - a.weight)
    .slice(0, 2)
    .map(({ event }) => ({ event }));
  // The worst day counts, not the last one.
  const worst = recentEvents(state, ['death'], 400, Infinity).reduce<EventCause | null>(
    (best, cause) => (best && deadIn(state, best) >= deadIn(state, cause) ? best : cause),
    null,
  );
  // A crowded house does not outweigh a day on which every street lost someone.
  if (worst && deadIn(state, worst) > EMPTY_STREETS * living(state).length) causes.unshift(worst);
  else if (worst) causes.push(worst);
  if (causes.length === 0) causes.push({ fact: 'Years of hard work with little to show for it.' });
  return causes;
}

function runUnrest(context: ColonyContext, people: readonly Person[]): void {
  const { state } = context;
  const { society } = state;
  if (society.strike && state.clock.day >= society.strike.endDay) {
    const over = record(state, {
      kind: 'unrest',
      weight: 1,
      text: 'The council steps down, and people go back to work.',
      causes: [{ event: society.strike.event }],
    });
    society.strike = null;
    holdElection(context, [{ event: over }], true);
    for (const person of people) person.morale = clamp(person.morale + 0.12, 0, 1);
  }
  if (society.strike || people.length < 30 || society.morale > 0.36) return;
  // Nobody strikes while the air runs out.
  const { oxygen, water, warmth, lift } = state.shortages;
  if (oxygen || water || warmth || lift) return;
  // A new council gets its chance, even an unhappy one.
  if (recentEvents(state, ['unrest'], STRIKE_GAP_DAYS, 1).length > 0) return;
  const random = luck(context, 'unrest');
  if (!random.chance(chanceWithin(1.6 * (0.42 - society.morale) * 5, STEP_DAYS))) return;
  const event = record(state, {
    kind: 'unrest',
    weight: 2,
    text: 'Half of the colony refuses to work until the council steps down.',
    causes: grievances(context),
  });
  society.strike = { event, endDay: state.clock.day + random.between(20, 60) };
}

/** Where ships still come, a colony that has lost hope packs up. */
function considerLeaving(context: ColonyContext, people: readonly Person[]): void {
  const { state } = context;
  const { society, supply } = state;
  if (supply.nextShipDay === null) {
    society.leaving = null;
    return;
  }
  if (society.leaving !== null) {
    if (society.morale > 0.6 && Object.keys(state.shortages).length === 0) {
      record(state, {
        kind: 'decision',
        weight: 2,
        text: 'The colony decides to stay after all.',
        causes: [{ event: society.leaving }],
      });
      society.leaving = null;
    }
    return;
  }
  const peak = Math.max(...state.history.map((sample) => sample.population), people.length);
  const collapsed = people.length < peak * 0.5 && society.morale < 0.5;
  const hopeless = society.morale < 0.26;
  // Machines that nobody can mend any more are a reason to go while a ship still comes.
  const worn = [state.shortages.parts, state.shortages.electronics].some(
    (shortage) => shortage && state.clock.day - shortage.startedDay > 400,
  );
  const tired = worn && society.morale < 0.52 && people.length < 150;
  if (!collapsed && !hopeless && !tired) return;
  const chance = tired && !collapsed && !hopeless ? 0.025 : 0.08;
  if (!luck(context, 'leaving').chance(chance)) return;
  society.leaving = record(state, {
    kind: 'decision',
    weight: 3,
    text:
      people.length <= roomForAll(context)
        ? 'The colony votes to go home. Everyone will leave on the next ship.'
        : `The colony votes to go home. It will take several ships to carry ${people.length} people.`,
    causes: grievances(context),
  });
}

/** The first day on which the whole town fits under one roof, and the day it no longer does. */
function tellOfTheHall(context: ColonyContext, people: readonly Person[]): void {
  const { state } = context;
  const halls = structuresOf(state, 'common-hall');
  const fits = halls.length > 0 && gathering(state, people.length) >= 1;
  const told = eventsOf(state, 'milestone').findLast(
    (event) => event.text === HALL_OPEN || event.text === HALL_OUTGROWN,
  );
  if (fits === (told?.text === HALL_OPEN)) return;
  if (fits && people.length < HALL_TOWN) return;
  if (!fits && !told) return;
  record(state, {
    kind: 'milestone',
    weight: 1,
    text: fits ? HALL_OPEN : HALL_OUTGROWN,
    causes: fits
      ? [
          { fact: `${people.length} people live here, and the hall holds ${HALL_HOLDS}.` },
          ...recentEvents(state, ['built'], 400, 1),
        ]
      : halls.length === 0
        ? [
            { fact: 'No hall is standing.' },
            ...recentEvents(state, ['failure', 'worn-out', 'abandoned', 'fire'], 400, 1),
          ]
        : [
            {
              fact: `${people.length} people live here, and the halls hold ${halls.length * HALL_HOLDS}.`,
            },
          ],
  });
}

const HALL_OPEN = 'The whole town can stand in one room.';
const HALL_OUTGROWN = 'The town no longer fits in one room. People meet in the lanes again.';

export const societySystem: ColonySystem = {
  id: 'society',
  purpose: 'Follows mood, caution, and knowledge, and what people do when hope runs out.',
  reads: ['clock', 'structures', 'labor', 'supply', 'history', 'shortages'],
  writes: ['society', 'people', 'log'],
  step(context) {
    const people = living(context.state);
    if (people.length === 0) return;
    tellOfTheHall(context, people);
    updateMood(context, people);
    updateCaution(context);
    updateKnowledge(context, people);
    runUnrest(context, people);
    considerLeaving(context, people);
  },
};

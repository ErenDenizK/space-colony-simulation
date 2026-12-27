/** Turns blows into rules, and lets them go with the last people who remember why. */

import { clamp } from '../../math.ts';
import {
  ageYears,
  countOf,
  eventsOf,
  living,
  luck,
  move,
  record,
  spokenDays,
  standing,
} from '../colony.ts';
import {
  RULE_KINDS,
  RULE_TYPES,
  SECOND_DOOR_PARTS,
  describeCost,
  describeDrop,
  lapsedRule,
  ruleOf,
} from '../rules.ts';
import {
  DAYS_PER_YEAR,
  STEP_DAYS,
  type ColonyContext,
  type ColonyEvent,
  type ColonyState,
  type ColonySystem,
  type EventCause,
  type Rule,
  type RuleKind,
} from '../types.ts';

/** A council looks at its rules four times a year. */
const REVIEW_STEPS = 9;
/** Deaths from one cause within this time are one blow. */
const BLOW_DAYS = 500;
/** Fewer people than this need no rule. They talk. */
const SMALLEST_TOWN = 12;
/** Children of this age keep a memory of their own. */
const FIRST_MEMORY_YEARS = 5;
const GROWN_UP = 16;
/** What a parent's story is worth, next to having been there (invented). */
const HEARSAY = 0.35;
/** Below this, most of those who vote do not know why the rule is there. */
const FORGOTTEN = 0.5;
/** Chance per review that a bold council drops a rule that nobody remembers (invented). */
const DROP_CHANCE = 0.12;

interface Blow {
  dead: number;
  /** The day that took the most people. */
  worst: ColonyEvent;
}

/** Adds up the deaths of the last months by the rule that would have prevented them. */
function recentBlows(state: ColonyState): Map<RuleKind, Blow> {
  const blows = new Map<RuleKind, Blow>();
  const deaths = eventsOf(state, 'death');
  for (let i = deaths.length - 1; i >= 0; i -= 1) {
    const event = deaths[i]!;
    if (state.clock.day - event.day > BLOW_DAYS) break;
    const cause = state.people[event.people[0]!]!.end!.cause!;
    const kind = RULE_KINDS.find((one) => RULE_TYPES[one].causes.includes(cause));
    if (!kind) continue;
    // Gauze helps against what spreads, not against a weak heart.
    const caught = event.causes.some(
      (item) => 'event' in item && state.log[item.event]!.kind === 'outbreak',
    );
    if (kind === 'distance' && !caught) continue;
    const blow = blows.get(kind);
    if (!blow) blows.set(kind, { dead: event.people.length, worst: event });
    else {
      blow.dead += event.people.length;
      if (event.people.length > blow.worst.people.length) blow.worst = event;
    }
  }
  return blows;
}

/** Whether the danger is here right now. Nobody writes a rule in the middle of it. */
function isRaging(state: ColonyState, kind: RuleKind): boolean {
  switch (kind) {
    case 'distance':
      return state.society.outbreak !== null;
    case 'sealed-store':
      return state.shortages.food !== undefined;
    default:
      return false;
  }
}

function makeRule(context: ColonyContext, kind: RuleKind, { dead, worst }: Blow): void {
  const { state } = context;
  const { leader } = state.society.council;
  const old = lapsedRule(state, kind);
  const { asks } = RULE_TYPES[kind];
  const who = leader === null ? undefined : state.people[leader];
  const event = record(state, {
    kind: 'rule',
    weight: 2,
    text: old
      ? `The old rule is back, ${spokenDays(state.clock.day - old.until!)} after it was dropped: ${asks}.`
      : `${who ? `${who.name} asks for a rule and gets it` : 'The crew agrees on a rule'}: ${asks}.`,
    causes: [
      { event: worst.id },
      ...(old?.dropped != null ? [{ event: old.dropped }] : []),
      {
        fact: `In little more than a year, ${countOf(dead, 'person', 'people')} died of the same thing.`,
      },
      { fact: describeCost(state, kind) },
    ],
    people: who ? [who.id] : [],
  });
  state.rules.push({
    kind,
    since: state.clock.day,
    until: null,
    lastBlow: worst.day,
    event,
    reason: worst.id,
    dead,
    author: who?.id ?? null,
    dropped: null,
    droppedBy: null,
    memory: 1,
  });
}

interface Memory {
  /** Grown-ups who live here now. */
  adults: number;
  /** Those of them who were here for the last blow. */
  witnesses: number;
  share: number;
}

/**
 * Who still knows why a rule stands. Newcomers and the young dilute it, and age ends it. A rule
 * that works too well has no new witnesses.
 */
export function memoryOf(state: ColonyState, rule: Rule): Memory {
  const born = rule.lastBlow - FIRST_MEMORY_YEARS * DAYS_PER_YEAR;
  const sawIt = (id: number): boolean => {
    const person = state.people[id]!;
    return person.arrivedDay <= rule.lastBlow && person.bornDay <= born;
  };
  let adults = 0;
  let witnesses = 0;
  let heirs = 0;
  for (const person of living(state)) {
    if (ageYears(state, person) < GROWN_UP) continue;
    adults += 1;
    if (sawIt(person.id)) witnesses += 1;
    else if (person.parents?.some(sawIt)) heirs += 1;
  }
  return { adults, witnesses, share: (witnesses + HEARSAY * heirs) / Math.max(1, adults) };
}

function reviewRule(context: ColonyContext, rule: Rule): void {
  const { state } = context;
  const { council } = state.society;
  const memory = memoryOf(state, rule);
  rule.memory = memory.share;
  // Nobody drops a rule either while it is needed.
  const needed = rule.kind === 'sealed-store' && state.society.rationing > 0;
  if (memory.share >= FORGOTTEN || needed || isRaging(state, rule.kind)) return;
  // A careful council keeps what it does not understand.
  const boldness = clamp(0.6 + council.ambition - council.caution, 0, 1.5);
  const chance = DROP_CHANCE * boldness * (1 - memory.share / FORGOTTEN);
  if (!luck(context, 'forget', rule.event).chance(chance)) return;
  const { leader } = council;
  const { blow } = RULE_TYPES[rule.kind];
  const year = Math.floor(rule.lastBlow / DAYS_PER_YEAR);
  const causes: EventCause[] = [
    {
      fact: `Of ${memory.adults} grown-ups, ${memory.witnesses === 0 ? 'none' : memory.witnesses} lived through ${blow} of year ${year}.`,
    },
    { fact: describeCost(state, rule.kind) },
    { event: rule.event },
  ];
  rule.dropped = record(state, {
    kind: 'rule',
    weight: 2,
    text: describeDrop(state, rule, leader),
    causes,
    people: leader === null ? [] : [leader],
  });
  rule.until = state.clock.day;
  rule.droppedBy = leader;
}

export const rulesSystem: ColonySystem = {
  id: 'rules',
  purpose: 'Turns blows into rules, and drops them when too few remember the reason.',
  reads: ['clock', 'people', 'society', 'shortages', 'labor', 'structures'],
  writes: ['rules', 'stocks', 'flows', 'log'],
  step(context) {
    const { state } = context;
    const people = living(state).length;
    if (ruleOf(state, 'second-door')) {
      const wanted =
        (standing(state, 'house').length * SECOND_DOOR_PARTS * STEP_DAYS) / DAYS_PER_YEAR;
      move(state, 'second doors', { parts: -Math.min(wanted, state.stocks.parts) });
    }
    if (state.clock.step % REVIEW_STEPS !== 0 || people < SMALLEST_TOWN) return;
    if (state.society.leaving !== null || state.society.strike) return;
    const blows = recentBlows(state);
    for (const kind of RULE_KINDS) {
      const { deaths, share } = RULE_TYPES[kind];
      const blow = blows.get(kind);
      const rule = ruleOf(state, kind);
      if (blow && blow.dead >= deaths && blow.dead >= people * share) {
        if (rule) rule.lastBlow = blow.worst.day;
        else if (!isRaging(state, kind)) makeRule(context, kind, blow);
      } else if (rule) reviewRule(context, rule);
    }
  },
};

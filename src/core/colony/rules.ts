/**
 * Rules that the dead have left behind: what each one asks, what it costs, and what it saves.
 *
 * A blow makes a rule, and `systems/rules.ts` decides when it comes and goes. The systems that
 * hold the danger ask here whether a rule still stands. All numbers are invented unless a source
 * is named.
 */

import { eventsOf, living, record, standing } from './colony.ts';
import { FOOD_USE } from './content.ts';
import {
  DAYS_PER_YEAR,
  STEP_DAYS,
  type ColonyState,
  type DeathCause,
  type EventCause,
  type Rule,
  type RuleKind,
} from './types.ts';

/** Work for each house and step: seals are tested, and nobody leaves a door open. */
export const SECOND_DOOR_DAYS = 0.1;
/** Seals and hinges for each house and year, in kilograms. */
export const SECOND_DOOR_PARTS = 45;
/** Days of food behind the lock. The worst crop diseases last about seven months. */
export const SEALED_DAYS = 180;
/**
 * Share of the sealed food that spoils in a year and has to be grown again (invented). Dry grain
 * in tight, cool stores keeps for decades, so this is little.
 */
export const SEALED_SPOILS = 0.03;
/** Share of the work outside that is lost because someone stands by and watches. */
export const WATCHER_SHARE = 0.07;
/** How many accidents are left when help is always near. */
export const WATCHED_ACCIDENTS = 0.5;
/** Share of all work that is lost to gauze, waiting, and days at home. */
export const DISTANCE_SHARE = 0.015;
/** More homes, because some rooms stay empty for the sick and for newcomers. */
export const DISTANCE_ROOMS = 1.04;
/** How fast an illness spreads between people who keep apart, relative to people who do not. */
export const DISTANCE_SPREAD = 0.5;
interface RuleType {
  /** Deaths of these kinds make the rule. */
  causes: readonly DeathCause[];
  /** How many have to die in about a year and a half, and which share of the people. */
  deaths: number;
  share: number;
  /** What the rule says, for the middle of a sentence. */
  asks: string;
  /** What happens on the day it is dropped, after "The council of someone". */
  drop: string;
  /** What is missing when the blow returns. */
  gone: string;
  /** What the council did, for the sentence after `gone`. */
  dropped: string;
  /** What people went through, for "lived through ...". */
  blow: string;
}

export const RULE_TYPES: Record<RuleKind, RuleType> = {
  'second-door': {
    causes: ['decompression'],
    deaths: 3,
    share: 0.01,
    asks: 'every house gets a second door, and nobody sleeps with it open',
    drop: 'stops the work on the second doors. From now on they stand open',
    gone: 'The second doors stand open',
    dropped: 'gave up that rule',
    blow: 'the broken walls',
  },
  'sealed-store': {
    causes: ['hunger'],
    deaths: 3,
    share: 0.01,
    asks: 'food for half a year is locked away, and nobody may touch it',
    drop: 'opens the sealed store and shares it out',
    gone: 'There is no sealed store any more',
    dropped: 'shared it out',
    blow: 'the hunger',
  },
  'never-alone': {
    causes: ['accident'],
    deaths: 3,
    share: 0.008,
    asks: 'nobody works outside alone',
    drop: 'lets people work outside alone again',
    gone: 'People work outside alone',
    dropped: 'gave up the rule against it',
    blow: 'the accidents',
  },
  distance: {
    causes: ['illness'],
    // Illness is common, and only a hard one leaves a rule behind.
    deaths: 3,
    share: 0.012,
    asks: 'whoever coughs wears gauze and stays at home, and newcomers wait behind a closed door',
    drop: 'puts the gauze away and opens the sickrooms to families who need a home',
    gone: 'Nobody has gauze, and nobody keeps apart',
    dropped: 'gave up that rule',
    blow: 'the sickness',
  },
};
export const RULE_KINDS = Object.keys(RULE_TYPES) as RuleKind[];

/** The rule of a kind that stands now. */
export function ruleOf(state: ColonyState, kind: RuleKind): Rule | undefined {
  return state.rules.find((rule) => rule.kind === kind && rule.until === null);
}

/** The last rule of a kind, if it was dropped and has not come back. */
export function lapsedRule(state: ColonyState, kind: RuleKind): Rule | undefined {
  const last = state.rules.findLast((rule) => rule.kind === kind);
  return last && last.until !== null ? last : undefined;
}

/** Food behind the lock, in days of ordinary use. */
export function sealedDays(state: ColonyState): number {
  return ruleOf(state, 'sealed-store') ? SEALED_DAYS : 0;
}

function councilOf(state: ColonyState, leader: number | null): string {
  const name = leader === null ? undefined : state.people[leader]?.name;
  return name ? `The council of ${name}` : 'The council';
}

/** Says who drops a rule, on the day it happens. */
export function describeDrop(state: ColonyState, rule: Rule, leader: number | null): string {
  return `${councilOf(state, leader)} ${RULE_TYPES[rule.kind].drop}.`;
}

/** What is missing since a rule was dropped, and by whom and when it was. */
export function describeLapse(state: ColonyState, rule: Rule): string {
  const { gone, dropped } = RULE_TYPES[rule.kind];
  const year = Math.floor((rule.until ?? state.clock.day) / DAYS_PER_YEAR);
  return `${gone}. ${councilOf(state, rule.droppedBy)} ${dropped} in year ${year}.`;
}

/** What a rule costs now, as a fact for the log. */
export function describeCost(state: ColonyState, kind: RuleKind): string {
  const people = living(state).length;
  const round = (value: number): string => {
    const step = value > 2_000 ? 100 : value > 200 ? 10 : 1;
    const whole = Math.round(value / step) * step;
    return whole < 1_000
      ? `${whole}`
      : `${Math.floor(whole / 1_000)},${`${whole % 1_000}`.padStart(3, '0')}`;
  };
  const yearly = DAYS_PER_YEAR / STEP_DAYS;
  const { capacity } = state.labor;
  switch (kind) {
    case 'second-door': {
      const houses = standing(state, 'house').length;
      return `It takes ${round(houses * SECOND_DOOR_DAYS * yearly)} days of work and ${round(houses * SECOND_DOOR_PARTS)} kg of parts a year.`;
    }
    case 'sealed-store':
      return `Every year ${round(people * FOOD_USE * SEALED_DAYS * SEALED_SPOILS)} kg of it spoil and have to be grown again.`;
    case 'never-alone': {
      const outside = capacity.builder + capacity.miner + capacity.engineer;
      return `It takes ${round(outside * WATCHER_SHARE * yearly)} days of work a year, spent standing by.`;
    }
    case 'distance': {
      const all = Object.values(capacity).reduce((sum, days) => sum + days, 0);
      return `It takes ${round(all * DISTANCE_SHARE * yearly)} days of work a year, and some rooms stay empty.`;
    }
  }
}

/** Whether the log already says this about a rule: what was missing, or that it held. */
function told(state: ColonyState, first: number): number | null {
  const event = eventsOf(state, 'rule').findLast(
    ({ causes }) => causes[0] && 'event' in causes[0] && causes[0].event === first,
  );
  return event?.id ?? null;
}

/**
 * The blow has returned after its rule was dropped. Says so once, with the year and the name,
 * and gives the causes for whatever follows. Empty where the rule stands or never was.
 */
export function blameLapse(state: ColonyState, kind: RuleKind, blow: EventCause[]): EventCause[] {
  const rule = lapsedRule(state, kind);
  if (!rule || rule.dropped === null) return [];
  const known = told(state, rule.dropped);
  if (known !== null) return [{ event: known }];
  const event = record(state, {
    kind: 'rule',
    weight: 2,
    text: describeLapse(state, rule),
    causes: [{ event: rule.dropped }, ...blow],
    people: rule.droppedBy === null ? [] : [rule.droppedBy],
  });
  return [{ event }];
}

/** Says that a rule has kept people alive. Only the first time is news. */
export function praiseRule(
  state: ColonyState,
  kind: RuleKind,
  text: string,
  blow?: EventCause,
): void {
  const rule = ruleOf(state, kind);
  if (!rule) return;
  record(state, {
    kind: 'rule',
    weight: told(state, rule.event) === null ? 1 : 0,
    text,
    causes: [{ event: rule.event }, ...(blow ? [blow] : [])],
  });
}

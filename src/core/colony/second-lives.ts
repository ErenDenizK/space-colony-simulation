/**
 * A past that can be lived on from any of its days, with or without one of its events.
 *
 * It lives one life at a time, as somebody else asks for it, and remembers no result. So several
 * workers can each hold the same past and share the lives. The same errand always brings the same
 * life, whoever runs it.
 */

import { COLONY_LIMITS } from '../changes.ts';
import { foundColony, livingUntil } from './engine.ts';
import { undoingOf, withoutIt } from './undo.ts';
import {
  DAYS_PER_YEAR,
  STEP_DAYS,
  type ColonyContext,
  type ColonyParameters,
  type ColonyState,
  type DeathCause,
  type Experiment,
  type Intervention,
} from './types.ts';

/** One life that somebody wants to know about. */
export interface Errand {
  /** The day from which chance falls out differently. */
  readonly day: number;
  /** The day that the town has to reach. */
  readonly goal: number;
  /** Which other luck, from 1 on. Two errands that differ in one thing share it. */
  readonly luck: number;
  /** The event that does not happen, or null in the past as it was. */
  readonly without: number | null;
  /** The place in `LANDINGS` of what the ship brings instead, or null. */
  readonly landing: number | null;
}

/** How one life went on. */
export interface Life {
  /** Whether the town reached its goal. */
  readonly livesOn: boolean;
  /** The day of its end, or the goal if it lives on. */
  readonly day: number;
  /** What took the last people, or null if it lives on. */
  readonly end: DeathCause | 'left' | null;
}

/** What another landing could have brought, or null where nobody could have chosen it. */
export const LANDINGS: readonly {
  readonly label: string;
  readonly change: (now: ColonyParameters) => Partial<ColonyParameters> | null;
}[] = [
  {
    label: 'With twice the cargo',
    change: ({ cargoTonnes }) =>
      cargoTonnes * 2 > COLONY_LIMITS.cargoTonnes.maximum ? null : { cargoTonnes: cargoTonnes * 2 },
  },
  {
    label: 'With half the people',
    change: ({ crew }) =>
      crew / 2 < COLONY_LIMITS.crew.minimum ? null : { crew: Math.round(crew / 2) },
  },
  {
    label: 'With twice the people',
    change: ({ crew }) => (crew * 2 > COLONY_LIMITS.crew.maximum ? null : { crew: crew * 2 }),
  },
  {
    label: 'With a careful council',
    change: ({ caution }) => (caution > 0.7 ? null : { caution: 0.9 }),
  },
];

/** What took the last people of a town. */
function endOf({ people, clock }: ColonyState): NonNullable<Life['end']> {
  const counts = new Map<NonNullable<Life['end']>, number>();
  for (const { end } of people) {
    if (!end || end.day < clock.day - 3 * DAYS_PER_YEAR) continue;
    const how = end.cause ?? 'left';
    counts.set(how, (counts.get(how) ?? 0) + 1);
  }
  return [...counts].reduce((best, one) => (one[1] > best[1] ? one : best), [
    'old age',
    0,
  ] as const)[0];
}

const copyOf = (context: ColonyContext, experiment: Experiment): ColonyContext => ({
  experiment,
  facts: context.facts,
  state: structuredClone(context.state),
});

/** Moments of the past that are kept, so that nobody lives it again from the landing. */
const KEPT = 8;
/** Beginnings that are kept, because the next errand mostly begins at the same place. */
const BEGINNINGS = 4;

export class Past {
  /** The town as it was, up to its end or to the last day of the experiment. */
  readonly whole: ColonyContext;
  private kept: ColonyContext[] = [];
  /** Where the latest errands began. Each takes megabytes, so only a few stay. */
  private readonly beginnings = new Map<string, ColonyContext>();

  /** Lives the past once more, and keeps a few moments of it. */
  constructor(experiment: Experiment) {
    // The town may live on after the last day of the experiment. Only then can one say so.
    const open = { ...experiment, years: 1e5 };
    this.whole = foundColony(open);
    const { state } = this.whole;
    const lastDay = experiment.years * DAYS_PER_YEAR;
    // Nobody knows yet how long it lasts, so half of them are thrown away whenever there are many.
    this.kept.push(copyOf(this.whole, open));
    // The last day may lie in the middle of a step, which nobody lives.
    for (let gap = 40 * STEP_DAYS; !state.outcome && state.clock.day + STEP_DAYS <= lastDay;) {
      livingUntil(this.whole, Math.min(lastDay, state.clock.day + gap));
      this.kept.push(copyOf(this.whole, open));
      if (this.kept.length < 2 * KEPT) continue;
      this.kept = this.kept.filter((_, i) => i % 2 === 0);
      gap *= 2;
    }
  }

  live(errand: Errand): Life {
    const { day, goal, luck: seed } = errand;
    const from = this.beginningOf(errand);
    const luck: Intervention = { day, kind: 'other-luck', seed };
    // What a visitor did later is as unknown on this day as a storm that is still to come.
    const known = from.experiment.interventions.filter((one) => one.day <= day);
    const interventions = [...known, luck];
    const { state } = livingUntil(copyOf(from, { ...from.experiment, interventions }), goal);
    return state.outcome
      ? { livesOn: false, day: state.outcome.day, end: endOf(state) }
      : { livesOn: true, day: goal, end: null };
  }

  /**
   * The same town without one event, and with the same luck in everything else. It lives on a year
   * at a time, so that somebody can watch. The first state is that of the day before, and every one
   * is the same object, further on. Empty where nobody can take the event out.
   */
  *without(event: number, until: number): Generator<ColonyState, void> {
    const { state } = this.whole;
    const undoing = undoingOf(state, state.log[event]!);
    if (!undoing) return;
    const context = this.reach(undoing.day, undoing.event, null);
    yield context.state;
    while (!context.state.outcome && context.state.clock.day + STEP_DAYS <= until) {
      livingUntil(context, Math.min(until, context.state.clock.day + DAYS_PER_YEAR));
      yield context.state;
    }
  }

  private beginningOf({ day, without, landing }: Errand): ColonyContext {
    const key = `${day} ${without} ${landing}`;
    const known = this.beginnings.get(key);
    const context = known ?? this.reach(day, without, landing);
    // The one that was asked for last is thrown away last.
    this.beginnings.delete(key);
    this.beginnings.set(key, context);
    const [oldest] = this.beginnings.keys();
    if (this.beginnings.size > BEGINNINGS) this.beginnings.delete(oldest!);
    return context;
  }

  /** The town on a day, in the past as it was or with one thing changed. */
  private reach(day: number, without: number | null, landing: number | null): ColonyContext {
    const { state } = this.whole;
    if (landing !== null) {
      const { experiment } = this.whole;
      const { colony } = experiment;
      const other = { ...colony, ...LANDINGS[landing]!.change(colony) };
      return livingUntil(foundColony({ ...experiment, colony: other }), day);
    }
    const undoing = without === null ? null : undoingOf(state, state.log[without]!);
    const since = undoing?.day ?? day;
    const from = this.kept.findLast((one) => one.state.clock.day <= since)!;
    const { experiment } = from;
    return livingUntil(copyOf(from, undoing ? withoutIt(experiment, undoing) : experiment), day);
  }
}

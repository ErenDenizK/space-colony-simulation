/**
 * The greeting of a living colony as an account of what happened meanwhile: first the outcome in
 * one line, then what led to it, and then whatever else there is to say. It finds no words of its
 * own. They come from the greeting, and from the causes that the colony has written down.
 */

import { traceCauses, type CauseStep } from '../core/colony/report.ts';
import type { ColonyState } from '../core/colony/types.ts';
import { inThePast, type Greeting, type Line, type Moment } from './visit-words.ts';

export interface Account {
  /** When somebody was here, and how much time has passed there. */
  readonly opening: string;
  /** What weighs most of all that happened, or null where nothing did. */
  readonly outcome: Line | null;
  /** What led to it, the last step first. A plain fact has no moment. */
  readonly chain: readonly Line[];
  /** Everything else, the closest to the visitor first. */
  readonly also: readonly Line[];
  /** A word about the page itself. */
  readonly note: string | null;
}

/** Steps of a chain that somebody still reads who has only just come back. The story has them all. */
const MOST_STEPS = 4;

/** How much a line weighs: as much as its event, and less than any event without one. */
function weightOf({ moment }: Line, state: ColonyState): number {
  return moment?.event == null ? -1 : (state.log[moment.event]?.weight ?? -1);
}

function lineOf({ day, event, text }: CauseStep): Line {
  return event === null
    ? { text, moment: null }
    : { text: inThePast(text), moment: { day, event, person: null } };
}

/**
 * The steps that led to the event of a line. A line that only counts a death among other things is
 * followed by the death itself, or nobody would see what the next step has led to.
 */
function chainTo({ text, moment }: Line, state: ColonyState, ending: readonly CauseStep[]): Line[] {
  const event = state.log[moment?.event ?? -1];
  if (!event) return [];
  const isEnd = state.outcome?.event === event.id;
  const steps = (isEnd ? ending : traceCauses(state, event.id)).slice(1).map(lineOf);
  const person = state.people[moment?.person ?? -1];
  if (person && !text.startsWith(person.name))
    steps.unshift(lineOf({ day: event.day, event: event.id, text: event.text }));
  return steps.slice(0, MOST_STEPS);
}

/** `ending` is the chain of the report, which is the better one once a colony has come to its end. */
export function accountOf(
  { opening, lines, moments = [], note }: Greeting,
  state: ColonyState,
  ending: readonly CauseStep[],
): Account {
  const told = lines
    .slice(0, note === undefined ? undefined : -1)
    .map((text, i): Line => ({ text, moment: moments[i] ?? null }));
  const most = Math.max(...told.map((line) => weightOf(line, state)));
  const outcome = told.find((line) => weightOf(line, state) === most) ?? null;
  const chain = outcome ? chainTo(outcome, state, ending) : [];
  const isInChain = (moment: Moment | null): boolean =>
    moment?.event != null && chain.some((step) => step.moment?.event === moment.event);
  return {
    opening,
    outcome,
    chain,
    also: told.filter((line) => line !== outcome && !isInChain(line.moment)),
    note: note ?? null,
  };
}

/** Steps of a chain beside the news of three people, who need the room. The story has them all. */
const FEW_STEPS = 2;

/**
 * The same account where three people are told of beside it. What is so on every day, and strangers
 * who were born or died, are left to the story. The one whose window was looked at stays.
 */
export const besidePeople = (account: Account): Account => ({
  ...account,
  chain: account.chain.filter(({ moment }) => moment !== null).slice(0, FEW_STEPS),
  also: account.also.filter(({ text }) =>
    /, whose window you looked into,| is still there\./.test(text),
  ),
});

/** A word about the page alone, for whoever has read the rest. */
export const onlyNote = (note: string | null): Account => ({
  opening: '',
  outcome: null,
  chain: [],
  also: [],
  note,
});

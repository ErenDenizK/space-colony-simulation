/** Lives one colony again without one of its events, and tells every year of it. */

import { Past } from '../core/colony/second-lives.ts';
import type { Experiment } from '../core/colony/types.ts';
import { countsFrom, endOfTown, type Count, type End } from './line-of-people.ts';

export type WithoutOrder =
  /** The colony of all orders that follow. */
  { kind: 'past'; experiment: Experiment } | { kind: 'without'; event: number; until: number };

export type WithoutReply =
  /** What came after the last reply. */
  | { kind: 'years'; event: number; counts: Count[]; end: End | null; isDone: boolean }
  | { kind: 'error'; message: string };

const scope = self as unknown as {
  onmessage: ((event: MessageEvent<WithoutOrder>) => void) | null;
  postMessage(message: WithoutReply): void;
};

let past: Past | null = null;

scope.onmessage = ({ data }) => {
  try {
    if (data.kind === 'past') {
      past = new Past(data.experiment);
      return;
    }
    const { event, until } = data;
    let told = 0;
    let end: End | null = null;
    for (const state of past!.without(event, until)) {
      const counts = countsFrom(state, told);
      told = state.history.length;
      end = endOfTown(state);
      scope.postMessage({ kind: 'years', event, counts, end, isDone: false });
    }
    scope.postMessage({ kind: 'years', event, counts: [], end, isDone: true });
  } catch (error) {
    scope.postMessage({
      kind: 'error',
      message: error instanceof Error ? error.message : String(error),
    });
  }
};

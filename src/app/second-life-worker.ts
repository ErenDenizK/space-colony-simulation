/** Lives the past of one colony again, one errand after another. It holds nothing but the rules. */

import { Past, type Errand, type Life } from '../core/colony/second-lives.ts';
import type { Experiment } from '../core/colony/types.ts';

export type Order =
  /** The colony of all errands that follow. */
  { kind: 'past'; experiment: Experiment } | { kind: 'errand'; errand: Errand };

export type Reply =
  { kind: 'life'; errand: Errand; life: Life } | { kind: 'error'; message: string };

const scope = self as unknown as {
  onmessage: ((event: MessageEvent<Order>) => void) | null;
  postMessage(message: Reply): void;
};

let past: Past | null = null;

scope.onmessage = ({ data }) => {
  try {
    if (data.kind === 'past') past = new Past(data.experiment);
    else {
      const { errand } = data;
      scope.postMessage({ kind: 'life', errand, life: past!.live(errand) });
    }
  } catch (error) {
    scope.postMessage({
      kind: 'error',
      message: error instanceof Error ? error.message : String(error),
    });
  }
};

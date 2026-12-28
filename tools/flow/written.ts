/** What a walk leaves behind in `flow.json`. */

import type { Visited } from './walk.ts';

export interface Written extends Visited {
  commit: string;
  /** Stands for everything that the page was made from. See `sourcesOf` in `tools/publish/sources.ts`. */
  sources: string;
  at: string;
  machine: string;
  wish: Record<string, unknown>;
}

/** Words that the log, the report, and the page share. */

import type { DeathCause } from './types.ts';

/** How a sentence about several deaths ends. */
export const HOW_THEY_DIE: Record<DeathCause, string> = {
  'old age': 'of old age',
  illness: 'of illness',
  cancer: 'of cancer',
  accident: 'in accidents at work',
  hunger: 'of hunger',
  thirst: 'of thirst',
  suffocation: 'when the air runs out',
  cold: 'of cold',
  heat: 'of heat',
  decompression: 'behind walls that lose their air',
  radiation: 'of radiation sickness',
  impact: 'under a falling rock',
  fire: 'in fires',
  'the fall of the platform': 'when the platform falls',
};

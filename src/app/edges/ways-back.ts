/**
 * What can be said about a deed that has just been done: how it would be without it, and that it
 * shall not have happened. Both stand at the thing, or beside the tools once nothing is chosen.
 */

import type { OfferName, Visit } from '../visit.ts';
import { key } from './parts.ts';

export function waysBack(visit: Visit): HTMLElement[] {
  const act = (name: OfferName) => (): void =>
    visit.offers.find((offer) => offer.name === name)?.act();
  return [
    key({ words: 'If you had not', name: 'Both futures side by side', act: act('see without') }),
    key({ words: 'Take it back', name: 'It never happened', act: act('take back') }),
  ];
}

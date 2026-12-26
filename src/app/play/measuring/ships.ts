/** The ships, as people know of them on a day. */

import { eventsOf, spokenDays } from '../../../core/colony/colony.ts';
import type { ColonyState } from '../../../core/colony/types.ts';
import { nextShip } from '../../far.ts';
import { amount, SO_FAR, type Draft, type Moment } from './draft.ts';

const shipping = new WeakMap<ColonyState, ColonyState>();

/** The same colony with a log that only speaks of ships, so that nobody reads a whole life. */
function shipsOf(state: ColonyState): ColonyState {
  let ships = shipping.get(state);
  if (!ships) {
    const kinds = ['ship-arrived', 'ship-lost', 'support-changed', 'intervention'] as const;
    const log = kinds.flatMap((kind) => eventsOf(state, kind)).sort((a, b) => a.id - b.id);
    ships = { ...state, log };
    shipping.set(state, ships);
  }
  return ships;
}

export function readShips({ past, facts, day }: Moment): Draft[] {
  const drafts: Draft[] = [];
  if (facts.supply) {
    const next = nextShip(shipsOf(past.state), facts, day);
    const [value = 'None', unit = ''] =
      next.kind === 'none'
        ? []
        : spokenDays(next.kind === 'flying' ? Math.max(1, next.landsIn) : next.leavesIn).split(' ');
    drafts.push({
      name: 'ship',
      label:
        next.kind === 'flying'
          ? 'Ship lands in'
          : next.kind === 'waiting'
            ? 'Next ship in'
            : 'Next ship',
      value,
      unit,
    });
  }
  const landed = past.ships.until(day);
  if (facts.supply || landed > 0) {
    const lost = past.shipsLost.until(day);
    drafts.push({
      name: 'ships',
      label: 'Ships landed',
      value: amount(landed),
      when: lost > 0 ? `so far, and ${lost} lost` : SO_FAR,
      past: past.dailyLineOf('ships', day, (on) => past.ships.until(on)),
    });
  }
  return drafts;
}

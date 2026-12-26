/**
 * The ship that a colony lives in until its houses stand.
 *
 * It is drawn in pieces, because an object has at most eight lamps and a ship has a cabin behind
 * nearly every window. All pieces of a ship stand on one spot and face one way. `docs/objects.md`
 * says which lamp is which.
 */

import {
  CARGO_STEPS,
  shipParts,
  type ShipSize,
  YARD_STEPS,
} from '../../../objects/src/objects/home-ship/plan.ts';
import type { Point } from './manifest.ts';

export {
  bedsOf,
  loadingOf,
  SHIP_SIZES,
  shipFor,
  type ShipSize,
} from '../../../objects/src/objects/home-ship/plan.ts';

const worn = (ids: readonly string[]): string[] => [...ids, ...ids.map((id) => `${id}-worn`)];
const steps = (name: string, count: number): string[] =>
  Array.from({ length: count }, (_, i) => `home-ship-${name}-${i}`);

/** The objects of each kind, in the order of their variants. */
export const SHIP_OBJECTS = {
  /** Everything but cabins and load. The wings stand beside a ship for 80 and make it one for 200. */
  'home-ship': worn(['home-ship-12', 'home-ship-36', 'home-ship-80', 'home-ship-wings']),
  /** Eight cabins each. Lamp and room `i` belong to cabin `i`. */
  'home-ship-cabins': worn(['home-ship-wide', 'home-ship-narrow']),
  /** What is still to be unloaded, from all of it to nothing. */
  'home-ship-load': [...steps('hold', CARGO_STEPS), ...steps('yard', YARD_STEPS - 1)],
} as const satisfies Record<string, readonly string[]>;
export type ShipKind = keyof typeof SHIP_OBJECTS;

export interface ShipPiece {
  kind: ShipKind;
  variant: number;
  /** Where it stands in the space of the ship, in meters. */
  at: Point;
}

/** What to draw for a ship. `unloaded` goes from 0 to 1. */
export const shipPieces = (
  size: ShipSize,
  state?: { unloaded?: number; worn?: boolean },
): ShipPiece[] =>
  shipParts(size, state).map(({ id, at }) => {
    for (const [kind, ids] of Object.entries(SHIP_OBJECTS)) {
      const variant = (ids as readonly string[]).indexOf(id);
      if (variant >= 0) return { kind: kind as ShipKind, variant, at };
    }
    throw new Error(`No object is called "${id}".`);
  });

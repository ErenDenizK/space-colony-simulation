/**
 * The ship that a colony lives in until its houses stand.
 *
 * It is drawn in pieces, because an object has at most eight lamps and a ship has a cabin behind
 * nearly every window. Each piece says where it stands in the space of the ship and how far it is
 * turned there. `docs/objects.md` says which lamp is which.
 */

import {
  CARGO_STEPS,
  type CloakName,
  lightThrough,
  shipParts,
  type ShipSize,
  windowsByCabin,
  YARD_STEPS,
} from '../../../objects/src/objects/home-ship/plan.ts';
import type { Point } from './manifest.ts';
import type { ObjectModel } from './model.ts';

export {
  bedsOf,
  CARGO_STEPS,
  enginesOf,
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
  'home-ship-cabins': worn(['home-ship-wide', 'home-ship-narrow', 'home-ship-slim']),
  /** What is still to be unloaded, from all of it to nothing. */
  'home-ship-load': [...steps('hold', CARGO_STEPS), ...steps('yard', YARD_STEPS - 1)],
} as const satisfies Record<string, readonly string[]>;
export type ShipKind = keyof typeof SHIP_OBJECTS;

export interface ShipPiece {
  kind: ShipKind;
  variant: number;
  /** Where it stands in the space of the ship, in meters. Its height is the `up` of its placement. */
  at: Point;
  /** Its own heading in that space, in radians. It adds to that of the ship. */
  heading: number;
}

/**
 * What to draw for a ship. `unloaded` goes from 0 to 1, and so does `worn`: people mend it piece by
 * piece, from below.
 */
export const shipPieces = (
  size: ShipSize,
  state?: { unloaded?: number; worn?: boolean | number },
): ShipPiece[] =>
  shipParts(size, state).map(({ id, at, turn }) => {
    for (const [kind, ids] of Object.entries(SHIP_OBJECTS)) {
      const variant = (ids as readonly string[]).indexOf(id);
      if (variant >= 0) return { kind: kind as ShipKind, variant, at, heading: turn };
    }
    throw new Error(`No object is called "${id}".`);
  });

/**
 * Pieces of a cloak with cabins. A cabin has one or two small windows, some of them behind a curtain,
 * and from far away that is one light and not two.
 */
export interface CabinModel extends ObjectModel {
  /** For each of its windows, the share of its light that comes out. */
  through: readonly number[];
}

export const isCabins = (model: ObjectModel): model is CabinModel => 'through' in model;

/** The windows of a piece with cabins, as much as each lets out, in the order of its rooms. */
export function lightOut(variant: number): number[] {
  const id = SHIP_OBJECTS['home-ship-cabins'][variant]!;
  const isWorn = id.endsWith('-worn');
  const name = id.slice('home-ship-'.length, isWorn ? -'-worn'.length : undefined) as CloakName;
  return windowsByCabin(name, isWorn).flat().map(lightThrough);
}

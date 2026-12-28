/**
 * What a thing in a settlement is called for as long as it stands there.
 *
 * A town that grows is laid out anew, and then its things have other rows. Whatever the picture
 * remembers about a thing, or draws by lot for it, has to go by its name and never by its row.
 */

import type { Placement } from './settlement.ts';

type Named = Pick<Placement, 'kind' | 'structure' | 'plot' | 'on' | 'spot' | 'from' | 'x' | 'z'>;

/** What a thing is on its own: the structure that it belongs to, or else the spot where it lies. */
export const ownerOrSpot = ({
  structure,
  x,
  z,
}: Pick<Placement, 'structure' | 'x' | 'z'>): number | string =>
  structure ?? `${x.toFixed(2)} ${z.toFixed(2)}`;

/**
 * The name of each placement, by row. Things of one kind that belong to the same structure count
 * up in the order of the plan, which never changes, and so do the stages of what a household adds.
 * Where people stake out a plot first, its number is the name, so a building keeps it from the first
 * pole on.
 */
export function namesOf(placements: readonly Named[]): string[] {
  const used = new Map<string, number>();
  const ownerOf = (placement: Named): number | string =>
    placement.plot === undefined ? ownerOrSpot(placement) : `plot ${placement.plot}`;
  return placements.map((placement): string => {
    const { kind, on, spot, from = '' } = placement;
    const name =
      on === undefined
        ? `${kind} ${ownerOf(placement)} ${from}`
        : `${kind}${spot ? ` to ${spot}` : ''} on ${ownerOf(placements[on]!)}`;
    const count = used.get(name) ?? 0;
    used.set(name, count + 1);
    return count === 0 ? name : `${name} #${count}`;
  });
}

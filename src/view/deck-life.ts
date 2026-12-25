/**
 * What people keep on their rafts, each at a place that has a reason.
 *
 * Skiffs lie at the sides that no wind reaches. Weed dries beside the beds and the homes, on the
 * side of the deck that stays dry. Lamps stand at those bridges by which everybody goes home.
 */

import { neighbors } from '../core/colony/honeycomb.ts';
import type { Structure } from '../core/colony/types.ts';
import { RandomStream } from '../core/random.ts';
import { isOnAvenue, windAtSea, type RaftLife } from './afloat.ts';
import { wayHome } from './deck-ways.ts';
import { RAFT_HALF } from './honeycomb.ts';
import { RACK_VARIANTS, SKIFF_VARIANTS } from './objects/deck-things.ts';
import { DECK_HEIGHT } from './objects/rafts.ts';
import type { Placement } from './settlement.ts';

/** From the middle of a raft to a skiff at its side, and from the gate along that side, in meters. */
const SKIFF_AT = { out: RAFT_HALF + 0.95, along: 4.9 };
/** From the middle to the rack in a corner of the deck, in meters. */
const RACK_OUT = 23.2;
/** Where a lamp stands beside the gate, in meters: out from the middle, and along the side. */
const LAMP_AT = { out: RAFT_HALF - 0.75, along: -1.4 };
/** Days after which people have made room for more than what they need at once. */
const SETTLED_DAYS = 200;
/** The lane that the visitor looks along lies on this side of the first neighbor. */
const LANE = { cell: 1, side: 2 };

export function keptOnDecks(
  structures: readonly Structure[],
  rafts: readonly RaftLife[],
  front: number,
  level: (x: number, z: number) => number,
): Placement[] {
  const things: Placement[] = [];
  const wind = windAtSea(front);
  const home = wayHome(rafts.map(({ cell }) => cell));
  for (const raft of rafts) {
    const still = level(raft.x, raft.z);
    const luck = new RandomStream('kept on a raft', raft.id);
    /** Stands something beside a side of the raft: meters along it, and out from the middle. */
    const beside = (
      kind: Placement['kind'],
      variant: number,
      side: number,
      { out, along }: { out: number; along: number },
      y: number,
      turn: number,
      from: number,
      until: number,
    ): void => {
      const angle = front + (side * Math.PI) / 3;
      const [s, c] = [Math.sin(angle), Math.cos(angle)];
      if (from + 100 > until) return;
      things.push({
        kind,
        variant,
        structure: raft.id,
        x: raft.x + out * s + along * c,
        y: still + y,
        z: raft.z + out * c - along * s,
        heading: angle + turn,
        scale: 1,
        from,
        until,
      });
    };

    const out = home.get(raft.cell);
    if (raft.cell !== 0 && out !== undefined)
      beside('deck-lamp', 0, out, LAMP_AT, DECK_HEIGHT, 0, raft.from, raft.until);

    // The side that lies most in the lee, as long as no other raft comes to lie there.
    const lee = (side: number): number => Math.cos(front + (side * Math.PI) / 3 - wind);
    const arrives = (side: number): number =>
      Math.min(
        ...rafts
          .filter(({ cell, until }) => cell === neighbors(raft.cell)[side] && until > raft.from)
          .map(({ from }) => from),
        Infinity,
      );
    const from = raft.from + (raft.from > 0 ? SETTLED_DAYS : 0);
    const best = [0, 1, 2, 3, 4, 5].sort((a, b) => lee(b) - lee(a))[0]!;
    const along = luck.chance(0.5) ? SKIFF_AT.along : -SKIFF_AT.along;
    if (lee(best) > 0.5)
      beside(
        'skiff',
        luck.integer(0, SKIFF_VARIANTS - 1),
        best,
        { ...SKIFF_AT, along },
        0,
        Math.PI / 2,
        from,
        Math.min(raft.until, arrives(best) - SETTLED_DAYS),
      );
    // One lies in the lane that the visitor looks along. No wave gets there.
    if (raft.cell === LANE.cell)
      beside(
        'skiff',
        1,
        LANE.side,
        { ...SKIFF_AT, along: -SKIFF_AT.along },
        0,
        Math.PI / 2,
        from,
        raft.until,
      );

    const eaten = structures
      .filter(({ kind, raft: on }) => on === raft.id && (kind === 'greenhouse' || kind === 'house'))
      .map(({ builtDay }) => builtDay);
    if (eaten.length === 0 || isOnAvenue(raft.cell)) continue;
    // Two corners of the deck are free. Of these, the one behind the other stays dry.
    const isRight = Math.cos(front + Math.PI / 2 - wind) > 0;
    const heading = front + (isRight ? Math.PI / 2 : -Math.PI / 2);
    things.push({
      kind: 'weed-rack',
      variant: luck.integer(0, RACK_VARIANTS - 1),
      structure: raft.id,
      x: raft.x + RACK_OUT * Math.sin(heading),
      y: still + DECK_HEIGHT,
      z: raft.z + RACK_OUT * Math.cos(heading),
      heading,
      scale: 1,
      from: Math.max(from, Math.min(...eaten)),
      until: raft.until,
    });
  }
  return things;
}

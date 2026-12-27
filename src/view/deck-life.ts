/**
 * What people keep on their rafts, each at a place that has a reason.
 *
 * Skiffs lie at the sides that no wind reaches. Weed dries beside the beds and the homes, on the
 * side of the deck that stays dry. Lanterns mark the rim for whoever comes home by boat, and the
 * bridges by which everybody goes home.
 */

import { neighbors, placeOf } from '../core/colony/honeycomb.ts';
import type { Structure } from '../core/colony/types.ts';
import { RandomStream } from '../core/random.ts';
import { SINKING_DAYS, windAtSea, type Fleet, type Mark, type RaftLife } from './afloat.ts';
import { RAFT_HALF, wayHome } from './honeycomb.ts';
import { objectModel } from './objects/catalog.ts';
import { FLOTSAM_VARIANTS, RACK_VARIANTS, SKIFF_VARIANTS } from './objects/deck-things.ts';
import { DECK_HEIGHT, RAFT_CORNER } from './objects/rafts.ts';
import type { Placement } from './settlement.ts';

/** From the middle of a raft to a skiff at its side, and from the gate along that side, in meters. */
const SKIFF_AT = { out: RAFT_HALF + 0.95, along: 4.9 };
/** From the middle to the rack in a corner of the deck, in meters. */
const RACK_OUT = 23.2;
/** So far aside, that nobody has to climb over sacks to open the hatch in that corner, in meters. */
const RACK_ASIDE = 1.85;
/** Where a lamp stands beside the gate, in meters: out from the middle, and along the side. */
const LAMP_AT = { out: RAFT_HALF - 0.75, along: -1.4 };
/**
 * From the middle of a raft to the lantern in its outermost corner, in meters. The post of the rail
 * stands behind it.
 */
const LANTERN_OUT = RAFT_CORNER - 1.3;
/**
 * What floats up from a raft that went down: how many pieces, how far from the middle of the gap the
 * waves push them together, how wide they lie there, in meters, and for how many days.
 */
const FLOTSAM = { pieces: 9, out: [16.5, 22.4], wide: 11, days: [70, 420] } as const;

/** Days after which people have made room for more than what they need at once. */
const SETTLED_DAYS = 200;
/** Versions of `raft-edge`: what people keep at the edge of a raft. */
const EDGE = { fenders: 0, ladder: 1, bollards: 2, lifeline: 3 } as const;
type EdgeKind = keyof typeof EDGE;
/** Only rafts in the first cells get them, except for bollards. */
const EDGED_CELLS = 7;
/** Middles between two posts of the rail, from the gate along the side, in meters. See `railPosts`. */
const BAY = { fourth: 8.405, last: 12.665 };
/** The first day on which another raft comes to lie at that side. */
const arrivalBeside = (raft: RaftLife, side: number, rafts: readonly RaftLife[]): number =>
  Math.min(
    ...rafts
      .filter(({ cell, until }) => cell === neighbors(raft.cell)[side] && until > raft.from)
      .map(({ from }) => from),
    Infinity,
  );

/** A row of breakwaters before the raft that the waves reach first. */
export interface Barrier {
  /** The free cell in which it lies. */
  cell: number;
  /** The raft behind it, and the side of that raft. */
  raft: number;
  side: number;
  x: number;
  z: number;
  /** Direction that it faces, toward the open sea. */
  heading: number;
  from: number;
  until: number;
}
/** Water between a raft and the middle of its breakwater, and length of a row, in meters. */
const BARRIER = { off: 7, long: 34, gap: 0.5 };

/** Where breakwaters lie over the years. When a raft comes to lie farther out, people haul them there. */
export function barriersOf(rafts: readonly RaftLife[], front: number): Barrier[] {
  const wind = windAtSea(front);
  const against = ({ x, z }: RaftLife): number => -(x * Math.sin(wind) + z * Math.cos(wind));
  const facing = (side: number): number => -Math.cos(front + (side * Math.PI) / 3 - wind);
  const side = [0, 1, 2, 3, 4, 5].sort((a, b) => facing(b) - facing(a))[0]!;
  const heading = front + (side * Math.PI) / 3;
  return rafts.flatMap((raft): Barrier[] => {
    const farther = rafts.filter((other) => against(other) > against(raft) + 1);
    if (farther.some(({ from, until }) => from <= raft.from && until > raft.from)) return [];
    const from = raft.from + SETTLED_DAYS;
    const next = farther.filter((other) => other.from > raft.from).map((other) => other.from);
    const until = Math.min(raft.until, arrivalBeside(raft, side, rafts), ...next);
    if (from >= until) return [];
    const out = RAFT_HALF + BARRIER.off;
    return [
      {
        cell: neighbors(raft.cell)[side]!,
        raft: raft.id,
        side,
        x: raft.x + out * Math.sin(heading),
        z: raft.z + out * Math.cos(heading),
        heading,
        from,
        until,
      },
    ];
  });
}

/** The lengths of which each breakwater consists, side by side. */
function rowsOf(
  barriers: readonly Barrier[],
  level: (x: number, z: number) => number,
): Placement[] {
  if (barriers.length === 0) return [];
  const step = objectModel('breakwater').width + BARRIER.gap;
  const count = Math.max(1, Math.floor((BARRIER.long + BARRIER.gap) / step));
  return barriers.flatMap(({ raft, x, z, heading, from, until }) =>
    Array.from({ length: count }, (_, i): Placement => {
      const along = (i - (count - 1) / 2) * step;
      return {
        kind: 'breakwater',
        variant: i,
        structure: raft,
        x: x + along * Math.cos(heading),
        y: level(x, z),
        z: z - along * Math.sin(heading),
        heading,
        scale: 1,
        from,
        until,
      };
    }),
  );
}

/** What people keep on their rafts and beside them, over all the years of a town. */
export function keptOnDecks(
  structures: readonly Structure[],
  { rafts, front, corner, marks }: Fleet,
  level: (x: number, z: number) => number,
): Placement[] {
  const barriers = barriersOf(rafts, front);
  const things = rowsOf(barriers, level);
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

    // One lantern for each raft. The outer ones mark the rim for whoever comes home by boat, and
    // the inner ones stand at the bridge by which everybody goes home.
    const [q, r] = placeOf(raft.cell);
    const isOuter = Math.max(Math.abs(q), Math.abs(r), Math.abs(q + r)) >= corner[1];
    if (isOuter) {
      const outward = Math.atan2(raft.x, raft.z);
      const value = (angle: number): number =>
        Math.cos(angle - outward) - 0.1 * Math.cos(angle - wind);
      const angle = [0, 1, 2, 3, 4, 5]
        .map((i) => front + ((2 * i + 1) * Math.PI) / 6)
        .sort((a, b) => value(b) - value(a))[0]!;
      things.push({
        kind: 'deck-lamp',
        // The higher one with two lights, which boats see from far out.
        variant: 1,
        structure: raft.id,
        x: raft.x + LANTERN_OUT * Math.sin(angle),
        y: still + DECK_HEIGHT,
        z: raft.z + LANTERN_OUT * Math.cos(angle),
        // It faces the sea.
        heading: angle,
        scale: 1,
        from: raft.from,
        until: raft.until + SINKING_DAYS,
      });
    } else if (raft.cell !== 0)
      beside(
        'deck-lamp',
        0,
        home.get(raft.cell)!,
        LAMP_AT,
        DECK_HEIGHT,
        0,
        raft.from,
        raft.until + SINKING_DAYS,
      );

    // The side that lies most in the lee, as long as no other raft comes to lie there.
    const lee = (side: number): number => Math.cos(front + (side * Math.PI) / 3 - wind);
    const arrives = (side: number): number => arrivalBeside(raft, side, rafts);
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

    /** A thing at the edge. It lies on the deck, or hangs down from it. */
    const atEdge = (
      kind: EdgeKind,
      side: number,
      place: number,
      span: { from: number; until: number },
    ): void =>
      beside(
        'raft-edge',
        EDGE[kind],
        side,
        { out: RAFT_HALF, along: place },
        DECK_HEIGHT,
        0,
        span.from,
        span.until,
      );
    // What hangs at the edge goes down with its raft.
    const down = raft.until + SINKING_DAYS;
    if (raft.cell < EDGED_CELLS) {
      atEdge('fenders', (raft.cell + 2) % 6, BAY.last, { from, until: down });
      atEdge('lifeline', (raft.cell + 1) % 6, BAY.fourth, { from, until: down });
      // A ladder needs open water before it.
      atEdge('ladder', best, 0, { from, until: Math.min(down, arrives(best) - SETTLED_DAYS) });
    }

    // The lines that hold a breakwater are made fast on the raft behind it.
    for (const { raft: behind, side, from: since, until } of barriers)
      if (behind === raft.id)
        for (const place of [-BAY.fourth, BAY.fourth])
          atEdge('bollards', side, place, {
            from: since,
            until: until < raft.until ? until : down,
          });

    const eaten = structures
      .filter(({ kind, raft: on }) => on === raft.id && (kind === 'greenhouse' || kind === 'house'))
      .map(({ builtDay }) => builtDay);
    if (eaten.length === 0) continue;
    // Two corners of the deck are free. Of these, the one behind the other stays dry.
    const isRight = Math.cos(front + Math.PI / 2 - wind) > 0;
    const heading = front + (isRight ? Math.PI / 2 : -Math.PI / 2);
    things.push({
      kind: 'weed-rack',
      variant: luck.integer(0, RACK_VARIANTS - 1),
      structure: raft.id,
      x: raft.x + RACK_OUT * Math.sin(heading) + RACK_ASIDE * Math.cos(heading),
      y: still + DECK_HEIGHT,
      z: raft.z + RACK_OUT * Math.cos(heading) - RACK_ASIDE * Math.sin(heading),
      heading,
      scale: 1,
      from: Math.max(from, Math.min(...eaten)),
      until: raft.until + SINKING_DAYS,
    });
  }
  things.push(...flotsamOf(rafts, marks, front, level));
  return things;
}

/**
 * Wood, drums, and boards drift with the wind to the far side of the gap, where another raft holds
 * them. People fish them out one by one, because here nobody throws away a board.
 */
function flotsamOf(
  rafts: readonly RaftLife[],
  marks: readonly Mark[],
  front: number,
  level: (x: number, z: number) => number,
): Placement[] {
  const wind = windAtSea(front);
  return marks.flatMap(({ id, cell, from, until }): Placement[] => {
    const lost = rafts.find((raft) => raft.id === id)!;
    const sides = [0, 1, 2, 3, 4, 5]
      .map((side) => ({ other: neighbors(cell)[side], angle: front + (side * Math.PI) / 3 }))
      .filter(({ other, angle }) => {
        const holds = rafts.some((r) => r.cell === other && r.from <= from && r.until > from);
        return holds && Math.cos(angle - wind) > 0.4;
      });
    if (sides.length === 0) return [];
    const luck = new RandomStream('flotsam', id);
    return Array.from({ length: FLOTSAM.pieces }, (_, i): Placement => {
      const { angle } = sides[i % sides.length]!;
      const [s, c] = [Math.sin(angle), Math.cos(angle)];
      const out = luck.between(...FLOTSAM.out);
      const along = luck.between(-1, 1) * FLOTSAM.wide;
      const [x, z] = [lost.x + out * s + along * c, lost.z + out * c - along * s];
      return {
        ...{ kind: 'flotsam', variant: i % FLOTSAM_VARIANTS, structure: null },
        ...{ x, y: level(x, z), z, heading: luck.uniform() * Math.PI * 2, scale: 1, from },
        until: Math.min(until, from + luck.between(...FLOTSAM.days)),
      };
    });
  });
}

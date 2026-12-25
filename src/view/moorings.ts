/**
 * The lines of a floating town.
 *
 * Every raft ties up at the raft that it came to. The rest hangs down, and each piece of it has a
 * reason that one can see. From a deck with a water plant, a line with a net reaches into the clouds
 * 900 m below and combs droplets out of them, which is all the water there is. Works let go of waste
 * through a hose. Baskets go from deck to deck, because rafts hang at different heights. Weights keep
 * light decks from swinging. And the first raft lets instruments down, because it had to know first
 * what the air is like below.
 *
 * Air near the clouds moves more slowly than the town, so the nets also give it something to pull on:
 * that is why a wind is left on its decks into which all noses point, and why these lines trail ahead.
 */

import { RandomStream } from '../core/random.ts';
import { DECK, inFrame, windwardAloft, type Deck } from './aloft.ts';
import type { ObjectKind } from './objects/catalog.ts';
import {
  HANGING,
  MOORING_LENGTH,
  PLUMB_LAG,
  PLUMB_LENGTH,
  mooringFor,
  mooringRise,
  type Hanging,
} from './objects/ropes.ts';

/** A line, as a thing that stands in the picture from some day on. */
export interface Line {
  kind: ObjectKind;
  variant: number;
  x: number;
  y: number;
  z: number;
  heading: number;
  scale: number;
  from: number;
}

/** Lines are tied to the stays of an envelope, this high above the deck, in meters. */
const TIED = { least: 1.2, most: 7 };
/** What the lines need to know of a raft: which one it is tied to, and whether people live on it. */
export interface Moored {
  parent: number | null;
  homes: boolean;
}

/** The corner of a deck that is closest to another deck. */
function cornerTowards(deck: Deck, to: Deck): { x: number; z: number } {
  let best = { x: deck.x, z: deck.z };
  let least = Infinity;
  for (const right of [-1, 1])
    for (const ahead of [-1, 1]) {
      const at = inFrame(deck.heading, right * 16.1, ahead * (DECK.depth / 2 - 0.4));
      const corner = { x: deck.x + at.x, z: deck.z + at.z };
      const far = Math.hypot(corner.x - to.x, corner.z - to.z);
      if (far >= least) continue;
      least = far;
      best = corner;
    }
  return best;
}

/** Share of the rafts from which nothing hangs that one could see from afar. */
const BARE = 0.45;

/** What hangs from a raft besides the net of a water plant, if anything. */
function hangingFrom(raft: number, homes: boolean, random: RandomStream): number | null {
  const pick = (what: Hanging): number => {
    const kinds = HANGING.flatMap((one, i) => (one.what === what ? [i] : []));
    return kinds[random.integer(0, kinds.length - 1)]!;
  };
  if (raft === 0) return pick('sampler');
  if (random.chance(BARE)) return null;
  if (!homes) return pick('drain');
  return pick(random.chance(0.6) ? 'basket' : 'weight');
}

/**
 * Lays all lines. `from` holds the day on which each deck is there, and `waters` the day on which a
 * deck got a water plant.
 */
export function layLines(
  decks: readonly Deck[],
  from: readonly (number | undefined)[],
  waters: ReadonlyMap<number, number>,
  rafts: readonly Moored[],
  front: number,
  key: string,
): Line[] {
  const lines: Line[] = [];
  const there = decks.flatMap((deck, i) =>
    from[i] === undefined ? [] : [{ deck, day: from[i], water: waters.get(i) }],
  );
  rafts.forEach(({ parent, homes }, raft) => {
    const own = there.filter(({ deck }) => deck.raft === raft);
    const head = own[0];
    if (!head) return;
    const random = new RandomStream(key, 'hanging', raft);
    const plain = { heading: head.deck.heading, scale: 1 };
    // One net is enough for a raft, below the first of its water plants.
    const wet = own.find(({ water }) => water !== undefined);
    if (wet) {
      const heading = windwardAloft(front);
      const lag = inFrame(heading, 0, PLUMB_LAG);
      const under = inFrame(wet.deck.heading, -9, -DECK.depth / 2 + 1);
      lines.push({
        ...plain,
        kind: 'plumb-line',
        variant: 0,
        x: wet.deck.x + under.x + lag.x,
        y: wet.deck.y - 1 - PLUMB_LENGTH,
        z: wet.deck.z + under.z + lag.z,
        heading,
        from: wet.water!,
      });
    }
    const variant = hangingFrom(raft, homes, random);
    if (variant !== null) {
      // From an edge of the deck, where somebody can reach it.
      const at = inFrame(head.deck.heading, random.between(-13, 12), DECK.depth / 2 - 0.6);
      lines.push({
        ...plain,
        kind: 'hanging',
        variant,
        x: head.deck.x + at.x,
        y: head.deck.y - 0.6 - HANGING[variant]!.length,
        z: head.deck.z + at.z,
        from: head.day,
      });
    }
    if (parent === null) return;
    // The shortest way between both rafts, among the decks that are there first.
    let best: { a: (typeof there)[number]; b: (typeof there)[number] } | null = null;
    let least = Infinity;
    for (const a of own)
      for (const b of there) {
        if (b.deck.raft !== parent) continue;
        const wait = Math.max(a.day, b.day) - head.day;
        const far = Math.hypot(a.deck.x - b.deck.x, a.deck.z - b.deck.z) + (wait > 0 ? 200 : 0);
        if (far >= least) continue;
        least = far;
        best = { a, b };
      }
    if (!best) return;
    const [start, end] = [
      cornerTowards(best.a.deck, best.b.deck),
      cornerTowards(best.b.deck, best.a.deck),
    ];
    const [x, z] = [end.x - start.x, end.z - start.z];
    const length = Math.hypot(x, z);
    const between = best.b.deck.y - best.a.deck.y;
    const slope = mooringFor(between / length);
    // Both ends slide along the stays until the line fits.
    const middle = (TIED.least + TIED.most) / 2;
    const over = (mooringRise(slope) * length - between) / 2;
    lines.push({
      kind: 'mooring',
      variant: slope,
      x: start.x,
      y: best.a.deck.y + middle - over,
      z: start.z,
      heading: Math.atan2(x, z),
      scale: length / MOORING_LENGTH,
      from: Math.max(best.a.day, best.b.day),
    });
  });
  return lines;
}

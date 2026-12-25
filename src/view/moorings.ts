/**
 * The lines of a floating town.
 *
 * Every raft ties up at the raft that it came to. From the first one, and from all that carry works,
 * a line with a net hangs into the clouds 900 m below. The net combs droplets out of the cloud, which
 * is all the water there is. Air down there moves more slowly than the town, so the lines also give it
 * something to pull on: that is why a wind is left on its decks into which all noses point, and why the
 * lines trail ahead of them.
 */

import { DECK, inFrame, windwardAloft, type Deck } from './aloft.ts';
import type { ObjectKind } from './objects/catalog.ts';
import { MOORING_LENGTH, PLUMB_LAG, PLUMB_LENGTH, mooringFor, mooringRise } from './objects/ropes.ts';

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
/** Every so many long lines, one carries lanterns, so that ships see the height at night. */
const LANTERNS_EVERY = 4;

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

/** Lays all lines. `from` holds the day on which each deck is there. */
export function layLines(
  decks: readonly Deck[],
  from: readonly (number | undefined)[],
  rafts: readonly Moored[],
  front: number,
): Line[] {
  const lines: Line[] = [];
  const there = decks.flatMap((deck, i) => (from[i] === undefined ? [] : [{ deck, day: from[i] }]));
  let plumbs = 0;
  rafts.forEach(({ parent, homes }, raft) => {
    const own = there.filter(({ deck }) => deck.raft === raft);
    const head = own[0];
    if (!head) return;
    if (parent === null || !homes) {
      const heading = windwardAloft(front);
      const lag = inFrame(heading, 0, PLUMB_LAG);
      const under = inFrame(head.deck.heading, -9, -DECK.depth / 2 + 1);
      lines.push({
        kind: 'plumb-line',
        variant: plumbs % LANTERNS_EVERY === 0 ? 1 : 0,
        x: head.deck.x + under.x + lag.x,
        y: head.deck.y - 1 - PLUMB_LENGTH,
        z: head.deck.z + under.z + lag.z,
        heading,
        scale: 1,
        from: head.day,
      });
      plumbs += 1;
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
    const variant = mooringFor(between / length);
    // Both ends slide along the stays until the line fits.
    const middle = (TIED.least + TIED.most) / 2;
    const over = (mooringRise(variant) * length - between) / 2;
    lines.push({
      kind: 'mooring',
      variant,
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

/** Ways of a few steps between things that stand close together, around all of them. */

import type { Spot } from './together.ts';

/** A box on the ground that nobody walks through. Its width lies along x where `heading` is 0. */
export interface Block {
  x: number;
  z: number;
  heading: number;
  width: number;
  depth: number;
  /** Whether people squeeze past it where nothing else leaves a way, because it can be moved. */
  isLoose?: boolean;
}

/**
 * How far the middle of somebody stays away from a box, and how far around its corners they go, in
 * meters. They cut corners, see `curveAt`, so the second is larger.
 */
const ROOM = [
  { body: 0.6, corner: 0.85 },
  { body: 0.3, corner: 0.5 },
  { body: 0.1, corner: 0.42 },
  { body: 0.02, corner: 0.42 },
] as const;

/** A place in the space of a box, as meters along its width and its depth. */
function inside({ x, z, heading }: Block, [atX, atZ]: Spot): Spot {
  const [sin, cos] = [Math.sin(heading), Math.cos(heading)];
  const [dx, dz] = [atX - x, atZ - z];
  return [cos * dx - sin * dz, sin * dx + cos * dz];
}

/** A place that a box holds `right` of its middle and `ahead` of it. */
export function besideOf(
  { x, z, heading }: Pick<Block, 'x' | 'z' | 'heading'>,
  right: number,
  ahead: number,
): Spot {
  const [sin, cos] = [Math.sin(heading), Math.cos(heading)];
  return [x + cos * right + sin * ahead, z - sin * right + cos * ahead];
}

/** How far a place is from a box, in meters, or 0 in it. */
function awayFrom(block: Block, at: Spot): number {
  const [right, ahead] = inside(block, at);
  return Math.hypot(
    Math.max(0, Math.abs(right) - block.width / 2),
    Math.max(0, Math.abs(ahead) - block.depth / 2),
  );
}

/** Whether a straight way leads through a box, or closer to it than `apart`. */
export function isThrough(block: Block, from: Spot, to: Spot, apart = 0): boolean {
  return isAcross(block, inside(block, from), inside(block, to), apart);
}

/** The same for a way in the space of the box. It is asked thousands of times for a single way. */
function isAcross({ width, depth }: Block, a: Spot, b: Spot, apart: number): boolean {
  let enters = 0;
  let leaves = 1;
  for (let axis = 0; axis < 2; axis += 1) {
    const from = a[axis]!;
    const way = b[axis]! - from;
    const half = (axis === 0 ? width : depth) / 2 + apart;
    if (Math.abs(way) < 1e-9) {
      if (Math.abs(from) >= half) return false;
      continue;
    }
    const s = (-half - from) / way;
    const t = (half - from) / way;
    enters = Math.max(enters, Math.min(s, t));
    leaves = Math.min(leaves, Math.max(s, t));
    if (enters >= leaves) return false;
  }
  return true;
}

/** Whether a place is in a box. */
export const isIn = (block: Block, at: Spot, apart = 0): boolean => isThrough(block, at, at, apart);

/**
 * The shortest way from one place to another around all boxes, with both of its ends. Where it is
 * too narrow for a body between them, people squeeze through. Whoever stands in a box steps out of it
 * first, by its nearest side.
 */
export function routeAround(blocks: readonly Block[], from: Spot, to: Spot): Spot[] {
  const [out, into] = [stepOut(blocks, from), stepOut(blocks, to)];
  const [start, end] = [out ?? from, into ?? to];
  let way = search(blocks, start, end);
  if (!way) {
    // The smallest thing that opens a way is the one that people squeeze past.
    const loose = blocks.filter(({ isLoose }) => isLoose);
    loose.sort((a, b) => a.width * a.depth - b.width * b.depth);
    const without = [...loose.map((one) => [one]), loose];
    for (const some of without)
      way ??= search(
        blocks.filter((block) => !some.includes(block)),
        start,
        end,
      );
  }
  way ??= [start, end];
  return [...(out ? [from] : []), ...way, ...(into ? [to] : [])];
}

/** Where somebody is who has stepped out of the boxes that they stand in, or null for whoever is free. */
function stepOut(blocks: readonly Block[], at: Spot): Spot | null {
  const own = blocks.filter((block) => isIn(block, at));
  if (own.length === 0) return null;
  const others = blocks.filter((block) => !own.includes(block));
  for (const { corner } of [...ROOM, { corner: 0.1 }]) {
    const exits = own.flatMap((block) => {
      const [right, ahead] = inside(block, at);
      const [x, z] = [block.width / 2 + corner, block.depth / 2 + corner];
      const sides: Spot[] = [
        [x, ahead],
        [-x, ahead],
        [right, z],
        [right, -z],
      ];
      return sides.map(([a, b]) => besideOf(block, a, b));
    });
    const [nearest] = exits
      .filter(
        (exit) =>
          !blocks.some((block) => isIn(block, exit)) &&
          !others.some((block) => isThrough(block, at, exit)),
      )
      .sort((a, b) => apart(a, at) - apart(b, at));
    if (nearest) return nearest;
  }
  return null;
}

const apart = (a: Spot, b: Spot): number => Math.hypot(a[0] - b[0], a[1] - b[1]);

/** The shortest way with room for a body, or null if there is none at all. */
function search(blocks: readonly Block[], from: Spot, to: Spot): Spot[] | null {
  for (const { body, corner } of ROOM) {
    // Whoever stands close to a thing, because of what they do there, may leave it as close to it.
    const aparts = blocks.map((block) =>
      Math.min(body, ...[from, to].map((end) => Math.max(0, awayFrom(block, end) - 0.02))),
    );
    if (!blocks.some((block, i) => isThrough(block, from, to, aparts[i]))) return [from, to];
    const corners = blocks.flatMap((block) =>
      [-1, 1].flatMap((right) =>
        [-1, 1].map((ahead) =>
          besideOf(block, right * (block.width / 2 + corner), ahead * (block.depth / 2 + corner)),
        ),
      ),
    );
    const nodes = [
      from,
      to,
      ...corners.filter((spot) => !blocks.some((block, i) => isIn(block, spot, aparts[i]))),
    ];
    // Each corner is asked about many times, so its place in the space of every box is kept.
    const seenFrom = blocks.map((block) => nodes.map((spot) => inside(block, spot)));
    const isFree = (a: number, b: number): boolean =>
      !blocks.some((block, i) => isAcross(block, seenFrom[i]![a]!, seenFrom[i]![b]!, aparts[i]!));
    const left = nodes.map((spot) => apart(spot, to));
    const far = nodes.map(() => Infinity);
    const before = nodes.map(() => -1);
    const open = new Set(nodes.keys());
    far[0] = 0;
    while (open.size > 0) {
      // What leads toward the end comes first. No way is shorter than the straight one, so whatever
      // comes later than the end is a longer way.
      let next = -1;
      let least = Infinity;
      for (const i of open) if (far[i]! + left[i]! < least) [next, least] = [i, far[i]! + left[i]!];
      if (next < 0) break;
      open.delete(next);
      if (next === 1) {
        const way: Spot[] = [];
        for (let i = 1; i >= 0; i = before[i]!) way.unshift(nodes[i]!);
        return way;
      }
      for (const i of open) {
        const long = far[next]! + apart(nodes[next]!, nodes[i]!);
        // Neither does anybody look for a way that is longer than one to the end that they know.
        if (long >= far[i]! || long + left[i]! >= far[1]! + 1e-9 || !isFree(next, i)) continue;
        far[i] = long;
        before[i] = next;
      }
    }
  }
  return null;
}

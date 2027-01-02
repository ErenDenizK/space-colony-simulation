/** What people have in their hands, pull, or put up: which one is which, and who has hold of it. */

import { objectModel, type ObjectKind } from '../../src/view/objects/catalog.ts';
import { MOST_ACTS, type RaisedModel } from '../../src/view/objects/raising.ts';
import { besideOf } from '../../src/view/routes.ts';
import type { Placement } from '../../src/view/settlement.ts';
import { within } from './solids.ts';

type Point = readonly [x: number, y: number, z: number];

/** What moves and is in nobody's hands. All others need somebody, also kinds that come later. */
const BY_ITSELF: ReadonlySet<ObjectKind> = new Set<ObjectKind>([
  ...(['walker', 'rover', 'person', 'sitter', 'bench', 'pennant', 'landing-ship'] as const),
  ...(['spoil-heap', 'boulder', 'stone', 'skiff', 'mast', 'watch-spar', 'ship-hull'] as const),
]);
export const isOfHands = ({ kind }: Placement): boolean => !BY_ITSELF.has(kind);

/** What lies along x from its beginning. Everything else has its middle at its place. */
const BARS: ReadonlySet<ObjectKind> = new Set<ObjectKind>([
  ...(['scaffold-stick', 'fork-part', 'rake', 'rammer', 'dolly', 'cloth-roll'] as const),
]);
/** Somebody has hold of a thing whose edge is no farther from their middle than this, in meters. */
const REACH = 1.2;
/** Nobody reaches higher than this above their feet, in meters. */
const HIGH = 2.5;
/** What is closer together than this lies on or pushes the other, in meters. */
const TOUCHES = 0.4;
/** A change smaller than this is none: meters and radians. The ground below may settle by it. */
const STILL = { meters: 2e-3, settles: 0.03, radians: 2e-3 };

/** The two ends of a bar. */
function endsOf({ kind, variant, x, y, z, heading, roll = 0, scale }: Placement): [Point, Point] {
  const long = (objectModel(kind, variant).width / 2) * scale;
  const flat = Math.cos(roll) * long;
  return [
    [x, y, z],
    [x + Math.cos(heading) * flat, y + Math.sin(roll) * long, z - Math.sin(heading) * flat],
  ];
}

/** Where a strip of cloth hangs that goes up, and everything else where it is. */
export function placeOf(one: Placement): { x: number; z: number } {
  if (one.kind !== 'cloth-act') return one;
  const { acts } = objectModel('site-cloth', Math.floor(one.variant / MOST_ACTS)) as RaisedModel;
  const { at } = acts[one.variant % MOST_ACTS]!;
  const [x, z] = besideOf(one, at[0], at[2]);
  return { x, z };
}

/** Places on a thing, close enough together to find whatever touches it. */
function pointsOn(one: Placement): Point[] {
  if (BARS.has(one.kind)) {
    const [a, b] = endsOf(one);
    const count = Math.max(1, Math.ceil(Math.hypot(b[0] - a[0], b[1] - a[1], b[2] - a[2]) / 0.4));
    return Array.from({ length: count + 1 }, (_, i): Point => {
      const share = i / count;
      return [0, 1, 2].map((k) => a[k]! + (b[k]! - a[k]!) * share) as unknown as Point;
    });
  }
  const { width, depth, height } = objectModel(one.kind, one.variant);
  return [-0.5, 0, 0.5].flatMap((u) =>
    [-0.5, 0, 0.5].flatMap((v) => {
      const [x, z] = besideOf(one, u * width * one.scale, v * depth * one.scale);
      return [0, height * one.scale].map((up): Point => [x, one.y + up, z]);
    }),
  );
}

/** How far a place is from a thing, in meters. */
function awayFrom(one: Placement, [x, y, z]: Point): number {
  if (one.kind === 'cloth-act') {
    const at = placeOf(one);
    return Math.hypot(at.x - x, at.z - z);
  }
  if (BARS.has(one.kind)) {
    const [a, b] = endsOf(one);
    const way = [b[0] - a[0], b[1] - a[1], b[2] - a[2]] as const;
    const long = way[0] ** 2 + way[1] ** 2 + way[2] ** 2;
    const along = (x - a[0]) * way[0] + (y - a[1]) * way[1] + (z - a[2]) * way[2];
    const share = Math.min(1, Math.max(0, along / Math.max(1e-9, long)));
    return Math.hypot(
      a[0] + way[0] * share - x,
      a[1] + way[1] * share - y,
      a[2] + way[2] * share - z,
    );
  }
  const { width, depth, height } = objectModel(one.kind, one.variant);
  const [right, ahead] = within({ ...one, scale: 1 }, x, z);
  return Math.hypot(
    Math.max(0, Math.abs(right) - (width * one.scale) / 2),
    Math.max(0, Math.abs(ahead) - (depth * one.scale) / 2),
    Math.max(0, one.y - y, y - one.y - height * one.scale),
  );
}

/** The height of its lowest place. */
export function lowestOf(one: Placement): number {
  return BARS.has(one.kind) ? Math.min(...endsOf(one).map(([, y]) => y)) : one.y;
}

/** Whether somebody can have a hand on a thing. */
export function isAtHand(one: Placement, people: readonly Placement[]): boolean {
  const { x: atX, z: atZ } = placeOf(one);
  return people.some((by) => {
    if (Math.hypot(by.x - atX, by.z - atZ) > 12) return false;
    if (one.kind === 'cloth-act') return awayFrom(one, [by.x, by.y, by.z]) < REACH;
    if (!BARS.has(one.kind)) {
      // Whatever height it has, its edge on the ground counts.
      const up = Math.max(one.y, by.y);
      return one.y - by.y < HIGH && awayFrom(one, [by.x, up, by.z]) < REACH;
    }
    return [0.3, 0.8, 1.3, 1.8].some((up) => awayFrom(one, [by.x, by.y + up, by.z]) < REACH);
  });
}

export const isTouching = (one: Placement, other: Placement): boolean =>
  pointsOn(one).some((point) => awayFrom(other, point) < TOUCHES) ||
  pointsOn(other).some((point) => awayFrom(one, point) < TOUCHES);

/**
 * Of some things that move, those that nobody moves: nobody has a hand on them, nor on anything
 * that carries or pushes them.
 */
export function unheld(
  moved: readonly Placement[],
  people: readonly Placement[],
): readonly Placement[] {
  let left = moved.filter((one) => !isAtHand(one, people));
  let held = moved.filter((one) => !left.includes(one));
  while (left.length > 0 && held.length > 0) {
    const next = left.filter((one) => held.some((other) => isTouching(one, other)));
    left = left.filter((one) => !next.includes(one));
    held = next;
  }
  return left;
}

/** How far the middle of a thing has gone, in meters. The ends of a bar swing around whoever turns. */
export function stepOf(old: Placement, now: Placement): number {
  const middle = (one: Placement): Point => {
    if (!BARS.has(one.kind)) return [one.x, one.y, one.z];
    const [a, b] = endsOf(one);
    return [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2, (a[2] + b[2]) / 2];
  };
  const [a, b] = [middle(old), middle(now)];
  return Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);
}

/** Whether a thing is not as it was. */
export function hasMoved(old: Placement, now: Placement): boolean {
  const far = Math.hypot(old.x - now.x, old.z - now.z);
  const turned = Math.abs(Math.sin((old.heading - now.heading) / 2)) * 2;
  return (
    far > STILL.meters ||
    Math.abs(old.y - now.y) > STILL.settles ||
    turned > STILL.radians ||
    Math.abs((old.roll ?? 0) - (now.roll ?? 0)) > STILL.radians ||
    (old.built ?? 1) !== (now.built ?? 1) ||
    old.variant !== now.variant
  );
}

/** What has become of things from one picture to the next. */
export interface Matched {
  /** Things that are in both pictures. */
  pairs: { old: Placement; now: Placement }[];
  come: Placement[];
  gone: Placement[];
}

/** What is so close to where something of its kind was is the same thing with another load. */
const SAME_PLACE = 0.4;

/**
 * Finds for each thing the one of the last picture that it was. Things of one kind look the same, so
 * those belong together that are nearest to each other, and what is left has come or gone.
 */
export function matched(before: readonly Placement[], now: readonly Placement[]): Matched {
  const pairs: Matched['pairs'] = [];
  const left = new Map<string, Placement[]>();
  const nameOf = ({ kind, variant }: Placement): string => `${kind} ${variant}`;
  for (const old of before) {
    const same = left.get(nameOf(old));
    if (same) same.push(old);
    else left.set(nameOf(old), [old]);
  }
  const take = (list: Placement[], old: Placement): void => void list.splice(list.indexOf(old), 1);
  // Most things stand still, and nobody has to look for them.
  const moving = now.filter((one) => {
    const same = left.get(nameOf(one));
    const old = same?.find(({ x, y, z }) => x === one.x && y === one.y && z === one.z);
    if (!old) return true;
    take(same!, old);
    pairs.push({ old, now: one });
    return false;
  });
  const near = moving
    .flatMap((one) =>
      (left.get(nameOf(one)) ?? []).map((old) => ({ old, now: one, step: stepOf(old, one) })),
    )
    .sort((a, b) => a.step - b.step);
  const found = new Set<Placement>();
  for (const { old, now: one } of near) {
    const same = left.get(nameOf(one))!;
    if (found.has(one) || !same.includes(old)) continue;
    found.add(one);
    take(same, old);
    pairs.push({ old, now: one });
  }
  const gone = [...left.values()].flat();
  const come: Placement[] = [];
  for (const one of moving) {
    if (found.has(one)) continue;
    const old = gone.find((other) => other.kind === one.kind && stepOf(other, one) < SAME_PLACE);
    if (!old) come.push(one);
    else {
      take(gone, old);
      pairs.push({ old, now: one });
    }
  }
  return { pairs, come, gone };
}

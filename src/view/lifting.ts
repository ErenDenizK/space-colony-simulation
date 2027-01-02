/**
 * How a bar gets to a place that is higher than two arms reach.
 *
 * Somebody stands it up outside the scaffold, takes it with a fork on a pole of several parts that
 * slide in each other, pushes it up, and turns it over once it is high enough. For the middle of a
 * roof nobody can stand below it, and a pole from the edge would go through the eave. So the inner
 * bar goes to the eave first, the outer one behind it, and both are pushed in together.
 */

import type { Triple } from '../../objects/src/body/skeleton.ts';
import { clamp, lerp, smoothstep } from '../core/math.ts';
import { alongRod, between, swung, turned, type Rod } from './carrying.ts';
import { FORK_LONG, FORK_PARTS } from './objects/haulage.ts';

/** Where in its time a bar stands, is up, and lies as it will, as shares. */
export const IS_STOOD = 0.3;
const IS_UP = 0.62;
const LIES = 0.9;
/** A bar stands and hangs so far outside the edge before it goes to its place, in meters. */
export const OUTSIDE = 0.22;
/** A bar that waits outside for its turn hangs above people and racks, in meters. */
const OVER_HEADS = 2.2;
/** A fork takes a bar no lower than this above the ground, in meters. */
const ABOVE_FORK = FORK_LONG + 0.15;
/** From the end of a bar to where a fork can hold it, in meters. */
const FROM_END = 0.12;

const towards = (a: Triple, b: Triple): { way: Triple; long: number } => {
  const [x, y, z] = [b[0] - a[0], b[1] - a[1], b[2] - a[2]];
  const long = Math.hypot(x, y, z) || 1;
  return { way: [x / long, y / long, z / long], long };
};

/** A bar to lift: where it belongs, and the direction out of the scaffold, as x and z. */
export interface Lifted {
  readonly to: Rod;
  readonly long: number;
  readonly out: readonly [number, number];
  /** Before whoever lifts it, as high as the edge there. */
  readonly edge: Triple;
  readonly floor: number;
  /** Whether it only waits there until it goes in, so a fork holds it where it goes over the edge. */
  readonly isWaiting?: boolean;
}
/** Where a bar is, and at how many meters from its beginning a fork holds it. */
interface Held {
  rod: Rod;
  at: number;
}

const beside = ([x, y, z]: Triple, [ox, oz]: Lifted['out'], by: number): Triple => [
  x + ox * by,
  y,
  z + oz * by,
];
/** The place on a bar that is nearest to the edge. */
function atEdge(rod: Rod, long: number, edge: Triple): number {
  const near = rod.way.reduce((sum, w, k) => sum + w * (edge[k]! - rod.at[k]!), 0);
  return clamp(near, FROM_END, long - FROM_END);
}

/** From a shoulder to a place at the edge, after a share of the time. */
export function lifted(bar: Lifted, from: Rod, share: number): Held {
  if (!goesDown(bar)) return raised(bar, from, share);
  // Whoever lifts it holds what will be its lower end.
  const { long } = bar;
  const { rod, at } = raised({ ...bar, to: turned(bar.to, long) }, turned(from, long), share);
  return { rod: turned(rod, long), at: long - at };
}

/** Whether a bar begins at its upper end. */
export const goesDown = ({ to }: Pick<Lifted, 'to'>): boolean => to.way[1] < -0.2;

function raised({ to, long, out, edge, floor, isWaiting }: Lifted, from: Rod, share: number): Held {
  const top = long - FROM_END;
  const isAlongWall = Math.abs(to.way[0] * out[0] + to.way[2] * out[1]) < 0.3;
  const last = isAlongWall && !isWaiting ? long / 2 : atEdge(to, long, edge);
  const up: Triple = [0, 1, 0];
  /** The bar of which a fork holds a place, so many meters from its beginning. */
  const heldAt = (place: Triple, way: Triple, at: number): Held => ({
    rod: { at: alongRod({ at: place, way }, -at), way },
    at,
  });
  // A short bar is held up in the hands, so that a fork has room below its end.
  const low: Triple = [edge[0], floor + Math.max(0.04 + top, ABOVE_FORK), edge[2]];
  if (share < IS_STOOD)
    return { rod: swung(from, heldAt(low, up, top).rod, share / IS_STOOD), at: top };
  const at = lerp(top, last, smoothstep(IS_STOOD, IS_UP, share));
  const goal = alongRod(to, last);
  // It never dips below the ground while the fork goes down along it.
  const high: Triple = [edge[0], Math.max(goal[1], floor + 0.04 + last), edge[2]];
  if (share < IS_UP) {
    const place = between(low, high, smoothstep(IS_STOOD, IS_UP, share));
    return heldAt([place[0], Math.max(place[1], floor + 0.04 + at), place[2]], up, at);
  }
  const tilted = smoothstep(IS_UP, LIES, share);
  const { way } = swung({ at: high, way: up }, to, (share - IS_UP) / (LIES - IS_UP));
  const before = isAlongWall && !isWaiting ? beside(goal, out, OUTSIDE) : goal;
  if (share < LIES) return heldAt(between(high, before, tilted), way, at);
  return heldAt(between(before, goal, smoothstep(LIES, 1, share)), to.way, last);
}

/** Where the outer bar of a roof waits with its far end at the eave. */
export function outside({ to, long, out, floor }: Lifted): Rod {
  const [x, y, z] = to.at;
  const back = y - to.way[1] * long;
  if (back >= floor + OVER_HEADS)
    return { at: [x - to.way[0] * long, back, z - to.way[2] * long], way: to.way };
  // Below a steep roof there is no room for it before the eave, so it lies along the wall.
  const at: Triple = [
    x - out[1] * long + out[0] * OUTSIDE,
    y,
    z + out[0] * long + out[1] * OUTSIDE,
  ];
  return { at, way: towards(at, to.at).way };
}

/** The outer bar on its way in, whose far end pushes the inner one, after a share of the time. */
export function pushedIn(bar: Lifted, share: number): Held {
  const t = smoothstep(0, 1, share);
  const from = outside(bar);
  const near = between(from.at, bar.to.at, t);
  const far = between(alongRod(from, bar.long), alongRod(bar.to, bar.long), t);
  const { way } = towards(near, far);
  const rod: Rod = { at: alongRod({ at: far, way }, -bar.long), way };
  return { rod, at: atEdge(rod, bar.long, bar.edge) };
}

/** The inner bar while the outer one pushes it from the eave to its place. */
export function pushedOn(bar: Lifted, outer: Lifted, share: number): Rod {
  const held = pushedIn(outer, share).rod;
  const { way } = swung({ at: bar.to.at, way: outer.to.way }, bar.to, share);
  return { at: alongRod(held, outer.long), way };
}

/**
 * The parts of a fork from the hands to what it holds, from the lowest one up. It gets no shorter
 * than one part. So for near things its foot goes down to the ground, and then back to whoever
 * looks in this direction.
 */
export function forkTo(tip: Triple, hands: Triple, floor: number, heading: number): Rod[] {
  const [backX, backZ] = [-Math.sin(heading), -Math.cos(heading)];
  const high = clamp(tip[1] - FORK_LONG, floor + 0.03, hands[1]);
  const [dx, dz] = [hands[0] - tip[0], hands[2] - tip[2]];
  const wanted = Math.max(0, FORK_LONG ** 2 - (tip[1] - high) ** 2);
  const missing = Math.max(0, wanted - dx * dx - dz * dz);
  const along = dx * backX + dz * backZ;
  // How far back makes it long enough. This begins at nothing while the hands are behind the tip.
  const goes = missing > 0 ? -along + Math.sqrt(along * along + missing) : 0;
  const foot: Triple = [hands[0] + backX * goes, high, hands[2] + backZ * goes];
  const { way, long } = towards(foot, tip);
  const step = Math.max(0, long - FORK_LONG) / (FORK_PARTS - 1);
  return Array.from({ length: FORK_PARTS }, (_, i) => ({
    at: alongRod({ at: foot, way }, i * step),
    way,
  }));
}

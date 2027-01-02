/**
 * The bars of a scaffold that somebody puts up or takes down: where each belongs, where somebody
 * stands for it, and where it is on its way between a shoulder and its place.
 */

import type { Triple } from '../../objects/src/body/skeleton.ts';
import type { Stand } from './carts.ts';
import { type Load, type Rod } from './carrying.ts';
import {
  goesDown,
  IS_STOOD,
  lifted,
  outside,
  OUTSIDE,
  pushedIn,
  pushedOn,
  type Lifted,
} from './lifting.ts';
import type { TimedAct } from './objects/raising.ts';
import { stickVariant } from './objects/scaffold.ts';
import { besideOf } from './routes.ts';
import type { Cover } from './sites.ts';

/** The height of the ground at a place. */
export type FloorAt = (x: number, z: number) => number;
/** A scaffold, and where it stands. */
type Framed = Pick<Cover, 'at' | 'frame'>;

/** How far from the cloth somebody stands who works on it, in meters. */
export const AT_ARM = 0.56;
/** The same below an eave over which somebody pushes bars. */
const UNDER_EAVE = 1.05;
/** Two arms put a bar no higher than this above the ground, in meters. */
const IN_REACH = 1.95;
/** After this share of its time, an outer bar goes in over the eave. */
const GOES_IN = 0.68;
/** After this share of its time, a high bar is in its place, and the fork comes back. */
export const IS_LIFTED = 0.8;
/** Seconds to put up one bar or one pole. */
const STICKS = { bar: 2.8, pole: 5.2, high: 8.8, outer: 12 };
/** The end of a long bar swings far, so it takes more time. */
export const secondsOf = ({ isPole, lift, part, load, rod }: Stick): number => {
  const seconds = STICKS[isPole ? 'pole' : !lift ? 'bar' : part === 'outer' ? 'outer' : 'high'];
  // So does a fork that has to go up far.
  return seconds * (lift ? Math.max(1, load.long / 3, (rod.at[1] - lift.floor) / 3.2) : 1);
};
/** Where somebody stands at a pole: how far along the wall from it, and how far out, in meters. */
const AT_POLE = { along: 0.34, out: 0.4 };

/** The direction along x and z, as an angle around y. */
export const facing = (x: number, z: number): number => Math.atan2(x, z);

/** What goes up in an act of a site. */
export type ActKind = 'scaffold' | 'cloth' | 'porch';
/** One act of a site, with its number among those of its kind. */
export interface SiteAct extends TimedAct {
  kind: ActKind;
  index: number;
}

/** A bar of a scaffold, and where it belongs. */
export interface Stick {
  readonly load: Omit<Load, 'rod'>;
  readonly rod: Rod;
  readonly stand: Stand;
  readonly isPole: boolean;
  /** How somebody lifts it who cannot reach its place, and the bar behind which it goes. */
  readonly lift: Lifted | null;
  readonly part: 'outer' | 'inner' | null;
  other: Stick | null;
  isUp: boolean;
  /** Where it is while it is up, as long as its act is not over. */
  now: Rod;
}
/** The bar of an act where it belongs, and where somebody stands who puts it there. */
export function stickOf(site: Framed, act: SiteAct, i: number, floorAt: FloorAt): Stick {
  const { from, to, act: own } = act.sticks[i]!;
  const { at } = site;
  const [x, z] = besideOf(at, from[0], from[2]);
  const [dx, dy, dz] = [to[0] - from[0], to[1] - from[1], to[2] - from[2]];
  const long = Math.hypot(dx, dy, dz);
  const [wx, wz] = besideOf({ x: 0, z: 0, heading: at.heading }, dx / long, dz / long);
  const isPole = dy > 0.9 * long && from[1] < 0;
  const [ox, oz] = own.out;
  const [midX, midZ] = isPole ? [from[0], from[2]] : [(from[0] + to[0]) / 2, (from[2] + to[2]) / 2];
  // Beside a pole, so that it never stands between them and whoever looks at the wall.
  const aside = isPole ? AT_POLE.along : 0;
  const out = isPole ? AT_POLE.out : AT_ARM;
  const along = (midX - own.at[0]) * -oz + (midZ - own.at[2]) * ox + aside;
  const spot = besideOf(at, own.at[0] - oz * along + ox * out, own.at[2] + ox * along + oz * out);
  const rod: Rod = { at: [x, at.y + from[1], z], way: [wx, dy / long, wz] };
  const load: Stick['load'] = {
    ...{ kind: 'scaffold-stick', variant: stickVariant(at.variant, act.index, i) },
    ...{ long, style: 'pole', isTurned: !isPole && goesDown({ to: rod }) },
  };
  const rest = { load, rod, isPole, other: null, isUp: false, now: rod };
  const eave = eaveOf(site, act, i);
  const [outX, outZ] = eave ? eave.out : own.out;
  const stands = eave
    ? besideOf(at, eave.at[0] + outX * UNDER_EAVE, eave.at[2] + outZ * UNDER_EAVE)
    : spot;
  const heading = at.heading + facing(aside * outZ - outX * out, -aside * outX - outZ * out);
  const floor = floorAt(...stands);
  const high = eave ? at.y + eave.at[1] : at.y + (from[1] + to[1]) / 2;
  const ahead = (eave ? UNDER_EAVE : AT_ARM) - OUTSIDE;
  const [edgeX, edgeZ] = besideOf({ x: stands[0], z: stands[1], heading }, 0, ahead);
  const isHigh = !isPole && (eave !== null || high - floor > IN_REACH);
  return {
    ...rest,
    stand: { spot: stands, heading },
    part: eave?.part ?? null,
    lift: isHigh
      ? {
          ...{ to: rod, long, floor, edge: [edgeX, high, edgeZ] },
          out: besideOf({ x: 0, z: 0, heading: at.heading }, outX, outZ),
        }
      : null,
  };
}

/**
 * The eave over which a bar of a roof goes to its place, or null if it belongs to the edge. Two
 * bars of one act that lie behind each other go in over the same place.
 */
function eaveOf(
  { frame: { xs, zs } }: Framed,
  { sticks }: SiteAct,
  i: number,
): { at: Triple; out: readonly [number, number]; part: 'outer' | 'inner' } | null {
  const outOf = ([x, , z]: Triple): readonly [number, number] | null => {
    const sides = [
      [x - xs[0]!, -1, 0],
      [xs.at(-1)! - x, 1, 0],
      [z - zs[0]!, 0, -1],
      [zs.at(-1)! - z, 0, 1],
    ] as const;
    const side = sides.find(([far]) => Math.abs(far) < 0.3);
    return side ? [side[1], side[2]] : null;
  };
  const { from, to } = sticks[i]!;
  const own = outOf(from);
  if (own) {
    // What ends at the edge again belongs to a wall.
    if (outOf(to)) return null;
    return { at: from, out: own, part: 'outer' };
  }
  const outer = sticks.find((one) => outOf(one.from) && isSame(one.to, from));
  return outer ? { at: outer.from, out: outOf(outer.from)!, part: 'inner' } : null;
}

/** Bars in the order in which they go up: an inner one before the one that pushes it in. */
export function inOrder(sticks: readonly Stick[]): Stick[] {
  const inner = new Map(
    sticks
      .filter(({ part }) => part === 'inner')
      .map((stick) => [`${stick.stand.spot}`, stick] as const),
  );
  return sticks.flatMap((stick) => {
    if (stick.part === 'inner') return [];
    const pushed = stick.part === 'outer' ? inner.get(`${stick.stand.spot}`) : undefined;
    if (!pushed) return [stick];
    stick.other = pushed;
    pushed.other = stick;
    return [pushed, stick];
  });
}

/** The share of its way after which a high bar stands on the ground, and a fork takes it. */
export const takesFork = ({ part }: Stick): number =>
  part === 'outer' ? IS_STOOD * GOES_IN : IS_STOOD;

/** Where a high bar is on its way from a shoulder, and where a fork holds it. */
export function lifting(
  { part, other }: Stick,
  lift: Lifted,
  from: Rod,
  share: number,
): ReturnType<typeof lifted> {
  if (part === 'inner' && other?.lift)
    return lifted({ ...lift, to: pushedOn(lift, other.lift, 0) }, from, share);
  if (part !== 'outer') return lifted(lift, from, share);
  const isIn = share > GOES_IN;
  if (other?.lift)
    other.now =
      share >= 1
        ? other.rod
        : pushedOn(other.lift, lift, isIn ? (share - GOES_IN) / (1 - GOES_IN) : 0);
  if (isIn) return pushedIn(lift, (share - GOES_IN) / (1 - GOES_IN));
  return lifted({ ...lift, to: outside(lift), isWaiting: true }, from, share / GOES_IN);
}

/** Where a bar rests that somebody has let go of, and the one that it moved. */
export function letGoOf({ part, other, ...stick }: Stick, isUp: boolean): void {
  if (part === 'outer' && other?.lift && stick.lift)
    other.now = isUp ? other.rod : pushedOn(other.lift, stick.lift, 0);
}

/** Whether two places of a scaffold are one, where bars overlap a little. */
const isSame = (a: Triple, b: Triple): boolean =>
  Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]) < 0.35;

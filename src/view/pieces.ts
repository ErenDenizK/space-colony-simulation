/** Panels and other pieces that people roll on a dolly: on a rack, beside somebody, and in between. */

import type { Triple } from '../../objects/src/body/skeleton.ts';
import { lerp } from '../core/math.ts';
import type { FloorAt } from './bars.ts';
import type { Pose, Stand } from './carts.ts';
import type { Bearer, Rod } from './carrying.ts';
import type { Handling } from './holding.ts';
import { DOLLY } from './objects/haulage.ts';
import { loadOf, loadVariant, PANELS_IN_STACK, slotOf } from './objects/plots.ts';
import { besideOf } from './routes.ts';
import type { Placement } from './settlement.ts';
import { stacked } from './survey/panels.ts';
import type { Outsider } from './traffic.ts';
import { turnTo } from './walk.ts';

/**
 * How somebody rolls a piece on a dolly: how far it is to their left, or with a roll of canvas before
 * its poles, how far its middle is behind them, and how far they pull it off its rack, in meters.
 */
const ROLLS = { aside: 0.38, asideRoll: 0.6, behind: 0.8, out: 0.42 };
/** It is so much higher on its way from a rack to a dolly, in meters. */
const LIFTED = 0.03;

/** A piece on its way from one place to another, after a share of the time. */
export const between = (a: Pose, b: Pose, share: number): Pose => {
  const t = share * share * (3 - 2 * share);
  return {
    x: lerp(a.x, b.x, t),
    z: lerp(a.z, b.z, t),
    up: lerp(a.up, b.up, t) + 4 * LIFTED * t * (1 - t),
    face: a.face + turnTo(a.face, b.face) * t,
  };
};

/** Where the piece number `i` of some racks leans. */
export function slot(racks: readonly Placement[], i: number): { pose: Pose; variant: number } {
  // It is the one that lies there with `i` others, and not without it.
  const [less, more] = [i, i + 1].map((n) => stacked(n, racks.length, PANELS_IN_STACK));
  const on = Math.max(
    0,
    more!.findIndex((count, k) => count > less![k]!),
  );
  const rack = racks[on]!;
  const row = Math.max(0, more![on]! - 1);
  const load = loadOf(rack.variant);
  const { isAhead, out, up } = slotOf(load, row);
  const face = rack.heading + (isAhead ? 0 : Math.PI);
  const [x, z] = besideOf({ x: rack.x, z: rack.z, heading: face }, 0, out);
  return { pose: { x, z, up, face }, variant: loadVariant(load, row + 1) };
}

/** How far a piece is beside somebody who rolls it. */
function asideOf(variant: number): number {
  return loadOf(variant) === 'frames' ? ROLLS.asideRoll : ROLLS.aside;
}

/** A piece on its dolly at the left side of somebody, with its face toward them. */
export function inHand(
  { x, z }: Pick<Outsider, 'x' | 'z'>,
  heading: number,
  variant: number,
): Pose {
  const [atX, atZ] = besideOf({ x, z, heading }, asideOf(variant), -ROLLS.behind);
  return { x: atX, z: atZ, up: DOLLY.up, face: heading - Math.PI / 2 };
}

/** Where somebody stands to pull a piece off its place, with that place at their left side. */
export function besidePose({ x, z, face }: Pose, variant: number): Stand {
  const out = ROLLS.out + asideOf(variant);
  return {
    spot: besideOf({ x, z, heading: face }, ROLLS.behind, out),
    heading: face + Math.PI / 2,
  };
}

/** The dolly below a piece. */
export function below({ x, z, face }: Pose, floorAt: FloorAt): Rod {
  const [atX, atZ] = besideOf({ x, z, heading: face }, DOLLY.long / 2, 0);
  return { at: [atX, floorAt(atX, atZ), atZ], way: [-Math.cos(face), 0, Math.sin(face)] };
}

/** The hands of somebody on the edge of a panel that they pull. */
export function onPanel({ x, z, up, face }: Pose, by: Bearer): Handling {
  // Its face leans back a little, and both hands lie on it.
  const at = (right: number, high: number): Triple => {
    const [px, pz] = besideOf({ x, z, heading: face }, right, 0.12 - 0.085 * high);
    return [px, by.y + up + high, pz];
  };
  return { grips: { L: at(0.68, 0.86), R: at(1.05, 0.98) }, stoop: 0.24 };
}

import { Vector3 } from 'three';
import type { Footing } from '../../contract';
import { PALETTE, shade } from '../../kit/palette';
import { type PartBin, softBox } from '../../kit/shapes';
import { openTurned, slab } from '../house/plain';

/** No site is level, so what stands on the ground goes on below it. A deck is level. */
export const depthOf = (footing: Footing): number => (footing === 'deck' ? 0 : 0.8);

/** A block cast of local soil, whose top lies at `top` and whose foot no dip lays bare. A buried one is the dark sill under a crate. */
export function block(
  parts: PartBin,
  footing: Footing,
  [x, z]: readonly [number, number],
  [width, depth]: readonly [number, number],
  top: number,
  options: { turn?: number; buried?: boolean } = {},
): void {
  const { turn = 0, buried = false } = options;
  const high = top + depthOf(footing);
  parts.add(
    'hard',
    buried
      ? slab([width, high, depth], [x, top - high / 2, z], { hidden: ['bottom', 'top'] })
      : softBox([width, high, depth], [x, top - high / 2, z], 0.035, [0, turn, 0]),
    buried ? PALETTE.fitting : shade(PALETTE.shellInside, 0.86),
  );
}

/** A pile under a foot or an anchor. */
export function pile(
  parts: PartBin,
  footing: Footing,
  [x, z]: readonly [number, number],
  radius: number,
  top = 0.02,
): void {
  if (footing === 'deck') return;
  parts.add(
    'hard',
    openTurned(
      [
        [radius, -depthOf(footing)],
        [radius, top],
      ],
      new Vector3(x, 0, z),
      3,
    ),
    PALETTE.fitting,
  );
}

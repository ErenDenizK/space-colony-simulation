/** Where everything in the field is. y counts from the still water, and waves come from +z. */
import { Vector3 } from 'three';
import { type SeaPlace } from '../../kit/sea';
import { lerp, smoothstep } from '../../kit/shapes';
import { v3 } from '../raft-stand/pieces';

export const placeOf = (spray: number): SeaPlace => ({ water: 0, windward: v3(0, 0, 1), spray });

/** The bundle of bamboo that meets the waves, and the hollow castings that keep it up. */
export const BAR = { z: 6.2, y: 0.14, half: 6.95, radius: 0.165 } as const;
export const FLOAT = { at: [-6, -3, 0, 3, 6], radius: 0.37, half: 0.44 } as const;
/** Which float the worn field has lost. */
export const LOST = 3;

/** The ropes on which the weed grows, and the pole that keeps them apart at the back. */
export const ROWS = [4.95, 3.4, 1.85, 0.3, -1.25, -2.8] as const;
export const BACK = -4.3;
export const HALF = 6.6;
/** Ropes that lead through the whole field and hold the rows. */
export const WARPS = [-6.4, -2.15, 2.15, 6.4] as const;

/**
 * Two booms hold the field off the raft. The raft and the field never rise together, so the inner end of
 * each boom carries a roller, which runs up and down on the outside of the pipe that carries the raft.
 */
export const BOOM = { x: 4.5, radius: 0.078, outer: 6.75, raft: -6.95, end: 0.36 } as const;
export const ROLLER = { radius: 0.2, half: 0.38, z: BOOM.raft + 0.05 } as const;

/** How deep the bar lies at x where nothing carries it any more. */
export const sagAt = (x: number, isWorn: boolean): number =>
  isWorn ? 0.34 * smoothstep(3.1, 0, Math.abs(x - FLOAT.at[LOST])) : 0;

/** Waves drive each rope of the field back between the warps that hold it. */
export function onRow(row: number, x: number): Vector3 {
  const next = WARPS.findIndex((warp) => warp > x);
  const [a, b] = next < 1 ? [0, 0] : [WARPS[next - 1]!, WARPS[next]!];
  const share = b > a ? (x - a) / (b - a) : 0;
  return v3(x, 0.03, ROWS[row]! - 0.3 * 4 * share * (1 - share));
}

/** The middle of a boom at z. */
export function onBoom(side: number, z: number, isWorn: boolean): Vector3 {
  const x = side * BOOM.x;
  const start = BAR.y + BAR.radius + BOOM.radius - 0.01 - sagAt(x, isWorn);
  const share = (BAR.z - z) / (BAR.z - BOOM.raft);
  // Its own weight bends it a little.
  return v3(x, lerp(start, BOOM.end, share) - 0.16 * share * (1 - share), z);
}

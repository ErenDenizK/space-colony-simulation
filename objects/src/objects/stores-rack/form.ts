import { Vector3 } from 'three';
import { clamp01, lerp, smoothstep } from '../../kit/shapes';

/** Meters. What is kept lies three high and four side by side. */
export const RACK = {
  width: 6,
  depth: 1.2,
  shelves: [0.34, 1.06, 1.82],
  /** The straight rail in front, from which the lamps hang. */
  roof: 2.72,
  columns: 4,
} as const;
export const CRATES = RACK.columns * RACK.shelves.length;
/** Room for one thing on a shelf. */
export const PLACE = { width: 1.24, height: 0.6, depth: 0.94 } as const;

export const SIDE = RACK.width / 2 - 0.06;
export const BACK = RACK.depth / 2 - 0.05;

export const columnAt = (column: number): number =>
  ((column + 0.5) / RACK.columns - 0.5) * (RACK.width - 0.3);

/** Reach of the cloth to both ends, from the middle. */
const HALF = RACK.width / 2 + 0.14;
const BAYS = 4;

/** 0 at a strap, then swelling steeply and flattening: how pressed cloth leaves it. */
const leave = (share: number): number => Math.sqrt(1 - (1 - clamp01(share)) ** 2);

/**
 * One cloth is roof and wall. It climbs from the end that the wind comes from to the open one, and
 * its hem at the back climbs faster: that slanting line is what one remembers of the shelf.
 */
export const xAt = (u: number): number => lerp(-HALF, HALF, u);
export const shareAt = (x: number): number => (x + HALF) / (2 * HALF);
/** Height of the ridge. */
export const ridgeAt = (u: number): number => lerp(2.84, 3.36, u ** 1.35);
/** Height of the hem behind. */
export const hemAt = (u: number): number =>
  lerp(0.52, ridgeAt(1) - 0.72, smoothstep(-0.06, 0.94, u));

/** Across the roof from the front to the beam behind: place and height below the ridge. */
const ACROSS = [
  [0.88, 0.15],
  [0.62, 0.05],
  [0.2, 0],
  [-0.24, 0.06],
  [-0.6, 0.22],
] as const;
/** And from there down the back, as shares of what hangs. */
const DOWN = [0.12, 0.55, 1] as const;
export const ROWS = ACROSS.length + DOWN.length;
/** Rows of the grid that hang behind. */
export const HANGING = ACROSS.length;

/** A place on the cloth, by a share along the shelf and a row across it. */
export function clothAt(u: number, row: number, lift = 0): Vector3 {
  const f = (u * BAYS) % 1;
  const puff = leave(Math.min(f, 1 - f) / 0.4);
  const ridge = ridgeAt(u);
  if (row < ACROSS.length) {
    const [z, below] = ACROSS[row]!;
    const held = row === 0 ? 0.25 : 1;
    // Its front edge hollows out between two straps.
    const edge = row === 0 ? 0.07 * 4 * f * (1 - f) : 0;
    return new Vector3(xAt(u), ridge - below + 0.09 * puff * held + lift, z - edge);
  }
  return hangingAt(u, DOWN[row - ACROSS.length]!, lift);
}

/** A place on what hangs behind, by a share of the way down. */
export function hangingAt(u: number, share: number, lift = 0): Vector3 {
  const f = (u * BAYS) % 1;
  const puff = leave(Math.min(f, 1 - f) / 0.4);
  const ridge = ridgeAt(u);
  const top = ridge - 0.22;
  const hollow = share === 1 ? 0.05 * 4 * f * (1 - f) : 0;
  const y = lerp(top, hemAt(u) + hollow, share);
  const belly = 0.05 + 0.11 * puff * Math.sin(Math.PI * Math.min(1, share * 0.86));
  return new Vector3(xAt(u), y, -0.62 - belly - lift);
}

/** Shares along the shelf at which the cloth is measured. Straps lie on every fifth. */
export const ALONG: readonly number[] = [
  ...Array.from({ length: BAYS }, (_, bay) =>
    [0, 0.08, 0.26, 0.74, 0.92].map((f) => (bay + f) / BAYS),
  ).flat(),
  1,
];
export const STRAPS: readonly number[] = Array.from({ length: BAYS + 1 }, (_, i) => i / BAYS);

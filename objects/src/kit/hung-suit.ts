import type { Vector3 } from 'three';
import { type At, toSpace } from './hard-space';
import { blend, PALETTE, shade } from './palette';
import { gridSurface, lerp, orientOutward, type Paint, type PartBin, rod, rope } from './shapes';

const CLOTH = shade(PALETTE.lining, 0.9);
/** Corners of a limb. It hangs in a dim room behind a door. */
const AROUND = 10;

/**
 * A suit that waits for whoever wears it, on a hook in a lock. `at` is the foot of the wall behind
 * it, looking into the room.
 */
export function hungSuit(
  parts: PartBin,
  group: string,
  { at, helmetMeters = 1.5 }: { at: At; helmetMeters?: number },
): void {
  const wall = toSpace(at);
  // From the middle of the helmet, which hangs clear of the wall by the depth of a pack.
  const space = (x: number, y: number, z: number): Vector3 => wall(x, helmetMeters + y, z + 0.25);
  const ring = (wide: number, deep: number, y: number, x = 0): Vector3[] =>
    Array.from({ length: AROUND }, (_, i) => {
      const angle = (i / AROUND) * Math.PI * 2;
      return space(x + Math.cos(angle) * wide, y, Math.sin(angle) * deep);
    });
  const body = (rows: Vector3[][], paint: Paint = CLOTH): unknown =>
    parts.add(group, orientOutward(gridSurface(rows, { closed: true })), paint);

  addHelmet();
  // Nobody is in it, so it is flat, and its limbs hang straight down. They bulge between the folds.
  body([
    ring(0.12, 0.08, -0.15),
    ring(0.185, 0.11, -0.2),
    ring(0.215, 0.125, -0.32),
    ring(0.185, 0.115, -0.52),
    ring(0.195, 0.12, -0.6),
    ring(0.2, 0.12, -0.78),
    ring(0.12, 0.09, -0.9),
  ]);
  parts.add(group, rope(ring(0.19, 0.118, -0.53), 0.016, 4, true), PALETTE.shellDark);
  for (const side of [-1, 1]) {
    addLimb(side, [0.195, -0.24], [0.235, -0.76], [0.075, 0.052]);
    addLimb(side, [0.095, -0.82], [0.1, -1.36], [0.1, 0.075]);
    parts.add(
      group,
      rod(space(side * 0.236, -0.8, 0), space(side * 0.236, -0.86, 0), 0.05, 8),
      PALETTE.shellDark,
    );
    addBoot(side * 0.105);
  }
  const hook = [wall(0, helmetMeters + 0.24, 0), space(0, 0.21, -0.03), space(0, 0.14, 0)];
  parts.add(group, rope(hook, 0.012, 5), PALETTE.steel);

  function addHelmet(): void {
    const radius = 0.14;
    body(
      Array.from({ length: 6 }, (_, i) => {
        const tilt = lerp(-1, Math.PI / 2, i / 5);
        const wide = Math.max(0.002, Math.cos(tilt) * radius);
        return ring(wide, wide, Math.sin(tilt) * radius * 1.06);
      }),
      PALETTE.linen,
    );
    // The visor follows the helmet, a little outside of it, and its upper part mirrors the lamp.
    const visor = Array.from({ length: 3 }, (_, i) =>
      Array.from({ length: AROUND }, (_, k) => {
        const angle = (k / AROUND) * Math.PI * 2;
        const share = Math.max(0.01, i / 2);
        const yaw = Math.cos(angle) * 0.98 * share;
        const pitch = 0.04 + Math.sin(angle) * 0.5 * share;
        const r = radius + 0.009;
        return space(
          Math.sin(yaw) * Math.cos(pitch) * r,
          Math.sin(pitch) * r * 1.06,
          Math.cos(yaw) * Math.cos(pitch) * r,
        );
      }),
    );
    const mirrors = space(0, 0.045, 0).y;
    body(visor, ({ y }) => blend(PALETTE.ink, PALETTE.linen, y > mirrors ? 0.55 : 0));
    parts.add(group, rope(ring(0.117, 0.117, -0.135), 0.018, 4, true), PALETTE.steel);
  }

  function addLimb(
    side: number,
    [x0, y0]: readonly [number, number],
    [x1, y1]: readonly [number, number],
    [wide, narrow]: readonly [number, number],
  ): void {
    const folds = 4;
    const rows = folds * 2 + 1;
    body(
      Array.from({ length: rows }, (_, i) => {
        const u = i / (rows - 1);
        const thick = lerp(wide, narrow, u) * (i % 2 ? 1.06 : 0.86);
        return ring(thick * 0.86, thick, lerp(y0, y1, u), side * lerp(x0, x1, u));
      }),
    );
  }

  /** They stand on the floor below it, ready to step into. */
  function addBoot(x: number): void {
    const sole = (wide: number, long: number, y: number, z: number): Vector3[] =>
      Array.from({ length: AROUND }, (_, i) => {
        const angle = (i / AROUND) * Math.PI * 2;
        return wall(x + Math.cos(angle) * wide, y, 0.28 + z + Math.sin(angle) * long);
      });
    body(
      [
        sole(0.056, 0.135, 0, 0),
        sole(0.06, 0.14, 0.03, 0),
        sole(0.055, 0.125, 0.09, -0.01),
        sole(0.055, 0.07, 0.16, -0.055),
        sole(0.06, 0.07, 0.24, -0.06),
        sole(0.045, 0.055, 0.2, -0.06),
      ],
      blend(PALETTE.shellDark, PALETTE.woodDark, 0.4),
    );
  }
}

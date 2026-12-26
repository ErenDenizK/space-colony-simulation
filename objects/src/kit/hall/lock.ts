import { type BufferGeometry, Vector3 } from 'three';
import type { Space, WallCut } from '../hard-parts';
import { blend, PALETTE, shade } from '../palette';
import { type PartBin, profileRing } from '../shapes';
import { Nook } from './nook';
import { roofPad } from './pad';

/**
 * The sides of a lock that do not look at the street. They are made like the front: rims, hoops,
 * and pressed fields that stiffen the sheet, a quilt over the roof, and what makes a lock work.
 */

export interface LockSize {
  width: number;
  depth: number;
  bottom: number;
  top: number;
}

/** What stands behind a lock: a pump that draws its air back in, or bottles that fill it again. */
export type LockTool = 'pump' | 'bottles';

/** One wide field and one narrow one, with a hoop beside each. Sizes run along the depth. */
export function lockWall({ depth, bottom, top }: LockSize): { fields: WallCut[]; hoops: number[] } {
  const half = depth / 2;
  const tall = top - bottom - 0.68 - 0.24;
  const wide = depth * 0.42;
  const narrow = depth * 0.2;
  const start = -half + 0.52;
  const next = start + wide + 0.44;
  const field = { y: 0, isField: true, height: tall, radius: 0.2 } as const;
  return {
    fields: [
      { ...field, z: start + wide / 2, width: wide },
      { ...field, z: next + narrow / 2, width: narrow },
    ],
    hoops: [-half + 0.27, start + wide + 0.22],
  };
}

/** A field pressed out of a flat plate that looks along z of the nook. */
export function pressedField(
  nook: Nook,
  size: readonly [width: number, height: number],
  center: readonly [x: number, y: number, z: number],
  paint = PALETTE.shell,
  radius = 0.2,
): void {
  const at = (x: number, y: number, z: number): Vector3 =>
    new Vector3(center[0] + x, center[1] + y, center[2] + z);
  const ring: BufferGeometry = profileRing(
    { width: size[0], height: size[1], radius, cornerSteps: 5 },
    [
      [0.03, -0.01],
      [0, 0.045],
      [-0.03, 0.05],
      [-0.09, 0.008],
    ],
    at,
    { capEnd: true, orient: false },
  );
  nook.add(ring, (_position, normal) => shade(paint, Math.abs(normal.y) > 0.4 ? 1.3 : 1.1));
}

/** Slats that let air through and keep grit out. They lean, so one never looks in. */
export function louvers(
  nook: Nook,
  size: readonly [width: number, height: number],
  center: readonly [x: number, y: number, z: number],
  count: number,
  paint = shade(PALETTE.shellInside, 0.82),
): void {
  const [w, h] = size;
  const [x, y, z] = center;
  nook.box([w, h, 0.02], [x, y, z], PALETTE.rubber, 0);
  const pitch = h / count;
  for (let i = 0; i < count; i += 1)
    nook.box(
      [w, pitch * 0.95, 0.03],
      [x, y - h / 2 + (i + 0.5) * pitch, z + 0.07],
      paint,
      0,
      [-0.5, 0, 0],
    );
}

/** The air of a lock is too dear to be let out, so it goes into the house before the door opens. */
function addPump(nook: Nook): void {
  nook.box([1.16, 1.02, 0.4], [-0.32, 0.86, 0.22], shade(PALETTE.shell, 1.18), 0.07);
  louvers(nook, [0.86, 0.52], [-0.32, 0.72, 0.42], 5);
  nook.box([0.3, 0.07, 0.05], [-0.32, 1.2, 0.44], PALETTE.accent, 0.015);
  // Two wide hoses, because thin air needs a wide way.
  for (const [i, x] of [0.52, 0.82].entries())
    nook.cord(
      [
        [0.2, 0.62 + i * 0.3, 0.24],
        [x - 0.12, 0.6 + i * 0.28, 0.3],
        [x, 0.92 + i * 0.14, 0.3],
        [x, 1.72, 0.24],
        [x, 2.0, -0.05],
      ],
      0.085,
      PALETTE.fitting,
      8,
    );
  nook.box([0.66, 0.34, 0.08], [0.67, 2.0, 0.04], PALETTE.shellDark, 0.03);
}

/** What was lost at the door has to come from somewhere: three bottles in one cradle. */
function addBottles(nook: Nook): void {
  const paints = [PALETTE.linen, blend(PALETTE.clay, PALETTE.linen, 0.25), PALETTE.linen];
  for (const [i, paint] of paints.entries()) {
    const x = -0.62 + i * 0.36;
    nook.lathe(
      [
        [0.15, 0.2],
        [0.155, 1.42],
        [0.12, 1.55],
        [0.045, 1.62],
        [0.045, 1.72],
      ],
      [x, 0, 0.2],
      paint,
      12,
    );
    nook.bar([x, 1.68, 0.2], [x, 1.84, 0.02], 0.02, PALETTE.steel, 6);
  }
  nook.box([1.2, 0.1, 0.42], [-0.26, 0.17, 0.19], PALETTE.fitting, 0.02);
  for (const y of [0.62, 1.22])
    nook.box([1.16, 0.07, 0.05], [-0.26, y, 0.36], PALETTE.webbing, 0.012);
  nook.bar([-0.72, 1.86, 0.03], [0.5, 1.86, 0.03], 0.034, PALETTE.steel, 7);
  nook.box([0.32, 0.42, 0.18], [0.62, 1.78, 0.08], PALETTE.shellInside, 0.04);
  nook.box([0.18, 0.05, 0.05], [0.62, 1.78, 0.19], PALETTE.accent, 0.012);
}

/** `space` is that of the entrance: x to the right, y up, and z out of its front lip. */
export function addLockBack(
  parts: PartBin,
  space: Space,
  size: LockSize,
  heading: number,
  tool: LockTool | undefined,
): void {
  const { width, depth, bottom, top } = size;
  const middle = (bottom + top) / 2;
  roofPad(parts, {
    space: (x, y, z) => space(x, middle + y, z - depth / 2),
    width,
    height: top - bottom,
    radius: 0.34,
    from: -depth / 2 + 0.36,
    to: depth / 2 - 0.62,
    drop: 0.46,
    straps: 3,
  });
  const at = space(0, 0, -depth + 0.03);
  const nook = new Nook(parts, 'hard', [at.x, at.y, at.z], heading + Math.PI);
  pressedField(nook, [width - 0.82, top - bottom - 0.84], [0, middle, 0]);
  if (tool === 'pump') addPump(nook.nook([0, bottom, 0.06]));
  if (tool === 'bottles') addBottles(nook.nook([0, bottom, 0.06]));
}

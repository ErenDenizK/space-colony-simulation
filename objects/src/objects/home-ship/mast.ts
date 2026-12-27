import { Vector3 } from 'three';
import { blend, PALETTE, shade } from '../../kit/palette';
import { type PartBin, softBox, turned } from '../../kit/shapes';
import { SMALL } from './cloak';
import { ARM, BELLY_ANGLE, JIB, type TowerPlace } from './plan';
import { rod } from './shapes';

/** From the space of a mast (x across, y up, z toward the cloak) to that of the ship. */
export type MastSpace = (x: number, y: number, z: number) => Vector3;

export const mastSpace =
  ({ x: x0, z: z0, turn }: Pick<TowerPlace, 'x' | 'z' | 'turn'>): MastSpace =>
  (x, y, z) => {
    const [sin, cos] = [Math.sin(BELLY_ANGLE + turn), Math.cos(BELLY_ANGLE + turn)];
    return new Vector3(x0 + x * cos + z * sin, y, z0 - x * sin + z * cos);
  };

export interface MastOptions {
  place: TowerPlace;
  /** Where ropes from the end of the jib go, and those from the arm at the side of the head. */
  stays: readonly Vector3[];
  sideStays: readonly Vector3[];
  /** Length of the jib, as a share of the usual one. */
  jibShare?: number;
  /** Heights at which brackets of this length tie it to the wall in front of it. */
  brackets?: { heights: readonly number[]; reach: number };
}

/** A rope from the masthead to the tip of a rib. */
export interface Rope {
  from: Vector3;
  to: Vector3;
}

/**
 * Two dark rails with a ladder between them. Everything that people sleep in hangs from its head.
 * Returns the ropes that hold the canopy, which have to stay clear of the cloth.
 */
export function addMast(
  parts: PartBin,
  { place, stays, sideStays, jibShare = 1, brackets }: MastOptions,
): Rope[] {
  const at = mastSpace(place);
  const { top } = place;
  const heading = BELLY_ANGLE + place.turn;
  const turn: [number, number, number] = [0, heading, 0];
  const box = (
    size: [number, number, number],
    x: number,
    y: number,
    z: number,
    radius = 0,
  ): ReturnType<typeof softBox> => softBox(size, at(x, y, z).toArray(), radius, turn);
  const foot = 0;
  const height = top - foot;
  const middle = foot + height / 2;
  const worn = blend(PALETTE.shellDark, PALETTE.fitting, 0.4);
  // Sections of 6 m arrived side by side, and collars hold them on each other.
  for (const side of [-1, 1]) {
    parts.add('hard', box([0.13, height, 0.46], side * 0.27, middle, -0.03), worn);
    parts.add('hard', box([0.05, height - 0.6, 0.06], side * 0.33, middle, 0.2), PALETTE.steel);
  }
  parts.add('hard', box([0.44, height, 0.05], 0, middle, 0.13), shade(worn, 0.8));
  for (let y = foot + 0.35; y < top - 0.4; y += 0.4)
    parts.add(SMALL, rod(at(-0.22, y, -0.17), at(0.22, y, -0.17), 0.019), PALETTE.steel);
  for (let y = foot + 5.6; y < top - 2; y += 6)
    parts.add('hard', box([0.78, 0.34, 0.62], 0, y, -0.03, 0.03), PALETTE.shellDark);
  parts.add('hard', box([1, 0.1, 0.9], 0, foot + 0.05, 0, 0.03), PALETTE.shellDark);
  for (const y of brackets?.heights ?? [])
    parts.add(
      'hard',
      box([0.9, 0.2, brackets!.reach], 0, y, 0.16 + brackets!.reach / 2),
      PALETTE.shellDark,
    );
  // Pipes for air and water run behind the ladder.
  for (const [x, radius, color] of [
    [-0.12, 0.045, PALETTE.shellInside],
    [0, 0.03, PALETTE.accent],
    [0.11, 0.05, PALETTE.shellInside],
  ] as const)
    parts.add('hard', rod(at(x, foot + 0.6, 0.06), at(x, top - 2.4, 0.06), radius, 6), color);

  // The head: a cap with sheaves, and a jib that spreads the stays and lifts loads to the door.
  parts.add('hard', box([0.8, 0.5, 0.74], 0, top - 0.1, 0, 0.06), PALETTE.shellDark);
  const jib = at(JIB.across, top + JIB.up * jibShare, JIB.out * jibShare);
  const root = at(0, top - 0.05, 0.25);
  parts.add('hard', rod(root, jib, 0.085, 8), PALETTE.shellDark);
  parts.add(
    'hard',
    rod(at(0, top - 1.7, 0.25), root.clone().lerp(jib, 0.45), 0.05, 7),
    PALETTE.shellDark,
  );
  const arm = at(ARM.across, top + ARM.up, ARM.out);
  parts.add('hard', rod(at(0, top + ARM.up, 0), arm, 0.055, 7), PALETTE.shellDark);
  parts.add('fittings', rod(at(0, top - 1.2, 0), arm.clone().lerp(root, 0.3), 0.02), PALETTE.steel);
  parts.add(
    'fittings',
    turned(
      [
        [0.05, -0.05],
        [0.17, -0.05],
        [0.13, 0],
        [0.17, 0.05],
        [0.05, 0.05],
      ],
      [0, 0, 0],
      14,
    )
      .rotateX(Math.PI / 2)
      .rotateY(heading + Math.PI / 2)
      .translate(jib.x, jib.y - 0.12, jib.z),
    PALETTE.steel,
  );
  const hook = jib.clone().setY(jib.y - 1.7);
  parts.add('canvas', rod(jib.clone().setY(jib.y - 0.2), hook, 0.014), PALETTE.rope);
  parts.add('hard', softBox([0.16, 0.3, 0.12], hook.toArray(), 0.03, turn), PALETTE.accent);
  // Whip and dish: the only things that still talk to the ship that brought them.
  parts.add('fittings', rod(at(-0.3, top, 0), at(-0.3, top + 2.1, 0), 0.016), PALETTE.steel);
  parts.add(
    'hard',
    turned(
      [
        [0.02, 0],
        [0.24, 0.05],
        [0.42, 0.17],
        [0.4, 0.18],
        [0.02, 0.05],
      ],
      [0, 0, 0],
      18,
    )
      .rotateX(0.9)
      .rotateY(heading + 2.4)
      .translate(...at(0.3, top + 0.55, -0.1).toArray()),
    PALETTE.shellInside,
  );
  parts.add('hard', rod(at(0.25, top, 0), at(0.3, top + 0.6, -0.1), 0.035, 6), PALETTE.fitting);
  // The jib carries the canopy, and a rope back to the head carries the jib.
  const king = at(0, top + 1.5, -0.05);
  parts.add('hard', rod(at(0, top, -0.05), king, 0.05, 7), PALETTE.shellDark);
  parts.add('canvas', rod(king, jib, 0.02), PALETTE.webbing);
  const ropes = [
    ...stays.map((to): Rope => ({ from: jib, to })),
    ...sideStays.map((to): Rope => ({ from: arm, to })),
  ];
  for (const { from, to } of ropes) {
    parts.add('canvas', rod(from, to, 0.028, 7), PALETTE.webbing);
    const along = from.clone().sub(to).normalize();
    const screw = (meters: number): Vector3 => to.clone().addScaledVector(along, meters);
    parts.add(SMALL, rod(screw(0.25), screw(0.75), 0.045, 7), PALETTE.fitting);
  }
  return ropes;
}

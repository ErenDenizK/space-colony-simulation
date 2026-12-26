import { Color, Vector3 } from 'three';
import type { Lamp } from '../../contract';
import { smoothTurned } from '../../kit/hard-space';
import { PALETTE, shade } from '../../kit/palette';
import { type PartBin, place, rod, rope, softBox } from '../../kit/shapes';
import type { SurfaceKit } from '../../kit/surfaces';
import { createBeams } from './beam';
import { BED, CAB_FRONT, LANTERN, roundCorners, WINDOW_CENTER } from './form';

const v = (x: number, y: number, z: number): Vector3 => new Vector3(x, y, z);
const HEAD = { x: CAB_FRONT + 0.17, y: 1.09, z: 0.56, radius: 0.125 } as const;

/** A bar between the ends of the frame takes the knocks and carries the two headlights. */
export function addHeadlights(parts: PartBin): void {
  const y = 0.8;
  parts.add(
    'hard',
    rope(
      roundCorners([
        { at: v(CAB_FRONT - 0.12, y, -HEAD.z), radius: 0 },
        { at: v(CAB_FRONT + 0.15, y, -HEAD.z), radius: 0.12 },
        { at: v(CAB_FRONT + 0.15, y, HEAD.z), radius: 0.12 },
        { at: v(CAB_FRONT - 0.12, y, HEAD.z), radius: 0 },
      ]),
      0.04,
      10,
    ),
    PALETTE.fitting,
  );
  for (const side of [-1, 1]) {
    // The tube is plugged into the end of the frame.
    parts.add(
      'hard',
      rod(v(CAB_FRONT - 0.09, y, side * HEAD.z), v(CAB_FRONT - 0.04, y, side * HEAD.z), 0.056, 14),
      PALETTE.shellDark,
    );
    const z = side * HEAD.z;
    const r = HEAD.radius;
    const turnedToFront = (outline: readonly (readonly [number, number])[], sides = 24) =>
      place(smoothTurned(outline, sides), [HEAD.x, HEAD.y, z], [0, Math.PI / 2, 0]);
    parts.add(
      'hard',
      turnedToFront([
        [0.001, -0.17],
        [0.05, -0.168],
        [0.09, -0.14],
        [r, -0.06],
        [r, -0.03],
      ]),
      PALETTE.shell,
    );
    // The rim stands proud of the lens, like the frames of the windows.
    parts.add(
      'hard',
      turnedToFront([
        [r, -0.032],
        [r + 0.014, -0.024],
        [r + 0.014, 0.02],
        [r + 0.008, 0.028],
        [r - 0.012, 0.028],
        [r - 0.02, -0.02],
      ]),
      shade(PALETTE.shellDark, 1.15),
    );
    // A pale dish around a small bulb: by day it is a hollow, at night the bulb fills it.
    parts.add(
      'dish',
      turnedToFront([
        [r - 0.018, -0.004],
        [r - 0.03, -0.035],
        [0.06, -0.062],
        [0.001, -0.07],
      ]),
      PALETTE.linen,
    );
    parts.add(
      'headlight',
      turnedToFront(
        [
          [0.044, -0.064],
          [0.046, -0.03],
          [0.034, -0.008],
          [0.001, 0.001],
        ],
        14,
      ),
      PALETTE.linen,
    );
    parts.add(
      'hard',
      softBox([0.06, 0.2, 0.07], [HEAD.x - 0.06, (y + HEAD.y - 0.11) / 2, z], 0.014),
      PALETTE.fitting,
    );
  }
  // Two small red lights mark the tail.
  for (const side of [-1, 1]) {
    const z = side * (BED.halfWidth - 0.16);
    const x = BED.back - 0.022;
    parts.add(
      'hard',
      softBox([0.05, 0.075, 0.17], [x, BED.top - 0.125, z], 0.018, [0, 0, 0], 1),
      PALETTE.fitting,
    );
    parts.add(
      'tail',
      softBox([0.03, 0.04, 0.13], [x - 0.018, BED.top - 0.125, z], 0.0145, [0, 0, 0], 1),
      PALETTE.linen,
    );
  }
}

const WARM = new Color(1, 0.66, 0.36);
const BEAM = new Color(1, 0.86, 0.66);

/** Both the light on the ground and the light in the dust follow this line. */
const aim = (side: number): Vector3 => v(1, -0.26, side * 0.03);

/** The visible beams in the dust, one from each lens. */
export const headBeams = (surfaces: SurfaceKit, strength: number): ReturnType<typeof createBeams> =>
  createBeams(
    surfaces,
    [-1, 1].map((side) => ({
      from: v(HEAD.x + 0.005, HEAD.y, side * HEAD.z),
      toward: aim(side),
    })),
    BEAM,
    strength,
  );

/** `sink` is how far the rover stands in the ground, on which the targets lie. */
export function roverLamps(lit: number, sink: number): Lamp[] {
  if (lit <= 0.02) return [];
  // Dipped, so that the cone meets the ground within the 9 m for which the stage lights air. The cone
  // is wider than the beam one sees: its edge fades out before it ends.
  const beams = [-1, 1].map((side) => ({
    position: v(HEAD.x + 0.05, HEAD.y, side * HEAD.z),
    target: v(HEAD.x + 0.05, HEAD.y, side * HEAD.z).addScaledVector(aim(side), HEAD.y / 0.26),
    halfAngle: 0.32,
    color: BEAM,
    intensity: 1.15 * lit,
    sizeMeters: 0.12,
  }));
  const lamps: Lamp[] = [
    ...beams,
    {
      position: LANTERN.clone().add(v(0, -0.09, 0)),
      target: v(LANTERN.x - 0.6, 0, LANTERN.z - 0.1),
      halfAngle: 1.05,
      color: new Color(1, 0.76, 0.48),
      intensity: 2.6 * lit,
      // As wide as its bowl, and a little more for the dust around it: soft shadows of the wheels.
      sizeMeters: 0.34,
    },
    {
      position: v(WINDOW_CENTER.x - 0.7, WINDOW_CENTER.y + 0.45, -0.1),
      target: v(WINDOW_CENTER.x + 1.6, 0.3, 0),
      halfAngle: 0.75,
      color: WARM,
      intensity: 0.4 * lit,
      // A lit room, not a point: the sill throws no sharp shadow into the pool of the headlights.
      sizeMeters: 0.7,
    },
  ];
  for (const { position } of lamps) position.y -= sink;
  return lamps;
}

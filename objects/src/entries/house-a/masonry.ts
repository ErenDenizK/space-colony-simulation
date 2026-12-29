import { Vector3 } from 'three';
import {
  angleOf,
  arcFrame,
  BATTER,
  crestHeight,
  degrees,
  FACE_RADIUS,
  flankFrame,
  LEFT_END,
  pointAt,
  RIGHT_END,
} from './crescent';
import { type Frame, type PartBin, roundCorners, sweepBlock } from './geometry';
import { wobble } from './noise';
import type { Palette } from './palette';
import { FLANK_END, flankHeight } from './strata';

export const BEAM_BOTTOM = 2.46;
const BEAM_TOP = 2.88;
const COPING_HEIGHT = 0.2;
/** How far the stones stand out from the face of the wall. */
const COPING_NOSE = 0.12;
/** The straight cut faces the low sun; there a deep nose would only draw a ragged shadow. */
const FLANK_NOSE = 0.045;

/** One long lintel, cast in pieces that always bear on the wall between two openings. */
const BEAM_JOINTS_DEGREES = [-55.5, -28, 2, 18.5] as const;

function addBeam(bin: PartBin, palette: Palette): void {
  const profile = roundCorners(
    [
      [-0.4, BEAM_BOTTOM, 0.02],
      // The groove under the nose makes water, frost, and dust drop before they reach the wall.
      [-0.35, BEAM_BOTTOM, 0.006],
      [-0.345, BEAM_BOTTOM + 0.016, 0.004],
      [-0.315, BEAM_BOTTOM + 0.016, 0.004],
      [-0.31, BEAM_BOTTOM, 0.006],
      // Deep enough to roof the niche of the door.
      [1, BEAM_BOTTOM],
      [1, BEAM_TOP],
      [-0.36, BEAM_TOP - 0.04, 0.03],
    ],
    true,
    2,
  );
  BEAM_JOINTS_DEGREES.slice(0, -1).forEach((start, index) => {
    const end = BEAM_JOINTS_DEGREES[index + 1] ?? start;
    const gap = 0.006;
    bin.add(
      'stone',
      sweepBlock(
        profile,
        (distance) => arcFrame(angleOf(distance)),
        degrees(start) * FACE_RADIUS + gap,
        degrees(end) * FACE_RADIUS - gap,
        0.016,
        0.42,
      ),
      palette.stone.clone().multiplyScalar(1 + 0.05 * wobble(index * 5.1, 2)),
    );
  });
}

/** Follows the crest; the section stays square to the slope, as separate stones would lie. */
function crestFrame(distance: number): Frame {
  const angle = angleOf(distance);
  const height = crestHeight(angle);
  const step = 0.01;
  const depth = BATTER * height;
  const along = pointAt(angle + step, depth, crestHeight(angle + step))
    .sub(pointAt(angle - step, depth, crestHeight(angle - step)))
    .normalize();
  const { x } = arcFrame(angle);
  return {
    origin: pointAt(angle, depth, height),
    x,
    y: new Vector3().crossVectors(along, x).normalize(),
    along,
  };
}

function flankCrestFrame(distance: number): Frame {
  const frame = flankFrame(distance);
  const height = flankHeight(distance);
  const step = 0.05;
  const slope = (flankHeight(distance + step) - flankHeight(distance - step)) / (2 * step);
  const along = frame.along
    .clone()
    .add(new Vector3(0, slope, 0))
    .normalize();
  const origin = frame.origin.clone().addScaledVector(frame.x, BATTER * height);
  origin.y = height;
  return { origin, x: frame.x, y: new Vector3().crossVectors(frame.x, along).normalize(), along };
}

function addCoping(bin: PartBin, palette: Palette): void {
  const profileWith = (nose: number) =>
    roundCorners(
      [
        [-nose, -COPING_HEIGHT, 0.02],
        [0.56, -COPING_HEIGHT],
        [0.56, -0.05, 0.03],
        [-nose + 0.02, 0, 0.035],
      ],
      true,
      2,
    );
  const place = (
    nose: number,
    frameAt: (distance: number) => Frame,
    from: number,
    to: number,
    count: number,
    seed: number,
  ) => {
    for (let index = 0; index < count; index += 1) {
      const start = from + ((to - from) * index) / count;
      const end = from + ((to - from) * (index + 1)) / count;
      bin.add(
        'stone',
        sweepBlock(profileWith(nose), frameAt, start + 0.005, end - 0.005, 0.016, 0.42),
        palette.stone.clone().multiplyScalar(1 + 0.06 * wobble(index * 7.3, seed)),
      );
    }
  };
  // The first stone of the arc runs over the corner and covers the end of the flank's coping.
  place(
    COPING_NOSE,
    crestFrame,
    LEFT_END * FACE_RADIUS + BATTER * crestHeight(LEFT_END) - FLANK_NOSE,
    (RIGHT_END + 0.02) * FACE_RADIUS,
    13,
    5,
  );
  place(FLANK_NOSE, flankCrestFrame, 0.8, FLANK_END, 6, 8);
}

/** The cast parts that hold the rammed wall together: the lintel in it and the stones on it. */
export function addMasonry(bin: PartBin, palette: Palette): void {
  addBeam(bin, palette);
  addCoping(bin, palette);
}

import { Vector3 } from 'three';
import {
  clampedWindow,
  crateShell,
  doorHole,
  grabRail,
  pressureDoor,
  radiator,
} from '../../kit/hard-parts';
import { PALETTE } from '../../kit/palette';
import { type PartBin, softBox } from '../../kit/shapes';
import {
  CAB,
  CAB_FRONT,
  DOOR,
  DOOR_CENTER,
  DOOR_WALL,
  LEVER_BELOW,
  PORT_Y,
  WINDOW,
  WINDOW_CENTER,
} from './form';

/** How far the cut in the crate reaches beyond the glass; the flange covers its edge. */
const CUT = 0.05;

export function addCab(parts: PartBin): void {
  crateShell(parts, {
    at: { position: CAB.center },
    width: CAB.width,
    height: CAB.height,
    depth: CAB.depth,
    radius: CAB.radius,
    wall: CAB.wall,
    recess: CAB.recess,
    bulkhead: {
      at: CAB.recess,
      hole: doorHole(DOOR.width, DOOR.height, DOOR.radius).map((p) =>
        p.set(p.x + DOOR_CENTER.x - CAB.center.x, p.y + DOOR_CENTER.y - CAB.center.y),
      ),
    },
    right: [
      {
        z: 0,
        y: WINDOW_CENTER.y - CAB.center.y,
        width: WINDOW.width + CUT * 2,
        height: WINDOW.height + CUT * 2,
        radius: WINDOW.radius + CUT,
      },
    ],
  });
  // The flat front and the bent roof and floor are separate sheets. A strip behind each joint keeps
  // the bright room from shining through it.
  for (const side of [-1, 1])
    parts.add(
      'hard',
      softBox(
        [0.004, 0.06, CAB.depth - 0.2],
        [CAB_FRONT - 0.006, CAB.center.y + side * (CAB.height / 2 - CAB.radius), 0],
        0,
      ),
      PALETTE.shell,
    );
  clampedWindow(parts, {
    at: { position: WINDOW_CENTER, facing: [1, 0, 0] },
    ...WINDOW,
    depth: 0.17,
    innerReach: 0.11,
    gasket: false,
    boltPitch: 0.32,
    // Dark like the frame: seen at a flat angle, a pale reveal would leave a broken bright line.
    liningPaint: PALETTE.shellDark,
    groups: { lining: 'room' },
  });
  pressureDoor(parts, {
    at: { position: DOOR_CENTER },
    ...DOOR,
    gauge: false,
    portAt: PORT_Y - DOOR_CENTER.y,
    leverAt: -LEVER_BELOW,
    portRadius: 0.15,
    hingeSide: 'left',
    detail: 0.5,
  });
  // Heat leaves on the far side, away from the people at the door.
  radiator(parts, {
    at: {
      position: new Vector3(CAB.center.x, CAB.center.y + 0.06, -CAB.depth / 2 + 0.028),
      facing: [0, 0, -1],
    },
    width: 1.56,
    height: 1.12,
    depth: 0.1,
    pitch: 0.26,
  });
  // One rail on each side, so that a person in a suit can pull with both hands.
  for (const side of [-1, 1])
    grabRail(parts, {
      at: {
        position: new Vector3(DOOR.x + side * (DOOR.width / 2 + 0.215), DOOR_CENTER.y, DOOR_WALL),
      },
      length: 0.62,
      groups: { grip: 'grip' },
    });
}

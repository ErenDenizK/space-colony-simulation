import { PlaneGeometry, Vector3 } from 'three';
import { crateShell } from '../../objects/src/kit/hard-parts';
import { PALETTE, wornEdges } from '../../objects/src/kit/palette';
import { type PartBin, place, profileRing, softBox } from '../../objects/src/kit/shapes';

export interface BayOptions {
  /** Middle of the bay in the elevation. */
  center: readonly [x: number, y: number];
  size: readonly [width: number, height: number];
  /** Where it ends in front and in the room. */
  front: number;
  back: number;
  radius?: number;
  wall?: number;
  /** How far behind the front the pane stands. */
  set?: number;
  /** Places of the bars between the panes, from the middle. */
  bars?: readonly number[];
  hoops?: readonly number[];
  /** Group of the lining. */
  room: string;
}

/** A crate without ends that holds a pane: how this town makes a wide window. */
export function windowBay(parts: PartBin, options: BayOptions): void {
  const { center, size, front, back, radius = 0.3, wall = 0.12, set = 0.16 } = options;
  const { bars = [], hoops = [], room } = options;
  const depth = front - back;
  crateShell(parts, {
    at: { position: [center[0], center[1], (front + back) / 2] },
    groups: { lining: room },
    width: size[0],
    height: size[1],
    depth,
    radius,
    wall,
    back: 'none',
    recess: depth - 0.02,
    hoops,
  });
  const inner = {
    width: size[0] - wall * 2,
    height: size[1] - wall * 2,
    radius: radius - wall,
    cornerSteps: 8,
  };
  const at = (x: number, y: number, z: number): Vector3 =>
    new Vector3(center[0] + x, center[1] + y, front - set + z);
  parts.add(
    'hard',
    profileRing(
      inner,
      [
        [0.01, -0.05],
        [0.01, 0.05],
        [-0.055, 0.05],
        [-0.07, 0.035],
        [-0.07, -0.05],
      ],
      at,
      { closeProfile: true },
    ),
    wornEdges(PALETTE.shellDark),
  );
  parts.add(
    'hard',
    profileRing(
      inner,
      [
        [-0.069, 0.012],
        [-0.088, 0.012],
        [-0.088, -0.012],
        [-0.069, -0.012],
      ],
      at,
      { orient: false },
    ),
    PALETTE.rubber,
  );
  for (const x of bars)
    parts.add(
      'hard',
      softBox([0.05, inner.height - 0.1, 0.09], at(x, 0, 0).toArray(), 0.01),
      PALETTE.shellDark,
    );
  parts.add(
    'glass',
    place(new PlaneGeometry(inner.width - 0.12, inner.height - 0.12), at(0, 0, 0).toArray()),
    PALETTE.linen,
  );
}
